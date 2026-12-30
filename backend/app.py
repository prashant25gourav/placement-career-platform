"""Flask REST API for the RNSIT Placement & Career Intelligence Platform.

Integrates:
  - MySQL 8.0 (`placement_platform`) for ACID relational data
  - MongoDB Atlas + GridFS for canonical automation audit logs and PDF storage
  - Dedicated deterministic service modules under `backend/services/`:
      * eligibility.py      (4-gate eligibility + Placement Tier & One-Offer Policy)
      * duplicate_check.py  (strict USN/email + drive duplicate guard)
      * resume_parser.py    (PDF text/skill extraction & skill-gap analyzer)
      * resume_generator.py (standardized RNSIT PDF resume generator via reportlab)
      * slot_allocator.py   (deterministic round-robin interview slot scheduler)
      * skill_radar.py      (campus skill demand vs. supply gap radar)
      * notifications.py    (MySQL notification dispatcher)
"""

import csv
import hashlib
import io
import json
import logging
import os
import re
import uuid
import zlib
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from urllib.parse import quote

from cryptography.fernet import Fernet, InvalidToken
from PIL import Image, ImageOps, UnidentifiedImageError
from pymongo.errors import PyMongoError

from flask import Flask, Response, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.local import LocalProxy
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

import db_config
from auth import (
    admin_required,
    can_access_branch,
    create_token,
    get_admin_context,
    jwt_required,
    parse_assigned_branches,
    set_admin_status_checker,
    student_required,
    super_admin_required,
)
from mongo_config import (
    delete_file_from_mongo,
    get_activity_count,
    get_file_from_mongo,
    get_recent_activities,
    is_mongo_connected,
    log_activity,
    log_automation_event,
    save_file_to_mongo,
)
from services.duplicate_check import check_duplicate_application
from services.eligibility import (
    ALLOWED_BRANCHES,
    FULL_TIME_TIERS,
    TIER_LABELS,
    TIER_RANK,
    check_student_drive_eligibility,
    classify_placement_tier,
    format_tier_label,
    recompute_drive_eligibility,
    sync_student_eligibility_all_drives,
    validate_allowed_branches,
)
from services.notifications import create_notification
from services.resume_generator import generate_standardized_resume_pdf
from services.resume_parser import (
    compute_skill_gap,
    parse_and_log_resume,
    parse_skill_list,
)
from services.skill_radar import get_campus_skill_radar
from services.slot_allocator import allocate_interview_slots

app = Flask(__name__)

# Read comma-separated allowed origins from env (supports local Vite + deployed frontend URL)
_raw_cors_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
).strip()
if _raw_cors_origins == "*":
    CORS(app, expose_headers=["Content-Disposition", "ETag"])
else:
    _allowed_origins = [o.strip().rstrip("/") for o in _raw_cors_origins.split(",") if o.strip()]
    CORS(app, origins=_allowed_origins, expose_headers=["Content-Disposition", "ETag"])

ALLOWED_EXTENSIONS = {"pdf"}
ALLOWED_PHOTO_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}
MAX_RESUME_BYTES = 5 * 1024 * 1024       # 5 MB
MAX_OFFER_PROOF_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_ACAD_PROOF_BYTES = 5 * 1024 * 1024   # 5 MB
MAX_REPORT_BYTES = 10 * 1024 * 1024      # 10 MB
MAX_PHOTO_BYTES = 2 * 1024 * 1024        # 2 MB
PHOTO_MAX_DIM = 400
Image.MAX_IMAGE_PIXELS = 25_000_000
MIN_PASSWORD_LEN = 8
MAX_PASSWORD_LEN = 128
IST_TZ = timezone(timedelta(hours=5, minutes=30))


def _is_deadline_passed(deadline_val):
    """Return True if deadline date is strictly before today in IST (deadline day stays open)."""
    if not deadline_val:
        return False
    if isinstance(deadline_val, datetime):
        dl_date = deadline_val.date()
    elif isinstance(deadline_val, date):
        dl_date = deadline_val
    else:
        raw = str(deadline_val).strip()[:10]
        try:
            dl_date = date.fromisoformat(raw)
        except ValueError:
            return False
    return dl_date < datetime.now(IST_TZ).date()

app.config["MAX_CONTENT_LENGTH"] = MAX_REPORT_BYTES
UPLOAD_FOLDER = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
PHOTOS_FOLDER = os.path.join(UPLOAD_FOLDER, "photos")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(PHOTOS_FOLDER, exist_ok=True)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER

ENVELOPE_ENC_PREFIX = b"RNSIT_ENC_ZLIB_V1\n"
ENVELOPE_ZLIB_PREFIX = b"RNSIT_ZLIB_V1\n"
ENVELOPE_PHOTO_ENC_PREFIX = b"RNSIT_PHOTO_ENC_V1\n"

_raw_file_key = (os.getenv("FILE_ENCRYPTION_KEY") or "").strip()
_FILE_FERNET = None
if _raw_file_key:
    try:
        _FILE_FERNET = Fernet(_raw_file_key.encode("utf-8"))
    except Exception:
        logging.warning(
            "FILE_ENCRYPTION_KEY is set but invalid; falling back to zlib compression only at rest."
        )
        _FILE_FERNET = None
else:
    logging.warning(
        "FILE_ENCRYPTION_KEY is not configured; uploaded PDFs will be compressed with zlib only. "
        "Set FILE_ENCRYPTION_KEY in .env for Fernet encryption at rest."
    )

VALID_APP_STATUSES = ("Applied", "Interview", "Selected", "Rejected")
USN_REGEX = re.compile(r"^1RN\d{2}[A-Z]{2}\d{3}$")
RNSIT_EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9._%+-]+@rnsit\.ac\.in$", re.IGNORECASE)

# Thread-local MySQL proxies make every route safe under concurrent HTTP requests.
db = LocalProxy(db_config.get_db)
cursor = LocalProxy(db_config.get_cursor)


def _lookup_admin_live_status(faculty_id):
    """Fetch live Admin_Role, Assigned_Branches, and Is_Active from FACULTY."""
    try:
        if not faculty_id:
            return None
        cur = db_config.get_cursor()
        cur.execute(
            """
            SELECT Faculty_ID, Name, Dept, Email, Admin_Role, Assigned_Branches, Is_Active
            FROM FACULTY
            WHERE Faculty_ID = %s
            """,
            (faculty_id,),
        )
        return cur.fetchone()
    except Exception:
        return None


set_admin_status_checker(_lookup_admin_live_status)


@app.before_request
def _ensure_db():
    """Ensure the current thread has a live MySQL connection."""
    try:
        db_config.get_db()
    except Exception:
        pass


def _lookup_faculty_label(faculty_id):
    """Resolve a FACULTY ID into a human-readable reviewer name/email."""
    if not faculty_id:
        return "System"
    try:
        cursor.execute(
            "SELECT Name, Email FROM FACULTY WHERE Faculty_ID = %s",
            (faculty_id,),
        )
        row = cursor.fetchone()
        if row:
            return row.get("Name") or row.get("Email") or f"Admin #{faculty_id}"
    except Exception:
        pass
    return f"Admin #{faculty_id}"


def _conflict_response(reviewed_by_id, reviewed_at, current_status):
    """Return standardized HTTP 409 Conflict payload for atomic decision locking."""
    reviewer_label = _lookup_faculty_label(reviewed_by_id)
    ts_str = (
        reviewed_at.isoformat() if isinstance(reviewed_at, (datetime, date)) else (str(reviewed_at) if reviewed_at else None)
    )
    payload = {
        "success": False,
        "message": "Decision already recorded",
        "reviewedBy": reviewer_label,
        "reviewedAt": ts_str,
        "currentStatus": current_status,
        "error": {
            "code": "DECISION_ALREADY_RECORDED",
            "message": f"Decision already recorded ({current_status}) by {reviewer_label}",
            "reviewedBy": reviewer_label,
            "reviewedAt": ts_str,
            "currentStatus": current_status,
        },
    }
    return jsonify(_json_safe(payload)), 409


def _log_decision_audit(
    activity_type,
    action,
    previous_status,
    new_status,
    reviewed_by_ctx,
    remarks,
    entity_type,
    entity_id,
    summary,
    extra_metadata=None,
):
    """Write an immutable audit event containing exact decision tracking fields."""
    metadata = {
        "action": action,
        "previousStatus": previous_status,
        "newStatus": new_status,
        "reviewedBy": reviewed_by_ctx.get("name") or reviewed_by_ctx.get("email") or f"Admin #{reviewed_by_ctx.get('user_id')}",
        "reviewedById": reviewed_by_ctx.get("user_id") or 0,
        "reviewerRole": reviewed_by_ctx.get("admin_role") or "COORDINATOR",
        "remarks": remarks,
        **(extra_metadata or {}),
    }
    return log_automation_event(
        activity_type=activity_type,
        actor_role="admin",
        actor_id=reviewed_by_ctx.get("user_id") or 0,
        entity_type=entity_type,
        entity_id=entity_id,
        summary=summary,
        metadata=metadata,
    )


def _validate_password_length(password, label="Password"):
    pw = str(password or "")
    if len(pw) < MIN_PASSWORD_LEN:
        return f"{label} must be at least {MIN_PASSWORD_LEN} characters"
    if len(pw) > MAX_PASSWORD_LEN:
        return f"{label} must not exceed {MAX_PASSWORD_LEN} characters"
    return None


def _sanitize_filename_token(value, fallback="UNKNOWN", max_len=40):
    cleaned = re.sub(r"[^A-Za-z0-9]+", "", str(value or "").strip())
    if not cleaned:
        return fallback
    return cleaned[:max_len]


def _build_offer_proof_filename(usn, company_name, dt=None):
    usn_token = _sanitize_filename_token((usn or "").upper(), fallback="STUDENT", max_len=20)
    company_token = _sanitize_filename_token(company_name, fallback="Company", max_len=40)
    if isinstance(dt, (datetime, date)):
        date_token = dt.strftime("%Y%m%d")
    else:
        date_token = datetime.now(timezone.utc).strftime("%Y%m%d")
    return f"{usn_token}_{company_token}_OfferProof_{date_token}.pdf"


def _validate_pdf_bytes(file_bytes):
    """Validate PDF magic header and ensure pypdf can parse the document structure."""
    if not file_bytes or len(file_bytes) < 5 or not file_bytes[:5].startswith(b"%PDF-"):
        return "Uploaded file is not a valid PDF document"
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(file_bytes))
        _ = len(reader.pages)
    except Exception:
        return "Uploaded PDF appears corrupted or unreadable"
    return None


def _read_and_validate_pdf(file_storage, max_bytes, label="PDF file"):
    """Read an uploaded file, enforce max byte size and PDF structural integrity.

    Returns (file_bytes, error_message, http_status).
    """
    filename = secure_filename(file_storage.filename or "")
    if not _allowed_file(filename, {"pdf"}):
        return (None, f"{label} must be a valid PDF document (.pdf)", 400)
    file_bytes = file_storage.read(max_bytes + 1)
    if not file_bytes:
        return (None, f"Uploaded {label} is empty", 400)
    if len(file_bytes) > max_bytes:
        mb = max_bytes // (1024 * 1024)
        return (None, f"File size exceeds {mb} MB limit for {label}", 413)
    pdf_err = _validate_pdf_bytes(file_bytes)
    if pdf_err:
        return (None, pdf_err, 400)
    return (file_bytes, None, 200)


def _encode_file_bytes(raw_bytes):
    """Compress PDF bytes with zlib level 6 and Fernet-encrypt when key is configured."""
    compressed = zlib.compress(raw_bytes, level=6)
    if _FILE_FERNET is not None:
        return ENVELOPE_ENC_PREFIX + _FILE_FERNET.encrypt(compressed)
    return ENVELOPE_ZLIB_PREFIX + compressed


def _decode_file_bytes(stored_bytes):
    """Transparently decrypt + decompress stored file bytes; pass through legacy raw PDFs."""
    if not stored_bytes:
        return b""
    if stored_bytes.startswith(ENVELOPE_ENC_PREFIX):
        if _FILE_FERNET is None:
            raise RuntimeError("FILE_ENCRYPTION_KEY is required to decrypt this stored document")
        token = stored_bytes[len(ENVELOPE_ENC_PREFIX):]
        try:
            compressed = _FILE_FERNET.decrypt(token)
        except InvalidToken as exc:
            raise RuntimeError("Failed to decrypt stored document (invalid encryption key or corrupted data)") from exc
        return zlib.decompress(compressed)
    if stored_bytes.startswith(ENVELOPE_ZLIB_PREFIX):
        return zlib.decompress(stored_bytes[len(ENVELOPE_ZLIB_PREFIX):])
    return stored_bytes


def _format_photo_timestamp(val):
    """Format a DATETIME value as a canonical ISO-8601 UTC string."""
    if not val:
        return None
    if isinstance(val, datetime):
        dt = val if val.tzinfo else val.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(val, date):
        return val.isoformat()
    return str(val)


def _attach_photo_meta(row, kind="student"):
    """Expose safe photo metadata and strip internal Photo_Path storage keys."""
    if not row:
        return row
    photo_path = row.pop("Photo_Path", None)
    raw_updated = row.pop("Photo_Updated_At", None)
    has_photo = bool(photo_path)
    ts_str = _format_photo_timestamp(raw_updated) if has_photo else None
    entity_id = row.get("Student_ID") if kind == "student" else row.get("Faculty_ID")
    prefix = "students" if kind == "student" else "admins"
    version_q = f"?v={quote(ts_str, safe='')}" if ts_str else ""
    row["has_photo"] = has_photo
    row["photo_updated_at"] = ts_str
    row["photo_url"] = f"/{prefix}/{entity_id}/photo{version_q}" if (has_photo and entity_id) else None
    return row


def _validate_and_normalize_photo(file_storage):
    """Validate JPG/PNG/WebP magic bytes, block decompression bombs, normalize to <=400x400 WebP.

    Returns (webp_bytes, error_message, http_status).
    """
    filename = secure_filename(file_storage.filename or "")
    if not _allowed_file(filename, ALLOWED_PHOTO_EXTENSIONS):
        return (None, "Profile photo must be a JPG, PNG, or WebP image", 400)

    raw_bytes = file_storage.read(MAX_PHOTO_BYTES + 1)
    if not raw_bytes:
        return (None, "Uploaded photo is empty", 400)
    if len(raw_bytes) > MAX_PHOTO_BYTES:
        return (None, "Photo size exceeds 2 MB limit", 413)

    is_jpeg = raw_bytes.startswith(b"\xff\xd8\xff")
    is_png = raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_webp = len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP"
    if not (is_jpeg or is_png or is_webp):
        return (None, "Uploaded file is not a valid JPG, PNG, or WebP image", 400)

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            if img.format not in ("JPEG", "PNG", "WEBP"):
                return (None, "Unsupported image format. Use JPG, PNG, or WebP", 400)
            img.load()
            img = ImageOps.exif_transpose(img)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                clean = img.convert("RGBA")
            else:
                clean = img.convert("RGB")
            side = max(1, min(clean.width, clean.height, PHOTO_MAX_DIM))
            fitted = ImageOps.fit(clean, (side, side), method=Image.Resampling.LANCZOS)
            out_buf = io.BytesIO()
            fitted.save(out_buf, format="WEBP", quality=82, method=4)
            return (out_buf.getvalue(), None, 200)
    except Image.DecompressionBombError:
        return (None, "Image dimensions exceed safe processing limits", 400)
    except (UnidentifiedImageError, OSError, ValueError):
        return (None, "Uploaded image appears corrupted or unreadable", 400)


def _encode_photo_bytes(raw_bytes):
    """Fernet-encrypt normalized WebP bytes when FILE_ENCRYPTION_KEY is configured."""
    if _FILE_FERNET is not None:
        return ENVELOPE_PHOTO_ENC_PREFIX + _FILE_FERNET.encrypt(raw_bytes)
    return raw_bytes


def _decode_photo_bytes(stored_bytes):
    """Transparently decrypt Fernet-encrypted photo bytes; pass through unencrypted WebP."""
    if not stored_bytes:
        return b""
    if stored_bytes.startswith(ENVELOPE_PHOTO_ENC_PREFIX):
        if _FILE_FERNET is None:
            raise RuntimeError("FILE_ENCRYPTION_KEY is required to decrypt this stored photo")
        token = stored_bytes[len(ENVELOPE_PHOTO_ENC_PREFIX):]
        try:
            return _FILE_FERNET.decrypt(token)
        except InvalidToken as exc:
            raise RuntimeError("Failed to decrypt stored photo (invalid encryption key or corrupted data)") from exc
    return stored_bytes


def _store_photo_file(webp_bytes, stored_name):
    """Store normalized photo bytes in MongoDB GridFS (local uploads/photos/ only if client failed init)."""
    encoded = _encode_photo_bytes(webp_bytes)
    if is_mongo_connected():
        file_id = save_file_to_mongo(
            io.BytesIO(encoded),
            stored_name,
            content_type="application/octet-stream",
        )
        return f"mongodb://{file_id}"
    base, ext = os.path.splitext(stored_name)
    local_name = stored_name
    for attempt in range(25):
        local_path = os.path.join(PHOTOS_FOLDER, local_name)
        try:
            with open(local_path, "xb") as f:
                f.write(encoded)
            return os.path.join("uploads", "photos", local_name)
        except FileExistsError:
            local_name = f"{base}_{uuid.uuid4().hex[:8]}_{attempt}{ext}"
    raise RuntimeError("Could not allocate a unique filename for profile photo")


def _delete_stored_file(file_path):
    """Best-effort deletion of a replaced or removed GridFS/local file without raising."""
    if not file_path:
        return
    try:
        if file_path.startswith("mongodb://"):
            file_id = file_path.replace("mongodb://", "", 1)
            delete_file_from_mongo(file_id)
            return
        file_abspath = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), file_path))
        uploads_abs = os.path.abspath(app.config["UPLOAD_FOLDER"])
        if os.path.commonpath([uploads_abs, file_abspath]) == uploads_abs and os.path.exists(file_abspath):
            os.remove(file_abspath)
    except Exception as exc:
        app.logger.warning("Best-effort cleanup failed for stored file %s: %s", file_path, exc)


def _send_stored_image(file_path, updated_at=None, etag_seed=None):
    """Read, decrypt if needed, and serve a normalized profile image with safe headers."""
    if not file_path:
        return api_response(success=False, error={"message": "Profile photo not found"}, status=404)

    if file_path.startswith("mongodb://"):
        file_id = file_path.replace("mongodb://", "", 1)
        try:
            grid_out = get_file_from_mongo(file_id)
            raw_stored = grid_out.read()
        except Exception:
            return api_response(success=False, error={"message": "Profile photo not found"}, status=404)
    else:
        file_abspath = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), file_path))
        uploads_abs = os.path.abspath(app.config["UPLOAD_FOLDER"])
        if os.path.commonpath([uploads_abs, file_abspath]) != uploads_abs or not os.path.exists(file_abspath):
            return api_response(success=False, error={"message": "Profile photo not found"}, status=404)
        with open(file_abspath, "rb") as f:
            raw_stored = f.read()

    decoded = _decode_photo_bytes(raw_stored)
    etag_input = f"{etag_seed or ''}:{updated_at or ''}:{len(decoded)}:{file_path}".encode("utf-8")
    etag = f'"{hashlib.sha256(etag_input).hexdigest()[:24]}"'
    headers = {
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-cache",
        "ETag": etag,
    }

    inm = request.headers.get("If-None-Match", "")
    if inm:
        tokens = [t.strip().removeprefix("W/") for t in inm.split(",")]
        if "*" in tokens or etag in tokens:
            return Response(status=304, headers=headers)

    return Response(decoded, mimetype="image/webp", headers=headers)


def _branch_scope_clause(column_sql, requested_branch=None):
    """Build SQL condition & params enforcing coordinator branch scoping.

    Returns (clause_sql_or_None, params_list, error_message_or_None).
    """
    ctx = get_admin_context()
    req_b = (requested_branch or "").strip().upper()

    if ctx["is_super_admin"]:
        if req_b and req_b != "ALL":
            return (f"UPPER({column_sql}) = %s", [req_b], None)
        return (None, [], None)

    assigned = ctx["assigned_branches"]
    if not assigned:
        return ("1 = 0", [], None)

    if req_b and req_b != "ALL":
        if req_b not in assigned:
            return (None, [], f"Access denied for branch '{req_b}'. Assigned branches: {', '.join(assigned)}")
        return (f"UPPER({column_sql}) = %s", [req_b], None)

    placeholders = ", ".join(["%s"] * len(assigned))
    return (f"UPPER({column_sql}) IN ({placeholders})", list(assigned), None)


@app.teardown_appcontext
def _cleanup_db(exc=None):
    """Rollback any uncommitted work and close the thread-local MySQL connection cleanly."""
    try:
        conn = getattr(db_config._thread_state, "conn", None)
        if conn is not None:
            try:
                conn.rollback()
            except Exception:
                pass
    finally:
        db_config.close_thread_connection()


def _allowed_file(filename, extensions=ALLOWED_EXTENSIONS):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in extensions


def _json_safe(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, list):
        return [_json_safe(v) for v in value]
    if isinstance(value, dict):
        return {k: _json_safe(v) for k, v in value.items()}
    return value


def _parse_json_list(raw):
    """Safely parse a JSON array string (or fall back to comma-separated)."""
    if not raw:
        return []
    if isinstance(raw, list):
        return raw
    text = str(raw).strip()
    if text.startswith("["):
        try:
            parsed = json.loads(text)
            return parsed if isinstance(parsed, list) else [str(parsed)]
        except Exception:
            pass
    return parse_skill_list(text)


def _store_pdf_file(file_bytes, stored_name):
    """Compress/encrypt PDF bytes and save to MongoDB GridFS (local uploads/ only if client failed init)."""
    encoded = _encode_file_bytes(file_bytes)
    if is_mongo_connected():
        file_id = save_file_to_mongo(io.BytesIO(encoded), stored_name, content_type="application/octet-stream")
        return f"mongodb://{file_id}"
    base, ext = os.path.splitext(stored_name)
    local_name = stored_name
    for attempt in range(25):
        local_path = os.path.join(app.config["UPLOAD_FOLDER"], local_name)
        try:
            with open(local_path, "xb") as f:
                f.write(encoded)
            return os.path.join("uploads", local_name)
        except FileExistsError:
            local_name = f"{base}_{datetime.now(timezone.utc).strftime('%H%M%S%f')}_{attempt}{ext}"
    raise RuntimeError("Could not allocate a unique filename for uploaded document")


def _send_stored_file(file_path, fallback_name="document.pdf", download_name=None):
    """Transparently decrypt/decompress and stream a file from GridFS or local uploads/."""
    if not file_path:
        return api_response(success=False, error={"message": "File path not found"}, status=404)
    if file_path.startswith("mongodb://"):
        file_id = file_path.replace("mongodb://", "")
        grid_out = get_file_from_mongo(file_id)
        decoded = _decode_file_bytes(grid_out.read())
        out_name = download_name or grid_out.filename or fallback_name
        mimetype = "application/pdf" if out_name.lower().endswith(".pdf") else "application/octet-stream"
        return send_file(
            io.BytesIO(decoded),
            download_name=out_name,
            mimetype=mimetype,
            as_attachment=True,
        )

    file_abspath = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), file_path))
    uploads_abs = os.path.abspath(app.config["UPLOAD_FOLDER"])
    if os.path.commonpath([uploads_abs, file_abspath]) != uploads_abs or not os.path.exists(file_abspath):
        return api_response(success=False, error={"message": "File not found on server"}, status=404)
    with open(file_abspath, "rb") as f:
        raw_stored = f.read()
    decoded = _decode_file_bytes(raw_stored)
    out_name = download_name or os.path.basename(file_abspath) or fallback_name
    mimetype = "application/pdf" if out_name.lower().endswith(".pdf") else "application/octet-stream"
    return send_file(
        io.BytesIO(decoded),
        download_name=out_name,
        mimetype=mimetype,
        as_attachment=True,
    )


def _combined_student_skills(student_row, extra_skills=None):
    """Merge profile Skills, Parsed_Skills, and optional resume skills uniquely."""
    merged = []
    merged.extend(parse_skill_list(student_row.get("Skills")))
    merged.extend(_parse_json_list(student_row.get("Parsed_Skills")))
    if extra_skills:
        merged.extend(_parse_json_list(extra_skills))
    return parse_skill_list(",".join(merged))


def _can_access_student(student_id):
    payload = getattr(request, "jwt_payload", {}) or {}
    if payload.get("role") == "admin":
        ctx = get_admin_context()
        if ctx["is_super_admin"]:
            return True
        cursor.execute("SELECT Dept FROM STUDENT WHERE Student_ID = %s", (student_id,))
        row = cursor.fetchone()
        if not row:
            return False
        return can_access_branch(row.get("Dept"))
    token_user_id = payload.get("user_id")
    return token_user_id is not None and int(token_user_id) == int(student_id)


def _is_resume_outdated(resume_row, student_row):
    """Return True if student's verified CGPA or backlogs changed after upload."""
    snap_cgpa = float(resume_row["Snapshot_CGPA"]) if resume_row.get("Snapshot_CGPA") is not None else None
    cur_cgpa = float(student_row["CGPA"]) if student_row.get("CGPA") is not None else None
    snap_bl = int(resume_row.get("Snapshot_Backlogs") or 0)
    cur_bl = int(student_row.get("Active_Backlogs") or 0)
    return (snap_cgpa != cur_cgpa) or (snap_bl != cur_bl)


def api_response(success=True, data=None, message=None, error=None, status=200, meta=None):
    payload = {"success": bool(success)}
    if data is not None:
        payload["data"] = _json_safe(data)
    if message:
        payload["message"] = message
    if error:
        payload["error"] = error
    if meta:
        payload["meta"] = _json_safe(meta)
    return jsonify(payload), status


def _internal_error_response(exc=None):
    """Log the full exception server-side and return a safe generic 500 payload."""
    if exc is not None:
        app.logger.exception("Unhandled API error: %s", exc)
    else:
        app.logger.exception("Unhandled API error")
    return api_response(
        success=False,
        error={"message": "Internal server error. Please try again."},
        status=500,
    )


def _storage_unavailable_response(exc=None):
    """Return HTTP 503 when MongoDB GridFS cannot be reached during a file upload."""
    if exc is not None:
        app.logger.warning("MongoDB GridFS unavailable during upload: %s", exc)
    return api_response(
        success=False,
        error={
            "code": "STORAGE_UNAVAILABLE",
            "message": "File storage service (MongoDB) is temporarily unavailable. Please try again.",
        },
        status=503,
    )


@app.errorhandler(RequestEntityTooLarge)
def handle_request_entity_too_large(error):
    return api_response(success=False, error={"message": "File size exceeds 10MB limit"}, status=413)


# ================================================================
# HEALTH & STATUS
# ================================================================
@app.route("/")
def home():
    return api_response(
        success=True,
        message="RNSIT Placement & Career Intelligence Platform API running",
        data={"status": "running"},
    )


@app.route("/health")
def health():
    db_status = "connected"
    db_error = None
    try:
        db_config.get_db()
        c = db_config.get_cursor()
        c.execute("SELECT 1")
    except Exception as e:
        db_status = "error"
        app.logger.exception("Health check database error: %s", e)
        db_error = str(e) if app.debug else "Database unavailable"

    return api_response(
        success=(db_status == "connected"),
        data={
            "status": "healthy" if db_status == "connected" else "degraded",
            "db_status": db_status,
            "db_name": os.getenv("DB_NAME", db_config.DEFAULT_DB_NAME),
            "mongo_connected": is_mongo_connected(),
            "db_error": db_error,
        },
    )


# ================================================================
# AUTHENTICATION & PASSWORD MANAGEMENT
# ================================================================
@app.route("/register-student", methods=["POST"])
def register_student():
    try:
        data = request.get_json() or {}
        usn = (data.get("usn") or "").strip().upper()
        name = (data.get("name") or "").strip()
        dept = (data.get("branch") or data.get("dept") or "").strip().upper()
        semester = data.get("semester")
        batch_year = data.get("batch_year") or 2028
        email = (data.get("email") or "").strip().lower()
        phone = (data.get("phone") or "").strip() or None
        cgpa = data.get("cgpa")
        active_backlogs = data.get("active_backlogs", 0)
        password = data.get("password") or ""

        # Strictly mandatory fields: USN, Name, Email, Branch, Password
        if not usn or not name or not email or not dept or not password:
            return api_response(
                success=False,
                error={"message": "Missing required fields: usn, name, email, branch, and password are required"},
                status=400,
            )

        if not USN_REGEX.match(usn):
            return api_response(
                success=False,
                error={"message": "Invalid USN format. Expected RNSIT VTU format like 1RN24CY034 (^1RN\\d{2}[A-Z]{2}\\d{3}$)"},
                status=400,
            )

        if not RNSIT_EMAIL_REGEX.match(email):
            return api_response(
                success=False,
                error={"message": "Only official @rnsit.ac.in email addresses are allowed"},
                status=400,
            )

        if dept not in ALLOWED_BRANCHES:
            return api_response(
                success=False,
                error={"message": f"Invalid branch '{dept}'. Allowed branches: {', '.join(ALLOWED_BRANCHES)}"},
                status=400,
            )

        pw_err = _validate_password_length(password, "Password")
        if pw_err:
            return api_response(
                success=False,
                error={"message": pw_err},
                status=400,
            )

        cgpa_val = None
        if cgpa is not None and cgpa != "":
            cgpa_val = float(cgpa)
            if cgpa_val < 0 or cgpa_val > 10:
                return api_response(success=False, error={"message": "CGPA must be between 0 and 10"}, status=400)

        backlogs_val = int(active_backlogs or 0)
        if backlogs_val < 0:
            return api_response(success=False, error={"message": "Active backlogs cannot be negative"}, status=400)

        sem_val = int(semester) if semester not in (None, "") else None

        cursor.execute(
            "SELECT Student_ID FROM STUDENT WHERE LOWER(Email) = %s OR UPPER(USN) = %s",
            (email, usn),
        )
        if cursor.fetchone():
            return api_response(success=False, error={"message": "Student with this email or USN already exists"}, status=400)

        # Skills are intentionally omitted at registration and populated via PDF resume parsing
        hashed_password = generate_password_hash(password, method="pbkdf2:sha256")
        cursor.execute(
            """
            INSERT INTO STUDENT
            (USN, Name, Dept, Semester, Batch_Year, Email, Phone, Skills, CGPA, Active_Backlogs, Highest_Offer_Tier, Password)
            VALUES (%s, %s, %s, %s, %s, %s, %s, NULL, %s, %s, 'None', %s)
            """,
            (usn, name, dept, sem_val, int(batch_year), email, phone, cgpa_val, backlogs_val, hashed_password),
        )
        db.commit()
        new_student_id = cursor.lastrowid

        sync_student_eligibility_all_drives(new_student_id, cursor=cursor, db=db, actor_role="student", actor_id=new_student_id)
        return api_response(success=True, message="Student registered successfully", data={"student_id": new_student_id}, status=201)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/login-student", methods=["POST"])
def login_student():
    try:
        data = request.get_json() or {}
        raw_identifier = (data.get("identifier") or data.get("email") or data.get("usn") or "").strip()
        password = data.get("password")
        if not raw_identifier or not password:
            return api_response(success=False, error={"message": "USN or email and password are required"}, status=400)

        if "@" in raw_identifier:
            email_val = raw_identifier.lower()
            cursor.execute(
                """
                SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                       GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Photo_Path,
                       Photo_Updated_At, Parsed_Skills, CGPA, Active_Backlogs,
                       Highest_Offer_Tier, Password
                FROM STUDENT
                WHERE LOWER(Email) = %s
                """,
                (email_val,),
            )
        else:
            usn_val = raw_identifier.upper()
            cursor.execute(
                """
                SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                       GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Photo_Path,
                       Photo_Updated_At, Parsed_Skills, CGPA, Active_Backlogs,
                       Highest_Offer_Tier, Password
                FROM STUDENT
                WHERE UPPER(USN) = %s
                """,
                (usn_val,),
            )

        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        stored_password = student.get("Password")
        if not stored_password or not check_password_hash(stored_password, password):
            return api_response(success=False, error={"message": "Invalid password"}, status=401)

        student.pop("Password", None)
        _attach_photo_meta(student, kind="student")
        token = create_token(role="student", user_id=student["Student_ID"], email=student["Email"], usn=student.get("USN"))
        return api_response(success=True, data={"student": student, "token": token}, message="Login successful")
    except Exception as e:
        return _internal_error_response(e)


@app.route("/register-faculty", methods=["POST"])
def register_faculty():
    return api_response(
        success=False,
        error={"message": "Admin accounts are provisioned internally. Use POST /admin/admins with an Admin token."},
        status=403,
    )


@app.route("/login-faculty", methods=["POST"])
def login_faculty():
    try:
        data = request.get_json() or {}
        email = (data.get("email") or "").strip().lower()
        password = data.get("password")
        if not email or not password:
            return api_response(success=False, error={"message": "Email and password are required"}, status=400)

        if not RNSIT_EMAIL_REGEX.match(email):
            return api_response(
                success=False,
                error={"message": "Admin login requires an official @rnsit.ac.in email address"},
                status=400,
            )

        cursor.execute("SELECT * FROM FACULTY WHERE LOWER(Email) = %s", (email,))
        faculty = cursor.fetchone()
        if not faculty:
            return api_response(success=False, error={"message": "Admin account not found"}, status=404)

        if not faculty.get("Is_Active", 1):
            return api_response(
                success=False,
                error={
                    "code": "ACCOUNT_DEACTIVATED",
                    "message": "Your coordinator account has been deactivated. Contact the Placement Head.",
                },
                status=403,
            )

        stored_password = faculty.get("Password")
        if not stored_password or not check_password_hash(stored_password, password):
            return api_response(success=False, error={"message": "Invalid password"}, status=401)

        admin_role = str(faculty.get("Admin_Role") or "COORDINATOR").upper()
        assigned_branches = (
            ["ALL"]
            if admin_role == "SUPER_ADMIN"
            else parse_assigned_branches(faculty.get("Assigned_Branches") or faculty.get("Dept"))
        )
        faculty.pop("Password", None)
        faculty["Admin_Role"] = admin_role
        faculty["Assigned_Branches"] = ",".join(assigned_branches)
        faculty["assigned_branches"] = assigned_branches
        faculty["Is_Active"] = bool(faculty.get("Is_Active", 1))
        _attach_photo_meta(faculty, kind="admin")

        token = create_token(
            role="admin",
            user_id=faculty.get("Faculty_ID"),
            email=faculty.get("Email"),
            admin_role=admin_role,
            assigned_branches=assigned_branches,
        )
        return api_response(success=True, data={"token": token, "faculty": faculty}, message="Login successful")
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/admins", methods=["GET"])
@super_admin_required
def list_admins():
    """List all provisioned Admin accounts (SUPER_ADMIN only)."""
    try:
        cursor.execute(
            """
            SELECT Faculty_ID, Name, Dept, Email, Admin_Role, Assigned_Branches, Is_Active,
                   Photo_Path, Photo_Updated_At
            FROM FACULTY
            ORDER BY FIELD(Admin_Role, 'SUPER_ADMIN', 'COORDINATOR'), Faculty_ID ASC
            """
        )
        rows = cursor.fetchall()
        for r in rows:
            r["Is_Active"] = bool(r.get("Is_Active", 1))
            r["assigned_branches"] = (
                ["ALL"]
                if r.get("Admin_Role") == "SUPER_ADMIN"
                else parse_assigned_branches(r.get("Assigned_Branches") or r.get("Dept"))
            )
            _attach_photo_meta(r, kind="admin")
        return api_response(success=True, data=rows)
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/admins", methods=["POST"])
@super_admin_required
def create_admin():
    """Provision a new branch-scoped COORDINATOR account (SUPER_ADMIN only)."""
    try:
        data = request.get_json() or {}
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        department = (data.get("department") or data.get("dept") or "").strip().upper() or "CSE"
        password = data.get("password") or ""
        requested_role = str(data.get("admin_role") or "COORDINATOR").strip().upper()
        if requested_role not in ("COORDINATOR", "SUPER_ADMIN"):
            return api_response(
                success=False,
                error={"message": "admin_role must be 'COORDINATOR' or 'SUPER_ADMIN'"},
                status=400,
            )

        raw_branches = data.get("assigned_branches")
        if requested_role == "SUPER_ADMIN":
            assigned_list = ["ALL"]
        else:
            parsed_branches = parse_assigned_branches(raw_branches or department)
            if not parsed_branches or "ALL" in parsed_branches:
                assigned_list = [department] if department in ALLOWED_BRANCHES else []
            else:
                invalid_b = [b for b in parsed_branches if b not in ALLOWED_BRANCHES]
                if invalid_b:
                    return api_response(
                        success=False,
                        error={"message": f"Invalid assigned branch(es): {', '.join(invalid_b)}"},
                        status=400,
                    )
                assigned_list = parsed_branches
            if not assigned_list:
                return api_response(
                    success=False,
                    error={"message": "At least one valid branch must be assigned to a Coordinator"},
                    status=400,
                )

        if not name or not email or not password:
            return api_response(
                success=False,
                error={"message": "name, email, and password are required"},
                status=400,
            )

        if not RNSIT_EMAIL_REGEX.match(email):
            return api_response(
                success=False,
                error={"message": "Admin email must be an official @rnsit.ac.in address"},
                status=400,
            )

        if department not in ALLOWED_BRANCHES and department != "TPO":
            return api_response(
                success=False,
                error={"message": f"Invalid department '{department}'. Allowed: {', '.join(ALLOWED_BRANCHES)}, TPO"},
                status=400,
            )

        pw_err = _validate_password_length(password, "Password")
        if pw_err:
            return api_response(
                success=False,
                error={"message": pw_err},
                status=400,
            )

        cursor.execute("SELECT Faculty_ID FROM FACULTY WHERE LOWER(Email) = %s", (email,))
        if cursor.fetchone():
            return api_response(
                success=False,
                error={"message": "An admin with this email already exists"},
                status=409,
            )

        assigned_csv = ",".join(assigned_list)
        hashed_password = generate_password_hash(password, method="pbkdf2:sha256")
        cursor.execute(
            """
            INSERT INTO FACULTY (Name, Dept, Email, Password, Admin_Role, Assigned_Branches, Is_Active)
            VALUES (%s, %s, %s, %s, %s, %s, TRUE)
            """,
            (name, department, email, hashed_password, requested_role, assigned_csv),
        )
        db.commit()
        new_id = cursor.lastrowid

        ctx = get_admin_context()
        log_automation_event(
            activity_type="ADMIN_PROVISIONED",
            actor_role="admin",
            actor_id=ctx["user_id"],
            entity_type="admin",
            entity_id=new_id,
            summary=f"Provisioned {requested_role}: {name} ({email}, branches: {assigned_csv})",
            metadata={
                "faculty_id": new_id,
                "email": email,
                "department": department,
                "admin_role": requested_role,
                "assigned_branches": assigned_list,
                "reviewedBy": ctx["name"],
            },
        )

        return api_response(
            success=True,
            message="Admin account provisioned successfully",
            data={
                "Faculty_ID": new_id,
                "Name": name,
                "Email": email,
                "Dept": department,
                "Admin_Role": requested_role,
                "Assigned_Branches": assigned_csv,
                "assigned_branches": assigned_list,
                "Is_Active": True,
            },
            status=201,
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/admin/admins/<int:faculty_id>", methods=["PATCH"])
@super_admin_required
def update_admin(faculty_id):
    """Edit assigned branches, department, name, or active status (SUPER_ADMIN only)."""
    try:
        data = request.get_json() or {}
        cursor.execute("SELECT * FROM FACULTY WHERE Faculty_ID = %s", (faculty_id,))
        target = cursor.fetchone()
        if not target:
            return api_response(success=False, error={"message": "Admin account not found"}, status=404)

        ctx = get_admin_context()
        updates = []
        params = []

        if "name" in data and str(data["name"]).strip():
            updates.append("Name = %s")
            params.append(str(data["name"]).strip())

        if "department" in data or "dept" in data:
            dept = str(data.get("department") or data.get("dept") or "").strip().upper()
            if dept not in ALLOWED_BRANCHES and dept != "TPO":
                return api_response(success=False, error={"message": f"Invalid department '{dept}'"}, status=400)
            updates.append("Dept = %s")
            params.append(dept)

        if "assigned_branches" in data:
            if target.get("Admin_Role") == "SUPER_ADMIN":
                updates.append("Assigned_Branches = 'ALL'")
            else:
                parsed_b = parse_assigned_branches(data["assigned_branches"])
                invalid_b = [b for b in parsed_b if b not in ALLOWED_BRANCHES]
                if not parsed_b or "ALL" in parsed_b or invalid_b:
                    return api_response(
                        success=False,
                        error={"message": f"Provide valid branch codes ({', '.join(ALLOWED_BRANCHES)})"},
                        status=400,
                    )
                updates.append("Assigned_Branches = %s")
                params.append(",".join(parsed_b))

        if "is_active" in data:
            new_active = bool(data["is_active"])
            if not new_active and faculty_id == ctx["user_id"]:
                return api_response(
                    success=False,
                    error={"message": "You cannot deactivate your own Super Admin account"},
                    status=400,
                )
            updates.append("Is_Active = %s")
            params.append(int(new_active))

        if not updates:
            return api_response(success=False, error={"message": "No valid fields provided to update"}, status=400)

        params.append(faculty_id)
        cursor.execute(f"UPDATE FACULTY SET {', '.join(updates)} WHERE Faculty_ID = %s", tuple(params))
        db.commit()

        cursor.execute(
            "SELECT Faculty_ID, Name, Dept, Email, Admin_Role, Assigned_Branches, Is_Active FROM FACULTY WHERE Faculty_ID = %s",
            (faculty_id,),
        )
        updated = cursor.fetchone()
        updated["Is_Active"] = bool(updated.get("Is_Active", 1))
        updated["assigned_branches"] = (
            ["ALL"]
            if updated.get("Admin_Role") == "SUPER_ADMIN"
            else parse_assigned_branches(updated.get("Assigned_Branches"))
        )

        log_automation_event(
            activity_type="ADMIN_UPDATED",
            actor_role="admin",
            actor_id=ctx["user_id"],
            entity_type="admin",
            entity_id=faculty_id,
            summary=f"Updated admin #{faculty_id} ({updated['Name']}): active={updated['Is_Active']}, branches={updated.get('Assigned_Branches')}",
            metadata={"faculty_id": faculty_id, "reviewedBy": ctx["name"], "updates": data},
        )
        return api_response(success=True, message="Admin account updated", data=updated)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/auth/change-password", methods=["POST"])
@jwt_required()
def change_password():
    """Verify current PBKDF2 password hash and update to a new password."""
    try:
        data = request.get_json() or {}
        current_password = data.get("current_password")
        new_password = data.get("new_password")
        if not current_password or not new_password:
            return api_response(success=False, error={"message": "current_password and new_password are required"}, status=400)
        pw_err = _validate_password_length(new_password, "New password")
        if pw_err:
            return api_response(success=False, error={"message": pw_err}, status=400)

        payload = getattr(request, "jwt_payload", {}) or {}
        role = payload.get("role")
        user_id = payload.get("user_id")
        if not user_id:
            return api_response(success=False, error={"message": "Password change not available for env-admin session"}, status=400)

        if role == "student":
            cursor.execute("SELECT Password FROM STUDENT WHERE Student_ID = %s", (user_id,))
            row = cursor.fetchone()
            if not row or not check_password_hash(row.get("Password") or "", current_password):
                return api_response(success=False, error={"message": "Current password is incorrect"}, status=401)
            new_hash = generate_password_hash(new_password, method="pbkdf2:sha256")
            cursor.execute("UPDATE STUDENT SET Password = %s WHERE Student_ID = %s", (new_hash, user_id))
        else:
            cursor.execute("SELECT Password FROM FACULTY WHERE Faculty_ID = %s", (user_id,))
            row = cursor.fetchone()
            if not row or not check_password_hash(row.get("Password") or "", current_password):
                return api_response(success=False, error={"message": "Current password is incorrect"}, status=401)
            new_hash = generate_password_hash(new_password, method="pbkdf2:sha256")
            cursor.execute("UPDATE FACULTY SET Password = %s WHERE Faculty_ID = %s", (new_hash, user_id))

        db.commit()
        return api_response(success=True, message="Password updated successfully")
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


# ================================================================
# STUDENT PROFILES, READINESS SCORE & VERIFICATION GATES
# ================================================================
@app.route("/students", methods=["GET"])
@admin_required
def get_students():
    """Faceted talent directory supporting search, branch, batch_year, min_cgpa, max_backlogs, tier."""
    try:
        conditions = []
        params = []

        search = (request.args.get("search") or "").strip()
        if search:
            like = f"%{search}%"
            conditions.append("(Name LIKE %s OR USN LIKE %s OR Email LIKE %s OR Skills LIKE %s)")
            params.extend([like, like, like, like])

        branch_clause, branch_params, scope_err = _branch_scope_clause("Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        if branch_clause:
            conditions.append(branch_clause)
            params.extend(branch_params)

        if request.args.get("batch_year"):
            conditions.append("Batch_Year = %s")
            params.append(int(request.args["batch_year"]))

        if request.args.get("min_cgpa") not in (None, ""):
            conditions.append("CGPA >= %s")
            params.append(float(request.args["min_cgpa"]))

        if request.args.get("max_backlogs") not in (None, ""):
            conditions.append("Active_Backlogs <= %s")
            params.append(int(request.args["max_backlogs"]))

        tier = (request.args.get("tier") or "").strip()
        if tier and tier.lower() != "all":
            if tier.lower() == "unplaced":
                conditions.append("Highest_Offer_Tier = 'None'")
            elif tier.lower() == "placed":
                conditions.append("Highest_Offer_Tier IN ('TIER_1', 'TIER_2', 'TIER_3')")
            else:
                conditions.append("Highest_Offer_Tier = %s")
                params.append(tier)

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        cursor.execute(
            f"""
            SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                   GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Photo_Path,
                   Photo_Updated_At, Parsed_Skills, CGPA, Active_Backlogs, Highest_Offer_Tier,
                   Updated_At
            FROM STUDENT
            {where_clause}
            ORDER BY Student_ID ASC
            """,
            tuple(params),
        )
        rows = cursor.fetchall()
        for r in rows:
            _attach_photo_meta(r, kind="student")
        return api_response(success=True, data=rows)
    except Exception as e:
        return _internal_error_response(e)


@app.route("/students/<int:student_id>", methods=["GET"])
@jwt_required()
def get_student_profile(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                   GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Photo_Path,
                   Photo_Updated_At, Parsed_Skills, CGPA, Active_Backlogs, Highest_Offer_Tier,
                   Updated_At
            FROM STUDENT
            WHERE Student_ID = %s
            """,
            (student_id,),
        )
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)
        _attach_photo_meta(student, kind="student")
        return api_response(success=True, data=student)
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/students/<int:student_id>/summary", methods=["GET"])
@admin_required
def get_admin_student_summary(student_id):
    """Return a single batched placement intelligence summary for a student."""
    try:
        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                   Skills, Parsed_Skills, CGPA, Active_Backlogs, Highest_Offer_Tier,
                   Photo_Path, Photo_Updated_At
            FROM STUDENT
            WHERE Student_ID = %s
            """,
            (student_id,),
        )
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        if not can_access_branch(student.get("Dept")):
            return api_response(
                success=False,
                error={"message": f"Forbidden: branch '{student.get('Dept')}' is outside your assigned branches"},
                status=403,
            )

        # Resume verification snapshot (1 query)
        cursor.execute(
            """
            SELECT
                COUNT(*) AS resume_count,
                COALESCE(SUM(CASE WHEN Verification_Status = 'Verified' THEN 1 ELSE 0 END), 0) AS verified_resumes,
                COALESCE(SUM(CASE WHEN Verification_Status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending_resumes
            FROM STUDENT_RESUME
            WHERE Student_ID = %s
            """,
            (student_id,),
        )
        res_stats = cursor.fetchone() or {}
        merged_skills = _combined_student_skills(student)
        student_payload = {
            "Student_ID": student["Student_ID"],
            "Name": student["Name"],
            "USN": student.get("USN"),
            "Email": student.get("Email"),
            "Dept": student.get("Dept"),
            "Batch_Year": student.get("Batch_Year"),
            "Semester": student.get("Semester"),
            "CGPA": student.get("CGPA"),
            "Active_Backlogs": int(student.get("Active_Backlogs") or 0),
            "Highest_Offer_Tier": student.get("Highest_Offer_Tier") or "None",
            "Skills": merged_skills,
            "resume_count": int(res_stats.get("resume_count") or 0),
            "verified_resumes": int(res_stats.get("verified_resumes") or 0),
            "pending_resumes": int(res_stats.get("pending_resumes") or 0),
            "has_verified_resume": int(res_stats.get("verified_resumes") or 0) > 0,
            "Photo_Path": student.get("Photo_Path"),
            "Photo_Updated_At": student.get("Photo_Updated_At"),
        }
        _attach_photo_meta(student_payload, kind="student")

        # On-campus applications (1 batched query)
        cursor.execute(
            """
            SELECT
                a.App_ID AS Application_ID,
                a.Internship_ID,
                c.Company_Name,
                i.Role,
                i.Job_Type AS Drive_Type,
                i.Placement_Tier,
                i.Package_LPA,
                i.Stipend,
                a.Status,
                a.Resume_Match_Score AS Match_Score,
                a.Apply_Date AS Applied_At,
                a.Reviewed_At,
                f.Name AS Reviewed_By_Name,
                a.Notes
            FROM APPLICATION a
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            LEFT JOIN FACULTY f ON a.Reviewed_By = f.Faculty_ID
            WHERE a.Student_ID = %s
            ORDER BY a.Apply_Date DESC, a.App_ID DESC
            """,
            (student_id,),
        )
        applications = cursor.fetchall()
        applied_drive_ids = {int(a["Internship_ID"]) for a in applications if a.get("Internship_ID") is not None}

        # Interview call-ups (1 batched query)
        cursor.execute(
            """
            SELECT
                sl.Slot_ID,
                sl.Internship_ID,
                c.Company_Name,
                i.Role,
                sl.Round_Type AS Round_Name,
                DATE(sl.Start_Time) AS Date,
                sl.Start_Time,
                sl.End_Time,
                sl.Panel_Name,
                sl.Location_Or_Link,
                a.Status AS Application_Status,
                sl.Created_At
            FROM INTERVIEW_SLOT sl
            JOIN INTERNSHIP i ON sl.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            LEFT JOIN APPLICATION a ON sl.App_ID = a.App_ID
            WHERE sl.Student_ID = %s
            ORDER BY sl.Start_Time DESC, sl.Slot_ID DESC
            """,
            (student_id,),
        )
        interviews = cursor.fetchall()

        # Direct / off-campus offers (1 batched query)
        cursor.execute(
            """
            SELECT
                o.Offer_ID,
                o.Company_Name,
                o.Role,
                o.Offer_Type,
                o.Package_LPA,
                o.Stipend_Monthly,
                o.Placement_Tier,
                o.Status,
                o.Admin_Remarks,
                o.Reviewed_At,
                f.Name AS Reviewed_By_Name,
                o.Created_At
            FROM DIRECT_OFFER o
            LEFT JOIN FACULTY f ON o.Reviewed_By = f.Faculty_ID
            WHERE o.Student_ID = %s
            ORDER BY o.Created_At DESC, o.Offer_ID DESC
            """,
            (student_id,),
        )
        direct_offers = cursor.fetchall()

        # Open eligible drives (1 batched query)
        cursor.execute(
            """
            SELECT
                i.Internship_ID,
                c.Company_Name,
                i.Role,
                i.Job_Type AS Drive_Type,
                i.Placement_Tier,
                i.Package_LPA,
                i.Stipend,
                i.Deadline,
                i.Status AS Drive_Status
            FROM DRIVE_ELIGIBILITY e
            JOIN INTERNSHIP i ON e.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            WHERE e.Student_ID = %s
              AND e.Is_Eligible = 1
              AND i.Status = 'Open'
            ORDER BY (i.Deadline IS NULL) ASC, i.Deadline ASC, i.Internship_ID DESC
            """,
            (student_id,),
        )
        eligible_drives = cursor.fetchall()
        for d in eligible_drives:
            d["Has_Applied"] = int(d["Internship_ID"]) in applied_drive_ids

        # Aggregate KPI counts accurately
        now_dt = datetime.now()
        shortlisted_count = sum(1 for a in applications if a.get("Status") == "Interview")
        selected_on_campus = sum(1 for a in applications if a.get("Status") == "Selected")
        applications_rejected = sum(1 for a in applications if a.get("Status") == "Rejected")
        direct_offers_approved = sum(1 for o in direct_offers if o.get("Status") == "Approved")
        direct_offers_rejected = sum(1 for o in direct_offers if o.get("Status") == "Rejected")
        direct_offers_pending = sum(1 for o in direct_offers if o.get("Status") == "Pending")

        upcoming_interviews = 0
        for sl in interviews:
            st = sl.get("Start_Time")
            app_st = sl.get("Application_Status")
            if isinstance(st, datetime) and st >= now_dt and app_st not in ("Selected", "Rejected"):
                upcoming_interviews += 1

        eligible_unapplied = sum(1 for d in eligible_drives if not d["Has_Applied"])

        counts = {
            "applied": len(applications),
            "shortlisted": shortlisted_count,
            "selected": selected_on_campus + direct_offers_approved,
            "selected_on_campus": selected_on_campus,
            "direct_offers_approved": direct_offers_approved,
            "rejected": applications_rejected + direct_offers_rejected,
            "applications_rejected": applications_rejected,
            "direct_offers_rejected": direct_offers_rejected,
            "direct_offers_pending": direct_offers_pending,
            "interview_callups": len(interviews),
            "upcoming_interviews": upcoming_interviews,
            "eligible_drives": len(eligible_drives),
            "eligible_unapplied": eligible_unapplied,
        }

        return api_response(
            success=True,
            data={
                "student": student_payload,
                "counts": counts,
                "applications": applications,
                "interviews": interviews,
                "direct_offers": direct_offers,
                "eligible_drives": eligible_drives,
            },
        )
    except Exception as e:
        return _internal_error_response(e)


@app.route("/students/<int:student_id>", methods=["PUT"])
@jwt_required()
def update_student_profile(student_id):
    """Update ONLY non-restricted profile fields.

    Anti-Fraud Gate: Direct edits to verified `CGPA` and `Active_Backlogs`
    are strictly rejected with HTTP 403. Students must submit an academic
    verification request with a marksheet PDF instead.
    """
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        data = request.get_json() or {}
        if not data:
            return api_response(success=False, error={"message": "No update fields provided"}, status=400)

        # Reject direct tampering with verified academic fields
        restricted_attempted = [
            k for k in data.keys()
            if k.lower() in ("cgpa", "active_backlogs", "highest_offer_tier")
        ]
        if restricted_attempted:
            return api_response(
                success=False,
                error={
                    "message": (
                        "Verified academic fields (CGPA, Active_Backlogs, Highest_Offer_Tier) "
                        "cannot be edited directly. Submit an academic verification request with proof PDF."
                    ),
                    "code": "RESTRICTED_ACADEMIC_FIELD",
                    "fields": restricted_attempted,
                },
                status=403,
            )

        # Map allowed non-restricted keys (case-insensitive for frontend flexibility)
        field_map = {
            "bio": "Bio",
            "github_url": "GitHub_URL",
            "linkedin_url": "LinkedIn_URL",
            "batch_year": "Batch_Year",
            "semester": "Semester",
            "phone": "Phone",
            "skills": "Skills",
        }
        updates = {}
        for k, v in data.items():
            col = field_map.get(k.lower())
            if not col:
                continue
            if col in ("Batch_Year", "Semester"):
                updates[col] = int(v) if v not in (None, "") else None
            else:
                updates[col] = str(v).strip() if v not in (None, "") else None

        if not updates:
            return api_response(success=False, error={"message": "No valid editable profile fields provided"}, status=400)

        set_clause = ", ".join(f"{col} = %s" for col in updates.keys())
        cursor.execute(f"UPDATE STUDENT SET {set_clause} WHERE Student_ID = %s", tuple(list(updates.values()) + [student_id]))
        db.commit()

        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                   GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Photo_Path,
                   Photo_Updated_At, Parsed_Skills, CGPA, Active_Backlogs, Highest_Offer_Tier,
                   Updated_At
            FROM STUDENT WHERE Student_ID = %s
            """,
            (student_id,),
        )
        updated_student = cursor.fetchone()
        _attach_photo_meta(updated_student, kind="student")
        return api_response(
            success=True,
            message="Profile updated successfully",
            data={"student": updated_student},
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


# ================================================================
# PROFILE PHOTO UPLOAD, SERVING & REMOVAL (STUDENTS & ADMINS)
# ================================================================
@app.route("/student/photo", methods=["POST"])
@student_required
def upload_student_photo():
    """Upload or replace the authenticated student's own profile photo."""
    new_path = None
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        student_id = payload.get("user_id")
        if not student_id:
            return api_response(success=False, error={"message": "Student session invalid"}, status=401)

        file_storage = request.files.get("photo") or request.files.get("file")
        if not file_storage or not file_storage.filename:
            return api_response(success=False, error={"message": "Please select an image file to upload"}, status=400)

        webp_bytes, err_msg, err_status = _validate_and_normalize_photo(file_storage)
        if err_msg:
            return api_response(success=False, error={"message": err_msg}, status=err_status)

        stored_name = f"student_{int(student_id)}_{uuid.uuid4().hex}.webp"
        new_path = _store_photo_file(webp_bytes, stored_name)
        now_utc = datetime.now(timezone.utc).replace(tzinfo=None)

        cursor.execute(
            "SELECT Photo_Path FROM STUDENT WHERE Student_ID = %s FOR UPDATE",
            (student_id,),
        )
        row = cursor.fetchone()
        if not row:
            db.rollback()
            _delete_stored_file(new_path)
            return api_response(success=False, error={"message": "Student not found"}, status=404)
        old_path = row.get("Photo_Path")

        cursor.execute(
            "UPDATE STUDENT SET Photo_Path = %s, Photo_Updated_At = %s WHERE Student_ID = %s",
            (new_path, now_utc, student_id),
        )
        cursor.execute(
            "SELECT Photo_Updated_At FROM STUDENT WHERE Student_ID = %s",
            (student_id,),
        )
        persisted = cursor.fetchone() or {}
        ts_str = _format_photo_timestamp(persisted.get("Photo_Updated_At") or now_utc)
        db.commit()

        # Best-effort cleanup strictly after DB commit succeeds
        if old_path and old_path != new_path:
            _delete_stored_file(old_path)

        return api_response(
            success=True,
            message="Profile photo updated",
            data={
                "has_photo": True,
                "photo_updated_at": ts_str,
                "photo_url": f"/students/{int(student_id)}/photo?v={quote(ts_str, safe='')}",
            },
        )
    except PyMongoError as e:
        db.rollback()
        if new_path:
            _delete_stored_file(new_path)
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        if new_path:
            _delete_stored_file(new_path)
        return _internal_error_response(e)


@app.route("/student/photo", methods=["DELETE"])
@student_required
def delete_student_photo():
    """Remove the authenticated student's own profile photo."""
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        student_id = payload.get("user_id")
        if not student_id:
            return api_response(success=False, error={"message": "Student session invalid"}, status=401)

        cursor.execute(
            "SELECT Photo_Path FROM STUDENT WHERE Student_ID = %s FOR UPDATE",
            (student_id,),
        )
        row = cursor.fetchone()
        if not row:
            db.rollback()
            return api_response(success=False, error={"message": "Student not found"}, status=404)
        old_path = row.get("Photo_Path")

        cursor.execute(
            "UPDATE STUDENT SET Photo_Path = NULL, Photo_Updated_At = NULL WHERE Student_ID = %s",
            (student_id,),
        )
        db.commit()

        if old_path:
            _delete_stored_file(old_path)

        return api_response(
            success=True,
            message="Profile photo removed",
            data={"has_photo": False, "photo_updated_at": None, "photo_url": None},
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/photo", methods=["GET"])
@jwt_required()
def get_student_photo(student_id):
    """Serve a student profile photo to the owner, SUPER_ADMIN, or in-scope COORDINATOR."""
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        role = payload.get("role")
        uid = payload.get("user_id")

        # Prevent student accounts from probing other student IDs
        if role == "student":
            if uid is None or int(uid) != int(student_id):
                return api_response(success=False, error={"message": "Forbidden"}, status=403)
        elif role != "admin":
            return api_response(success=False, error={"message": "Forbidden"}, status=403)

        cursor.execute(
            "SELECT Student_ID, Dept, Photo_Path, Photo_Updated_At FROM STUDENT WHERE Student_ID = %s",
            (student_id,),
        )
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        if role == "admin" and not _can_access_student(student_id):
            return api_response(success=False, error={"message": "Forbidden"}, status=403)

        photo_path = row.get("Photo_Path")
        if not photo_path:
            return api_response(success=False, error={"message": "Profile photo not found"}, status=404)

        return _send_stored_image(
            photo_path,
            updated_at=_format_photo_timestamp(row.get("Photo_Updated_At")),
            etag_seed=f"student-{student_id}",
        )
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/photo", methods=["POST"])
@admin_required
def upload_admin_photo():
    """Upload or replace the authenticated admin's own profile photo."""
    new_path = None
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        faculty_id = payload.get("user_id")
        if not faculty_id:
            return api_response(
                success=False,
                error={"message": "Profile photo is not available for env-admin session"},
                status=400,
            )

        file_storage = request.files.get("photo") or request.files.get("file")
        if not file_storage or not file_storage.filename:
            return api_response(success=False, error={"message": "Please select an image file to upload"}, status=400)

        webp_bytes, err_msg, err_status = _validate_and_normalize_photo(file_storage)
        if err_msg:
            return api_response(success=False, error={"message": err_msg}, status=err_status)

        stored_name = f"faculty_{int(faculty_id)}_{uuid.uuid4().hex}.webp"
        new_path = _store_photo_file(webp_bytes, stored_name)
        now_utc = datetime.now(timezone.utc).replace(tzinfo=None)

        cursor.execute(
            "SELECT Photo_Path FROM FACULTY WHERE Faculty_ID = %s FOR UPDATE",
            (faculty_id,),
        )
        row = cursor.fetchone()
        if not row:
            db.rollback()
            _delete_stored_file(new_path)
            return api_response(success=False, error={"message": "Admin account not found"}, status=404)
        old_path = row.get("Photo_Path")

        cursor.execute(
            "UPDATE FACULTY SET Photo_Path = %s, Photo_Updated_At = %s WHERE Faculty_ID = %s",
            (new_path, now_utc, faculty_id),
        )
        cursor.execute(
            "SELECT Photo_Updated_At FROM FACULTY WHERE Faculty_ID = %s",
            (faculty_id,),
        )
        persisted = cursor.fetchone() or {}
        ts_str = _format_photo_timestamp(persisted.get("Photo_Updated_At") or now_utc)
        db.commit()

        if old_path and old_path != new_path:
            _delete_stored_file(old_path)

        return api_response(
            success=True,
            message="Profile photo updated",
            data={
                "has_photo": True,
                "photo_updated_at": ts_str,
                "photo_url": f"/admins/{int(faculty_id)}/photo?v={quote(ts_str, safe='')}",
            },
        )
    except PyMongoError as e:
        db.rollback()
        if new_path:
            _delete_stored_file(new_path)
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        if new_path:
            _delete_stored_file(new_path)
        return _internal_error_response(e)


@app.route("/admin/photo", methods=["DELETE"])
@admin_required
def delete_admin_photo():
    """Remove the authenticated admin's own profile photo."""
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        faculty_id = payload.get("user_id")
        if not faculty_id:
            return api_response(
                success=False,
                error={"message": "Profile photo is not available for env-admin session"},
                status=400,
            )

        cursor.execute(
            "SELECT Photo_Path FROM FACULTY WHERE Faculty_ID = %s FOR UPDATE",
            (faculty_id,),
        )
        row = cursor.fetchone()
        if not row:
            db.rollback()
            return api_response(success=False, error={"message": "Admin account not found"}, status=404)
        old_path = row.get("Photo_Path")

        cursor.execute(
            "UPDATE FACULTY SET Photo_Path = NULL, Photo_Updated_At = NULL WHERE Faculty_ID = %s",
            (faculty_id,),
        )
        db.commit()

        if old_path:
            _delete_stored_file(old_path)

        return api_response(
            success=True,
            message="Profile photo removed",
            data={"has_photo": False, "photo_updated_at": None, "photo_url": None},
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/admins/<int:faculty_id>/photo", methods=["GET"])
@jwt_required()
def get_admin_photo(faculty_id):
    """Serve an admin profile photo to authenticated admins (or the owner)."""
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        if payload.get("role") != "admin":
            return api_response(success=False, error={"message": "Forbidden"}, status=403)

        cursor.execute(
            "SELECT Faculty_ID, Photo_Path, Photo_Updated_At FROM FACULTY WHERE Faculty_ID = %s",
            (faculty_id,),
        )
        row = cursor.fetchone()
        if not row or not row.get("Photo_Path"):
            return api_response(success=False, error={"message": "Profile photo not found"}, status=404)

        return _send_stored_image(
            row.get("Photo_Path"),
            updated_at=_format_photo_timestamp(row.get("Photo_Updated_At")),
            etag_seed=f"admin-{faculty_id}",
        )
    except Exception as e:
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/readiness", methods=["GET"])
@jwt_required()
def get_student_readiness(student_id):
    """Deterministic Profile Readiness Score (0-100%).

    Weights:
      - Basic Profile (20%): Name, USN, Dept, Semester, Phone
      - Verified Academics (25%): CGPA and Active_Backlogs recorded
      - Verified Resume (30%): At least one `Verified` row in STUDENT_RESUME
      - Links (15%): GitHub_URL and LinkedIn_URL (8 pts for one, 15 pts for both)
      - Skills (10%): Skills populated on profile or verified resume
    """
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Phone, GitHub_URL,
                   LinkedIn_URL, Skills, Parsed_Skills, CGPA, Active_Backlogs
            FROM STUDENT WHERE Student_ID = %s
            """,
            (student_id,),
        )
        s = cursor.fetchone()
        if not s:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        basic_filled = sum(1 for f in (s.get("Name"), s.get("USN"), s.get("Dept"), s.get("Semester"), s.get("Phone")) if f)
        profile_pts = round((basic_filled / 5.0) * 20)

        academics_pts = 25 if (s.get("CGPA") is not None and s.get("Active_Backlogs") is not None) else 0

        cursor.execute(
            "SELECT COUNT(*) AS cnt FROM STUDENT_RESUME WHERE Student_ID = %s AND Verification_Status = 'Verified'",
            (student_id,),
        )
        has_verified_resume = int((cursor.fetchone() or {}).get("cnt") or 0) > 0
        resume_pts = 30 if has_verified_resume else 0

        has_gh = bool(s.get("GitHub_URL"))
        has_li = bool(s.get("LinkedIn_URL"))
        links_pts = 15 if (has_gh and has_li) else (8 if (has_gh or has_li) else 0)

        has_skills = bool(parse_skill_list(s.get("Skills")) or _parse_json_list(s.get("Parsed_Skills")))
        skills_pts = 10 if has_skills else 0

        total_score = profile_pts + academics_pts + resume_pts + links_pts + skills_pts
        return api_response(
            success=True,
            data={
                "score": total_score,
                "breakdown": {
                    "profile": profile_pts,
                    "academics_verified": academics_pts,
                    "resume_verified": resume_pts,
                    "links": links_pts,
                    "skills": skills_pts,
                },
            },
        )
    except Exception as e:
        return _internal_error_response(e)


# --- Academic Verification Requests ---
@app.route("/students/<int:student_id>/academic-verification", methods=["POST"])
@jwt_required("student")
def submit_academic_verification(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        proposed_cgpa = request.form.get("proposed_cgpa")
        proposed_backlogs = request.form.get("proposed_backlogs", "0")
        proof_file = request.files.get("proof_pdf")

        if proposed_cgpa in (None, "") or not proof_file or not proof_file.filename:
            return api_response(
                success=False,
                error={"message": "proposed_cgpa, proposed_backlogs, and proof_pdf are required"},
                status=400,
            )

        cgpa_val = round(float(proposed_cgpa), 2)
        if cgpa_val < 0 or cgpa_val > 10:
            return api_response(success=False, error={"message": "proposed_cgpa must be between 0 and 10"}, status=400)
        backlogs_val = int(proposed_backlogs)
        if backlogs_val < 0:
            return api_response(success=False, error={"message": "proposed_backlogs cannot be negative"}, status=400)

        filename = secure_filename(proof_file.filename)
        if not _allowed_file(filename, {"pdf"}):
            return api_response(success=False, error={"message": "Proof file must be a PDF"}, status=400)

        file_bytes, pdf_err, pdf_status = _read_and_validate_pdf(
            proof_file, MAX_ACAD_PROOF_BYTES, "academic proof PDF"
        )
        if pdf_err:
            return api_response(success=False, error={"message": pdf_err}, status=pdf_status)

        # Lock student row to serialize identical pending checks & inserts cleanly
        cursor.execute(
            "SELECT CGPA, Active_Backlogs FROM STUDENT WHERE Student_ID = %s FOR UPDATE",
            (student_id,),
        )
        student = cursor.fetchone()
        if not student:
            db.rollback()
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        cursor.execute(
            """
            SELECT Request_ID FROM ACADEMIC_VERIFICATION_REQUEST
            WHERE Student_ID = %s AND Status = 'Pending'
              AND Proposed_CGPA = %s AND Proposed_Backlogs = %s
            LIMIT 1
            """,
            (student_id, cgpa_val, backlogs_val),
        )
        if cursor.fetchone():
            db.rollback()
            return api_response(
                success=False,
                error={
                    "message": "An identical verification request is already under review.",
                    "code": "DUPLICATE_PENDING_REQUEST",
                },
                status=409,
            )

        stored_name = f"acad_proof_{student_id}_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{filename}"
        proof_path = _store_pdf_file(file_bytes, stored_name)

        cursor.execute(
            """
            INSERT INTO ACADEMIC_VERIFICATION_REQUEST
            (Student_ID, Current_CGPA, Proposed_CGPA, Current_Backlogs, Proposed_Backlogs, Proof_File_Path, Status)
            VALUES (%s, %s, %s, %s, %s, %s, 'Pending')
            """,
            (
                student_id,
                float(student["CGPA"] or 0.0),
                cgpa_val,
                int(student["Active_Backlogs"] or 0),
                backlogs_val,
                proof_path,
            ),
        )
        db.commit()
        req_id = cursor.lastrowid
        return api_response(
            success=True,
            message="Academic verification request submitted for TPO review",
            data={"request_id": req_id, "status": "Pending"},
            status=201,
        )
    except PyMongoError as e:
        db.rollback()
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/academic-verification", methods=["GET"])
@jwt_required()
def list_student_academic_verifications(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            """
            SELECT Request_ID, Student_ID, Current_CGPA, Proposed_CGPA, Current_Backlogs,
                   Proposed_Backlogs, Proof_File_Path, Status, Admin_Remarks, Created_At, Reviewed_At
            FROM ACADEMIC_VERIFICATION_REQUEST
            WHERE Student_ID = %s
            ORDER BY Created_At DESC, Request_ID DESC
            """,
            (student_id,),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/verifications/academics", methods=["GET"])
@admin_required
def admin_list_academic_verifications():
    try:
        status_filter = request.args.get("status")
        conditions = []
        params = []
        if status_filter and status_filter != "All":
            conditions.append("r.Status = %s")
            params.append(status_filter)

        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        if scope_clause:
            conditions.append(scope_clause)
            params.extend(scope_params)

        where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        cursor.execute(
            f"""
            SELECT r.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.Email,
                   f.Name AS Reviewed_By_Name
            FROM ACADEMIC_VERIFICATION_REQUEST r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            LEFT JOIN FACULTY f ON r.Reviewed_By = f.Faculty_ID
            {where_sql}
            ORDER BY r.Created_At DESC, r.Request_ID DESC
            """,
            tuple(params),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/verifications/academics/<int:req_id>", methods=["PATCH"])
@admin_required
def admin_review_academic_verification(req_id):
    """Approve/Reject academic change with atomic conditional lock & branch scoping."""
    try:
        data = request.get_json() or {}
        decision = data.get("status")
        remarks = (data.get("remarks") or "").strip() or None
        is_override = bool(data.get("override", False))
        ctx = get_admin_context()

        if decision not in ("Approved", "Rejected"):
            return api_response(success=False, error={"message": "status must be 'Approved' or 'Rejected'"}, status=400)
        if decision == "Rejected" and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when rejecting a request"}, status=400)
        if is_override and not ctx["is_super_admin"]:
            return api_response(success=False, error={"code": "SUPER_ADMIN_REQUIRED", "message": "Only Super Admin can override a recorded decision"}, status=403)
        if is_override and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when overriding a decision"}, status=400)

        cursor.execute(
            """
            SELECT r.*, s.Dept AS Branch, s.USN, s.Name AS Student_Name
            FROM ACADEMIC_VERIFICATION_REQUEST r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            WHERE r.Request_ID = %s
            """,
            (req_id,),
        )
        req_row = cursor.fetchone()
        if not req_row:
            return api_response(success=False, error={"message": "Verification request not found"}, status=404)

        if not can_access_branch(req_row.get("Branch")):
            return api_response(
                success=False,
                error={"message": f"Forbidden: branch '{req_row.get('Branch')}' is outside your assigned branches"},
                status=403,
            )

        admin_id = ctx["user_id"]
        student_id = req_row["Student_ID"]
        previous_status = req_row["Status"]

        if is_override:
            cursor.execute(
                "SELECT Status FROM ACADEMIC_VERIFICATION_REQUEST WHERE Request_ID = %s FOR UPDATE",
                (req_id,),
            )
            locked = cursor.fetchone()
            if not locked:
                db.rollback()
                return api_response(success=False, error={"message": "Verification request not found"}, status=404)
            previous_status = locked["Status"]
            cursor.execute(
                """
                UPDATE ACADEMIC_VERIFICATION_REQUEST
                SET Status = %s, Admin_Remarks = %s, Reviewed_By = %s, Reviewed_At = NOW()
                WHERE Request_ID = %s
                """,
                (decision, remarks, admin_id, req_id),
            )
        else:
            cursor.execute(
                """
                UPDATE ACADEMIC_VERIFICATION_REQUEST
                SET Status = %s, Admin_Remarks = %s, Reviewed_By = %s, Reviewed_At = NOW()
                WHERE Request_ID = %s AND Status = 'Pending'
                """,
                (decision, remarks, admin_id, req_id),
            )
            if cursor.rowcount == 0:
                db.rollback()
                cursor.execute(
                    "SELECT Status, Reviewed_By, Reviewed_At FROM ACADEMIC_VERIFICATION_REQUEST WHERE Request_ID = %s",
                    (req_id,),
                )
                latest = cursor.fetchone() or req_row
                return _conflict_response(latest.get("Reviewed_By"), latest.get("Reviewed_At"), latest.get("Status"))

        elig_summary = None
        if decision == "Approved":
            cursor.execute(
                "UPDATE STUDENT SET CGPA = %s, Active_Backlogs = %s WHERE Student_ID = %s",
                (req_row["Proposed_CGPA"], req_row["Proposed_Backlogs"], student_id),
            )
            # Atomic commit: student academic update + eligibility re-sync commit together
            elig_summary = sync_student_eligibility_all_drives(
                student_id, cursor=cursor, db=db, actor_role="admin", actor_id=admin_id, commit=False
            )
            db.commit()
            create_notification(
                cursor,
                db,
                category="Verification",
                title="Academic Record Verified",
                message=(
                    f"Your updated CGPA ({float(req_row['Proposed_CGPA']):.2f}) and backlogs "
                    f"({req_row['Proposed_Backlogs']}) have been approved. Existing resumes with old "
                    f"academic snapshots are now marked Outdated."
                ),
                target_student_id=student_id,
            )
        else:
            db.commit()
            create_notification(
                cursor,
                db,
                category="Verification",
                title="Academic Verification Rejected",
                message=f"Your academic change request #{req_id} was rejected. Reason: {remarks}",
                target_student_id=student_id,
            )

        action_name = "OVERRIDE_ACADEMIC_VERIFICATION" if is_override else f"ACADEMIC_{decision.upper()}"
        _log_decision_audit(
            activity_type="DECISION_OVERRIDE" if is_override else "ACADEMIC_VERIFIED",
            action=action_name,
            previous_status=previous_status,
            new_status=decision,
            reviewed_by_ctx=ctx,
            remarks=remarks,
            entity_type="student",
            entity_id=student_id,
            summary=(
                f"{'Override: ' if is_override else ''}Academic request {decision.lower()} for "
                f"{req_row.get('USN') or student_id} "
                f"(CGPA {req_row['Current_CGPA']} -> {req_row['Proposed_CGPA']})"
            ),
            extra_metadata={
                "request_id": req_id,
                "branch": req_row.get("Branch"),
                "old_cgpa": float(req_row["Current_CGPA"]),
                "new_cgpa": float(req_row["Proposed_CGPA"]),
                "old_backlogs": int(req_row["Current_Backlogs"]),
                "new_backlogs": int(req_row["Proposed_Backlogs"]),
                "eligibility_summary": elig_summary,
            },
        )

        return api_response(
            success=True,
            message=f"Academic verification request {decision.lower()}",
            data={
                "request_id": req_id,
                "status": decision,
                "previous_status": previous_status,
                "reviewedBy": ctx["name"],
                "override": is_override,
                "eligibility_summary": elig_summary,
            },
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/admin/verifications/academics/<int:req_id>/proof", methods=["GET"])
@jwt_required()
def download_academic_proof(req_id):
    try:
        cursor.execute("SELECT Student_ID, Proof_File_Path FROM ACADEMIC_VERIFICATION_REQUEST WHERE Request_ID = %s", (req_id,))
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Request not found"}, status=404)
        if not _can_access_student(row["Student_ID"]):
            return api_response(success=False, error={"message": "Forbidden"}, status=403)
        return _send_stored_file(row["Proof_File_Path"], f"academic_proof_{req_id}.pdf")
    except Exception as e:
        return _internal_error_response(e)


# ================================================================
# MULTI-RESUME VAULT, VERIFICATION & PDF GENERATOR
# ================================================================
@app.route("/students/<int:student_id>/resumes", methods=["GET"])
@jwt_required()
def list_student_resumes(student_id):
    """Return all resume versions with computed `is_outdated` and `used_in_drives`."""
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute("SELECT Student_ID, CGPA, Active_Backlogs FROM STUDENT WHERE Student_ID = %s", (student_id,))
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        cursor.execute(
            """
            SELECT Resume_ID, Student_ID, Label, File_Path, Parsed_Skills, Is_Default,
                   Verification_Status, Admin_Remarks, Snapshot_CGPA, Snapshot_Backlogs,
                   Uploaded_At, Verified_At
            FROM STUDENT_RESUME
            WHERE Student_ID = %s
            ORDER BY Is_Default DESC, Uploaded_At DESC, Resume_ID DESC
            """,
            (student_id,),
        )
        resumes = cursor.fetchall()

        # Map which drives each resume was used in
        cursor.execute(
            """
            SELECT a.Resume_ID, i.Internship_ID, c.Company_Name, i.Role, a.Status
            FROM APPLICATION a
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            WHERE a.Student_ID = %s AND a.Resume_ID IS NOT NULL
            """,
            (student_id,),
        )
        used_map = {}
        for row in cursor.fetchall():
            used_map.setdefault(row["Resume_ID"], []).append({
                "internship_id": row["Internship_ID"],
                "company_name": row["Company_Name"],
                "role": row["Role"],
                "status": row["Status"],
            })

        for r in resumes:
            r["Is_Default"] = bool(r["Is_Default"])
            r["Parsed_Skills"] = _parse_json_list(r.get("Parsed_Skills"))
            r["is_outdated"] = _is_resume_outdated(r, student)
            r["used_in_drives"] = used_map.get(r["Resume_ID"], [])
            r["download_url"] = f"/students/{student_id}/resumes/{r['Resume_ID']}/download"

        return api_response(success=True, data=resumes)
    except Exception as e:
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/resumes", methods=["POST"])
@jwt_required("student")
def upload_resume_version(student_id):
    """Upload a labeled PDF resume to the multi-resume vault as `Pending`."""
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        label = (request.form.get("label") or "").strip() or "Resume Version"
        set_default = str(request.form.get("set_default", "false")).lower() in ("1", "true", "yes")
        file = request.files.get("resume_pdf") or request.files.get("file")

        if not file or not file.filename:
            return api_response(success=False, error={"message": "resume_pdf file is required"}, status=400)
        filename = secure_filename(file.filename)
        file_bytes, pdf_err, pdf_status = _read_and_validate_pdf(
            file, MAX_RESUME_BYTES, "resumes"
        )
        if pdf_err:
            return api_response(success=False, error={"message": pdf_err}, status=pdf_status)

        cursor.execute("SELECT CGPA, Active_Backlogs FROM STUDENT WHERE Student_ID = %s", (student_id,))
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        parsed = parse_and_log_resume(student_id, filename, file_bytes)
        skills_json = json.dumps(parsed["extracted_skills"])

        stored_name = f"vault_r_{student_id}_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{filename}"
        file_path = _store_pdf_file(file_bytes, stored_name)

        if set_default:
            cursor.execute("UPDATE STUDENT_RESUME SET Is_Default = FALSE WHERE Student_ID = %s", (student_id,))

        cursor.execute(
            """
            INSERT INTO STUDENT_RESUME
            (Student_ID, Label, File_Path, Parsed_Skills, Is_Default, Verification_Status,
             Snapshot_CGPA, Snapshot_Backlogs)
            VALUES (%s, %s, %s, %s, %s, 'Pending', %s, %s)
            """,
            (
                student_id,
                label,
                file_path,
                skills_json,
                int(set_default),
                float(student["CGPA"] or 0.0),
                int(student["Active_Backlogs"] or 0),
            ),
        )
        resume_id = cursor.lastrowid
        # Keep legacy single-resume column synced for convenience
        cursor.execute(
            "UPDATE STUDENT SET Resume_File_Path = %s, Parsed_Skills = %s WHERE Student_ID = %s",
            (file_path, parsed["skills_csv"], student_id),
        )
        db.commit()

        return api_response(
            success=True,
            message="Resume uploaded to vault and queued for TPO verification",
            data={
                "resume_id": resume_id,
                "label": label,
                "verification_status": "Pending",
                "is_default": set_default,
                "extracted_skills": parsed["extracted_skills"],
                "download_url": f"/students/{student_id}/resumes/{resume_id}/download",
            },
            status=201,
        )
    except PyMongoError as e:
        db.rollback()
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/resumes/generate", methods=["POST"])
@jwt_required("student")
def generate_resume_version(student_id):
    """Generate a standardized RNSIT PDF resume from verified records and store as Verified."""
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        data = request.get_json(silent=True) or {}
        label = (data.get("label") or f"RNSIT Standardized ({datetime.now().strftime('%b %Y')})").strip()
        set_default = bool(data.get("set_default", True))

        cursor.execute("SELECT * FROM STUDENT WHERE Student_ID = %s", (student_id,))
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        cursor.execute(
            "SELECT Company_Name, Role, Offer_Type, Placement_Tier FROM DIRECT_OFFER WHERE Student_ID = %s AND Status = 'Approved'",
            (student_id,),
        )
        offers = cursor.fetchall()

        merged_skills = _combined_student_skills(student)
        pdf_bytes = generate_standardized_resume_pdf(student, skills_list=merged_skills, offers=offers)

        stored_name = f"rnsit_std_{student_id}_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}.pdf"
        file_path = _store_pdf_file(pdf_bytes, stored_name)

        if set_default:
            cursor.execute("UPDATE STUDENT_RESUME SET Is_Default = FALSE WHERE Student_ID = %s", (student_id,))

        cursor.execute(
            """
            INSERT INTO STUDENT_RESUME
            (Student_ID, Label, File_Path, Parsed_Skills, Is_Default, Verification_Status,
             Admin_Remarks, Snapshot_CGPA, Snapshot_Backlogs, Verified_At)
            VALUES (%s, %s, %s, %s, %s, 'Verified', 'Auto-verified standardized RNSIT profile PDF', %s, %s, NOW())
            """,
            (
                student_id,
                label,
                file_path,
                json.dumps(merged_skills),
                int(set_default),
                float(student["CGPA"] or 0.0),
                int(student["Active_Backlogs"] or 0),
            ),
        )
        db.commit()
        resume_id = cursor.lastrowid

        log_automation_event(
            activity_type="RESUME_VERIFIED",
            actor_role="system",
            actor_id=student_id,
            entity_type="resume",
            entity_id=resume_id,
            summary=f"Generated standardized verified RNSIT resume for student #{student_id} ({student.get('USN') or student.get('Name')})",
            metadata={"resume_id": resume_id, "label": label, "auto_generated": True},
        )

        return api_response(
            success=True,
            message="Standardized RNSIT PDF resume generated and verified",
            data={
                "resume_id": resume_id,
                "label": label,
                "verification_status": "Verified",
                "is_default": set_default,
                "parsed_skills": merged_skills,
                "download_url": f"/students/{student_id}/resumes/{resume_id}/download",
            },
            status=201,
        )
    except PyMongoError as e:
        db.rollback()
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/resumes/<int:resume_id>/download", methods=["GET"])
@jwt_required()
def download_vault_resume(student_id, resume_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            "SELECT Label, File_Path FROM STUDENT_RESUME WHERE Resume_ID = %s AND Student_ID = %s",
            (resume_id, student_id),
        )
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Resume not found"}, status=404)
        return _send_stored_file(row["File_Path"], f"{secure_filename(row['Label']) or 'resume'}.pdf")
    except Exception as e:
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/resumes/<int:resume_id>/default", methods=["PATCH"])
@jwt_required("student")
def set_default_resume(student_id, resume_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            "SELECT Resume_ID FROM STUDENT_RESUME WHERE Resume_ID = %s AND Student_ID = %s",
            (resume_id, student_id),
        )
        if not cursor.fetchone():
            return api_response(success=False, error={"message": "Resume not found"}, status=404)

        cursor.execute("UPDATE STUDENT_RESUME SET Is_Default = FALSE WHERE Student_ID = %s", (student_id,))
        cursor.execute("UPDATE STUDENT_RESUME SET Is_Default = TRUE WHERE Resume_ID = %s", (resume_id,))
        db.commit()
        return api_response(success=True, message="Default resume updated")
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/resumes/<int:resume_id>", methods=["DELETE"])
@jwt_required("student")
def delete_vault_resume(student_id, resume_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            "SELECT COUNT(*) AS cnt FROM APPLICATION WHERE Resume_ID = %s AND Student_ID = %s",
            (resume_id, student_id),
        )
        if int((cursor.fetchone() or {}).get("cnt") or 0) > 0:
            return api_response(
                success=False,
                error={"message": "Cannot delete resume attached to an active application"},
                status=400,
            )

        cursor.execute("DELETE FROM STUDENT_RESUME WHERE Resume_ID = %s AND Student_ID = %s", (resume_id, student_id))
        db.commit()
        if cursor.rowcount == 0:
            return api_response(success=False, error={"message": "Resume not found"}, status=404)
        return api_response(success=True, message="Resume deleted")
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/admin/verifications/resumes", methods=["GET"])
@admin_required
def admin_list_resumes():
    try:
        status_filter = request.args.get("status")
        conditions = []
        params = []
        if status_filter and status_filter != "All":
            conditions.append("r.Verification_Status = %s")
            params.append(status_filter)

        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        if scope_clause:
            conditions.append(scope_clause)
            params.extend(scope_params)

        where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        cursor.execute(
            f"""
            SELECT r.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch,
                   s.CGPA AS Current_CGPA, s.Active_Backlogs AS Current_Backlogs,
                   f.Name AS Reviewed_By_Name
            FROM STUDENT_RESUME r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            LEFT JOIN FACULTY f ON r.Reviewed_By = f.Faculty_ID
            {where_sql}
            ORDER BY r.Uploaded_At DESC, r.Resume_ID DESC
            """,
            tuple(params),
        )
        rows = cursor.fetchall()
        for r in rows:
            r["Is_Default"] = bool(r["Is_Default"])
            r["Parsed_Skills"] = _parse_json_list(r.get("Parsed_Skills"))
            r["is_outdated"] = _is_resume_outdated(
                r, {"CGPA": r.get("Current_CGPA"), "Active_Backlogs": r.get("Current_Backlogs")}
            )
            r["download_url"] = f"/students/{r['Student_ID']}/resumes/{r['Resume_ID']}/download"
        return api_response(success=True, data=rows)
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/verifications/resumes/<int:resume_id>", methods=["PATCH"])
@admin_required
def admin_review_resume(resume_id):
    try:
        data = request.get_json() or {}
        decision = data.get("status")
        remarks = (data.get("remarks") or "").strip() or None
        is_override = bool(data.get("override", False))
        ctx = get_admin_context()

        if decision not in ("Verified", "Rejected"):
            return api_response(success=False, error={"message": "status must be 'Verified' or 'Rejected'"}, status=400)
        if decision == "Rejected" and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when rejecting a resume"}, status=400)
        if is_override and not ctx["is_super_admin"]:
            return api_response(success=False, error={"code": "SUPER_ADMIN_REQUIRED", "message": "Only Super Admin can override a recorded decision"}, status=403)
        if is_override and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when overriding a decision"}, status=400)

        cursor.execute(
            """
            SELECT r.*, s.Dept AS Branch, s.USN
            FROM STUDENT_RESUME r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            WHERE r.Resume_ID = %s
            """,
            (resume_id,),
        )
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Resume not found"}, status=404)

        if not can_access_branch(row.get("Branch")):
            return api_response(
                success=False,
                error={"message": f"Forbidden: branch '{row.get('Branch')}' is outside your assigned branches"},
                status=403,
            )

        admin_id = ctx["user_id"]
        previous_status = row["Verification_Status"]

        if is_override:
            cursor.execute(
                "SELECT Verification_Status FROM STUDENT_RESUME WHERE Resume_ID = %s FOR UPDATE",
                (resume_id,),
            )
            locked = cursor.fetchone()
            if not locked:
                db.rollback()
                return api_response(success=False, error={"message": "Resume not found"}, status=404)
            previous_status = locked["Verification_Status"]
            cursor.execute(
                """
                UPDATE STUDENT_RESUME
                SET Verification_Status = %s, Admin_Remarks = %s, Reviewed_By = %s,
                    Verified_At = NOW()
                WHERE Resume_ID = %s
                """,
                (decision, remarks, admin_id, resume_id),
            )
        else:
            cursor.execute(
                """
                UPDATE STUDENT_RESUME
                SET Verification_Status = %s, Admin_Remarks = %s, Reviewed_By = %s,
                    Verified_At = NOW()
                WHERE Resume_ID = %s AND Verification_Status = 'Pending'
                """,
                (decision, remarks, admin_id, resume_id),
            )
            if cursor.rowcount == 0:
                db.rollback()
                cursor.execute(
                    "SELECT Verification_Status, Reviewed_By, Verified_At FROM STUDENT_RESUME WHERE Resume_ID = %s",
                    (resume_id,),
                )
                latest = cursor.fetchone() or row
                return _conflict_response(latest.get("Reviewed_By"), latest.get("Verified_At"), latest.get("Verification_Status"))

        db.commit()

        _log_decision_audit(
            activity_type="DECISION_OVERRIDE" if is_override else "RESUME_VERIFIED",
            action="OVERRIDE_RESUME_VERIFICATION" if is_override else f"RESUME_{decision.upper()}",
            previous_status=previous_status,
            new_status=decision,
            reviewed_by_ctx=ctx,
            remarks=remarks,
            entity_type="resume",
            entity_id=resume_id,
            summary=f"{'Override: ' if is_override else ''}Resume '{row['Label']}' marked {decision} for {row.get('USN') or row['Student_ID']}",
            extra_metadata={"resume_id": resume_id, "student_id": row["Student_ID"], "branch": row.get("Branch")},
        )
        create_notification(
            cursor,
            db,
            category="Verification",
            title=f"Resume {decision}: {row['Label']}",
            message=(
                f"Your resume '{row['Label']}' has been verified and can now be attached to drive applications."
                if decision == "Verified"
                else f"Your resume '{row['Label']}' was rejected. Reason: {remarks}"
            ),
            target_student_id=row["Student_ID"],
        )
        return api_response(
            success=True,
            message=f"Resume marked as {decision}",
            data={"resume_id": resume_id, "status": decision, "previous_status": previous_status, "reviewedBy": ctx["name"]},
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


# Legacy Phase 1 single-resume endpoints kept for backward compatibility
@app.route("/students/<int:student_id>/resume", methods=["POST"])
@jwt_required()
def upload_student_resume_legacy(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        file = request.files.get("file")
        if not file or not file.filename:
            return api_response(success=False, error={"message": "No file uploaded (expected form field 'file')"}, status=400)
        filename = secure_filename(file.filename)
        file_bytes, pdf_err, pdf_status = _read_and_validate_pdf(
            file, MAX_RESUME_BYTES, "resumes"
        )
        if pdf_err:
            return api_response(success=False, error={"message": pdf_err}, status=pdf_status)
        parsed = parse_and_log_resume(student_id, filename, file_bytes)
        stored_name = f"resume_{student_id}_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{filename}"
        resume_path = _store_pdf_file(file_bytes, stored_name)
        cursor.execute(
            "UPDATE STUDENT SET Resume_File_Path = %s, Parsed_Skills = %s WHERE Student_ID = %s",
            (resume_path, parsed["skills_csv"], student_id),
        )
        db.commit()
        return api_response(
            success=True,
            message="Resume uploaded and parsed successfully",
            data={"student_id": student_id, "resume_file_path": resume_path, "extracted_skills": parsed["extracted_skills"]},
            status=201,
        )
    except PyMongoError as e:
        db.rollback()
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/students/<int:student_id>/resume/download", methods=["GET"])
@jwt_required()
def download_student_resume_legacy(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    cursor.execute("SELECT Resume_File_Path FROM STUDENT WHERE Student_ID = %s", (student_id,))
    row = cursor.fetchone()
    if not row or not row.get("Resume_File_Path"):
        return api_response(success=False, error={"message": "Resume not found"}, status=404)
    return _send_stored_file(row["Resume_File_Path"], f"resume_{student_id}.pdf")


@app.route("/students/<int:student_id>/eligibility", methods=["GET"])
@jwt_required()
def get_student_eligibility(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            """
            SELECT
                i.Internship_ID, c.Company_Name, i.Role, i.Job_Type, i.Package_LPA, i.Stipend,
                i.Placement_Tier, i.Required_Skills, i.Min_CGPA, i.Max_Backlogs,
                i.Allowed_Branches, i.Drive_Date, i.Deadline, i.Status AS Drive_Status,
                e.Is_Eligible, e.Reasons, e.Evaluated_At
            FROM INTERNSHIP i
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            LEFT JOIN DRIVE_ELIGIBILITY e
                ON e.Internship_ID = i.Internship_ID AND e.Student_ID = %s
            ORDER BY i.Internship_ID DESC
            """,
            (student_id,),
        )
        rows = cursor.fetchall()
        for r in rows:
            r["Is_Eligible"] = bool(r["Is_Eligible"]) if r["Is_Eligible"] is not None else None
            r["Reasons"] = _parse_json_list(r.get("Reasons"))
        return api_response(success=True, data=rows)
    except Exception as e:
        return _internal_error_response(e)


# ================================================================
# COMPANIES
# ================================================================
@app.route("/companies", methods=["GET"])
def get_companies():
    try:
        cursor.execute(
            "SELECT Company_ID, Company_Name, Industry, Location, Website, HR_Email, Created_At FROM COMPANY ORDER BY Company_ID ASC"
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/companies", methods=["POST"])
@admin_required
def add_company():
    try:
        data = request.get_json() or {}
        name = (data.get("company_name") or "").strip()
        if not name:
            return api_response(success=False, error={"message": "company_name is required"}, status=400)
        cursor.execute(
            "INSERT INTO COMPANY (Company_Name, Industry, Location, Website, HR_Email) VALUES (%s, %s, %s, %s, %s)",
            (
                name,
                (data.get("industry") or "").strip() or None,
                (data.get("location") or "").strip() or None,
                (data.get("website") or "").strip() or None,
                (data.get("hr_email") or "").strip().lower() or None,
            ),
        )
        db.commit()
        return api_response(success=True, message="Company registered successfully", data={"company_id": cursor.lastrowid}, status=201)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/companies/<int:company_id>", methods=["DELETE"])
@admin_required
def delete_company(company_id):
    try:
        cursor.execute("DELETE FROM COMPANY WHERE Company_ID = %s", (company_id,))
        db.commit()
        if cursor.rowcount == 0:
            return api_response(success=False, error={"message": "Company not found"}, status=404)
        return api_response(success=True, message="Company deleted successfully")
    except Exception:
        db.rollback()
        return api_response(success=False, error={"message": "Cannot delete company because recruitment drives reference it"}, status=400)


# ================================================================
# RECRUITMENT DRIVES (table: INTERNSHIP)
# ================================================================
@app.route("/internships", methods=["GET"])
def get_internships():
    try:
        cursor.execute(
            """
            SELECT
                i.Internship_ID, i.Company_ID, c.Company_Name, c.Industry, c.Location,
                i.Role, i.Job_Type, i.Description, i.Required_Skills, i.Duration,
                i.Stipend, i.Package_LPA, i.Placement_Tier, i.Min_CGPA, i.Max_Backlogs,
                i.Allowed_Branches, i.Drive_Date, i.Deadline, i.Status
            FROM INTERNSHIP i
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            ORDER BY i.Internship_ID DESC
            """
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/add-internship", methods=["POST"])
@admin_required
def add_internship():
    try:
        data = request.get_json() or {}
        company_id = data.get("company_id")
        role = (data.get("role") or "").strip()
        if not company_id or not role:
            return api_response(success=False, error={"message": "company_id and role are required"}, status=400)

        job_type = data.get("job_type") or "Internship"
        if job_type not in ("Internship", "Full-Time", "Both"):
            job_type = "Internship"

        package_lpa = float(data["package_lpa"]) if data.get("package_lpa") not in (None, "") else None
        placement_tier = classify_placement_tier(job_type, package_lpa)

        min_cgpa = float(data.get("min_cgpa") or 0.0)
        max_backlogs = int(data.get("max_backlogs") if data.get("max_backlogs") not in (None, "") else 0)
        allowed_branches, invalid_branches = validate_allowed_branches(data.get("allowed_branches") or "ALL")
        if invalid_branches:
            return api_response(
                success=False,
                error={"message": f"Invalid branch(es): {', '.join(invalid_branches)}. Allowed: {', '.join(ALLOWED_BRANCHES)}, ALL"},
                status=400,
            )
        status_val = data.get("status") if data.get("status") in ("Open", "Closed") else "Open"

        cursor.execute(
            """
            INSERT INTO INTERNSHIP
            (Company_ID, Role, Job_Type, Description, Required_Skills, Duration, Stipend,
             Package_LPA, Placement_Tier, Min_CGPA, Max_Backlogs, Allowed_Branches,
             Drive_Date, Deadline, Status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                company_id, role, job_type, data.get("description"), data.get("required_skills"),
                data.get("duration"),
                data.get("stipend") if data.get("stipend") not in ("", None) else None,
                package_lpa, placement_tier, min_cgpa, max_backlogs, allowed_branches,
                data.get("drive_date") or None, data.get("deadline") or None, status_val,
            ),
        )
        db.commit()
        internship_id = cursor.lastrowid

        admin_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id") or 0
        elig_summary = recompute_drive_eligibility(cursor, db, internship_id, actor_role="admin", actor_id=admin_id)

        if status_val == "Open":
            cursor.execute("SELECT Company_Name FROM COMPANY WHERE Company_ID = %s", (company_id,))
            cname = (cursor.fetchone() or {}).get("Company_Name", "Company")
            target_br = None if allowed_branches in ("ALL", "") or "," in allowed_branches else allowed_branches
            create_notification(
                cursor, db, category="Drive",
                title=f"New {format_tier_label(placement_tier)} Drive: {cname}",
                message=f"{role} ({job_type}) is now open. Min CGPA: {min_cgpa:.2f}, Max Backlogs: {max_backlogs}.",
                target_branch=target_br,
            )

        return api_response(
            success=True,
            message="Drive created and eligibility evaluated automatically",
            data={"internship_id": internship_id, "placement_tier": placement_tier, "eligibility_summary": elig_summary},
            status=201,
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/internships/<int:internship_id>", methods=["PUT"])
@admin_required
def update_internship(internship_id):
    try:
        data = request.get_json() or {}
        cursor.execute("SELECT Job_Type, Package_LPA FROM INTERNSHIP WHERE Internship_ID = %s", (internship_id,))
        existing = cursor.fetchone()
        if not existing:
            return api_response(success=False, error={"message": "Drive not found"}, status=404)

        field_map = {
            "role": "Role", "job_type": "Job_Type", "description": "Description",
            "required_skills": "Required_Skills", "duration": "Duration", "stipend": "Stipend",
            "package_lpa": "Package_LPA", "min_cgpa": "Min_CGPA", "max_backlogs": "Max_Backlogs",
            "allowed_branches": "Allowed_Branches", "drive_date": "Drive_Date",
            "deadline": "Deadline", "status": "Status",
        }
        updates = {}
        for key, col in field_map.items():
            if key in data:
                val = data[key]
                if key == "allowed_branches":
                    norm_br, invalid_br = validate_allowed_branches(val)
                    if invalid_br:
                        return api_response(
                            success=False,
                            error={"message": f"Invalid branch(es): {', '.join(invalid_br)}. Allowed: {', '.join(ALLOWED_BRANCHES)}, ALL"},
                            status=400,
                        )
                    val = norm_br
                elif key == "min_cgpa":
                    val = float(val or 0.0)
                elif key == "max_backlogs":
                    val = int(val or 0)
                elif key == "package_lpa":
                    val = float(val) if val not in (None, "") else None
                elif key in ("drive_date", "deadline", "stipend") and val == "":
                    val = None
                updates[col] = val

        if not updates:
            return api_response(success=False, error={"message": "No valid fields to update"}, status=400)

        new_job_type = updates.get("Job_Type", existing["Job_Type"])
        new_lpa = updates.get("Package_LPA", existing["Package_LPA"])
        updates["Placement_Tier"] = classify_placement_tier(new_job_type, new_lpa)

        set_clause = ", ".join(f"{col} = %s" for col in updates.keys())
        cursor.execute(f"UPDATE INTERNSHIP SET {set_clause} WHERE Internship_ID = %s", tuple(list(updates.values()) + [internship_id]))
        db.commit()

        admin_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id") or 0
        elig_summary = recompute_drive_eligibility(cursor, db, internship_id, actor_role="admin", actor_id=admin_id)
        return api_response(
            success=True,
            message="Drive updated and eligibility recomputed",
            data={"internship_id": internship_id, "placement_tier": updates["Placement_Tier"], "eligibility_summary": elig_summary},
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/drives/<int:drive_id>/status", methods=["PATCH"])
@admin_required
def update_drive_status(drive_id):
    """Open or close a recruitment drive without re-submitting the entire drive form."""
    try:
        data = request.get_json() or {}
        new_status = str(data.get("status") or "").strip().capitalize()
        if new_status not in ("Open", "Closed"):
            return api_response(
                success=False,
                error={"message": "status must be 'Open' or 'Closed'"},
                status=400,
            )

        cursor.execute(
            """
            SELECT i.Internship_ID, i.Role, i.Status, c.Company_Name
            FROM INTERNSHIP i
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            WHERE i.Internship_ID = %s
            """,
            (drive_id,),
        )
        drive = cursor.fetchone()
        if not drive:
            return api_response(success=False, error={"message": "Drive not found"}, status=404)

        previous_status = drive.get("Status") or "Open"
        cursor.execute(
            "UPDATE INTERNSHIP SET Status = %s WHERE Internship_ID = %s",
            (new_status, drive_id),
        )
        db.commit()

        ctx = get_admin_context()
        log_automation_event(
            activity_type="DRIVE_STATUS_UPDATED",
            actor_role="admin",
            actor_id=ctx["user_id"],
            entity_type="drive",
            entity_id=drive_id,
            summary=f"Drive #{drive_id} ({drive.get('Company_Name')} - {drive.get('Role')}) status changed {previous_status} -> {new_status}",
            metadata={
                "internship_id": drive_id,
                "previousStatus": previous_status,
                "newStatus": new_status,
                "reviewedBy": ctx["name"],
            },
        )
        return api_response(
            success=True,
            message=f"Drive marked as {new_status}",
            data={
                "internship_id": drive_id,
                "status": new_status,
                "previous_status": previous_status,
            },
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/delete-internship/<int:internship_id>", methods=["DELETE"])
@admin_required
def delete_internship(internship_id):
    try:
        cursor.execute("SELECT Internship_ID FROM INTERNSHIP WHERE Internship_ID = %s", (internship_id,))
        if not cursor.fetchone():
            return api_response(success=False, error={"message": "Drive not found"}, status=404)
        cursor.execute("DELETE FROM INTERNSHIP WHERE Internship_ID = %s", (internship_id,))
        db.commit()
        return api_response(success=True, message="Drive deleted successfully")
    except Exception:
        db.rollback()
        return api_response(success=False, error={"message": "Cannot delete drive because applications exist for it"}, status=400)


@app.route("/drives/<int:internship_id>/eligibility", methods=["GET"])
@admin_required
def get_drive_eligibility(internship_id):
    try:
        if request.args.get("recompute", "").lower() in ("1", "true", "yes"):
            recompute_drive_eligibility(cursor, db, internship_id)

        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        where_sql = f"WHERE {scope_clause}" if scope_clause else ""

        cursor.execute(
            f"""
            SELECT
                s.Student_ID, s.USN, s.Name, s.Dept, s.Email, s.CGPA,
                s.Active_Backlogs, s.Highest_Offer_Tier,
                e.Is_Eligible, e.Reasons, e.Evaluated_At
            FROM STUDENT s
            LEFT JOIN DRIVE_ELIGIBILITY e
                ON e.Student_ID = s.Student_ID AND e.Internship_ID = %s
            {where_sql}
            ORDER BY e.Is_Eligible DESC, s.CGPA DESC, s.Student_ID ASC
            """,
            tuple([internship_id] + scope_params),
        )
        rows = cursor.fetchall()
        eligible_count = 0
        ineligible_count = 0
        for r in rows:
            r["Is_Eligible"] = bool(r["Is_Eligible"]) if r["Is_Eligible"] is not None else False
            r["Reasons"] = _parse_json_list(r.get("Reasons"))
            if r["Is_Eligible"]:
                eligible_count += 1
            else:
                ineligible_count += 1

        return api_response(
            success=True,
            data={"internship_id": internship_id, "eligible_count": eligible_count, "ineligible_count": ineligible_count, "students": rows},
        )
    except Exception as e:
        return _internal_error_response(e)


@app.route("/drives/<int:internship_id>/skill-gap/<int:student_id>", methods=["GET"])
@jwt_required()
def get_drive_skill_gap(internship_id, student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            "SELECT Student_ID, USN, Name, Skills, Parsed_Skills FROM STUDENT WHERE Student_ID = %s",
            (student_id,),
        )
        student = cursor.fetchone()
        cursor.execute(
            "SELECT Internship_ID, Role, Required_Skills FROM INTERNSHIP WHERE Internship_ID = %s",
            (internship_id,),
        )
        drive = cursor.fetchone()
        if not student or not drive:
            return api_response(success=False, error={"message": "Student or drive not found"}, status=404)

        # Include default/verified resume skills when available
        cursor.execute(
            """
            SELECT Parsed_Skills FROM STUDENT_RESUME
            WHERE Student_ID = %s AND Verification_Status = 'Verified'
            ORDER BY Is_Default DESC, Verified_At DESC LIMIT 1
            """,
            (student_id,),
        )
        res_row = cursor.fetchone()
        combined_skills = _combined_student_skills(student, res_row.get("Parsed_Skills") if res_row else None)
        gap = compute_skill_gap(combined_skills, drive.get("Required_Skills"))

        return api_response(
            success=True,
            data={"internship_id": internship_id, "role": drive.get("Role"), "student_id": student_id, "usn": student.get("USN"), **gap},
        )
    except Exception as e:
        return _internal_error_response(e)


# ================================================================
# APPLICATIONS (Verified Resume Gate + Duplicate + Tier Policy)
# ================================================================
@app.route("/applications", methods=["GET"])
@admin_required
def get_applications():
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        where_sql = f"WHERE {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"""
            SELECT
                a.App_ID, a.Student_ID, s.USN, s.Name AS Student_Name, s.Dept AS Branch,
                s.CGPA, s.Highest_Offer_Tier, i.Internship_ID, c.Company_Name, i.Role,
                i.Job_Type, i.Package_LPA, i.Placement_Tier, a.Resume_ID,
                r.Label AS Resume_Label, a.Status, a.Resume_Match_Score, a.Missing_Skills,
                a.Apply_Date, a.Notes, a.Reviewed_By, a.Reviewed_At, f.Name AS Reviewed_By_Name
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            LEFT JOIN STUDENT_RESUME r ON a.Resume_ID = r.Resume_ID
            LEFT JOIN FACULTY f ON a.Reviewed_By = f.Faculty_ID
            {where_sql}
            ORDER BY a.Resume_Match_Score DESC, s.CGPA DESC, a.App_ID DESC
            """,
            tuple(scope_params),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/applications-view", methods=["GET"])
@admin_required
def get_applications_view():
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("Branch", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        where_sql = f"WHERE {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"SELECT * FROM student_application_view {where_sql} ORDER BY App_ID DESC",
            tuple(scope_params),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/student-applications/<int:student_id>", methods=["GET"])
@jwt_required()
def get_student_applications(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            """
            SELECT
                a.App_ID, i.Internship_ID, c.Company_Name, i.Role, i.Job_Type,
                i.Package_LPA, i.Placement_Tier, a.Resume_ID, r.Label AS Resume_Label,
                a.Status, a.Resume_Match_Score, a.Missing_Skills, a.Apply_Date,
                a.Notes, a.Reviewed_At
            FROM APPLICATION a
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            LEFT JOIN STUDENT_RESUME r ON a.Resume_ID = r.Resume_ID
            WHERE a.Student_ID = %s
            ORDER BY a.App_ID DESC
            """,
            (student_id,),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/company-applications/<int:company_id>", methods=["GET"])
@admin_required
def get_company_applications(company_id):
    try:
        cursor.execute(
            """
            SELECT a.App_ID, s.USN, s.Name AS Student_Name, i.Role,
                   a.Status, a.Resume_Match_Score, a.Apply_Date
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            WHERE i.Company_ID = %s
            ORDER BY a.App_ID DESC
            """,
            (company_id,),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/apply", methods=["POST"])
@jwt_required()
def apply_internship():
    """Submit an application guarded by 4 mandatory checks:
      1. Duplicate check (`409` + logs `DUPLICATE_BLOCKED`)
      2. Eligibility & Placement Tier policy (`403` + logs `TIER_POLICY_BLOCKED` if tier-blocked)
      3. Verified Resume Gate (`403` if missing or not `Verified`)
      4. Skill-Gap Snapshot stored on `APPLICATION`
    """
    try:
        data = request.get_json() or {}
        student_id = data.get("student_id")
        internship_id = data.get("internship_id")
        requested_resume_id = data.get("resume_id")

        if not student_id or not internship_id:
            return api_response(success=False, error={"message": "student_id and internship_id are required"}, status=400)
        if not _can_access_student(student_id):
            return api_response(success=False, error={"message": "Cannot apply on behalf of another student"}, status=403)

        # 1. Duplicate check
        dup_result = check_duplicate_application(
            cursor, student_id=student_id, internship_id=internship_id,
            email=data.get("email"), usn=data.get("usn"),
        )
        if dup_result["is_duplicate"]:
            return api_response(
                success=False,
                error={"message": dup_result["reason"], "code": "DUPLICATE_BLOCKED"},
                data={"existing_app_id": dup_result["existing_app_id"]},
                status=409,
            )

        # 2. Eligibility + Placement Tier & One-Offer Policy Gate
        elig = check_student_drive_eligibility(cursor, student_id, internship_id)
        if not elig["exists"]:
            return api_response(success=False, error={"message": "Student or drive not found"}, status=404)
        if (elig["drive"].get("Status") or "Open") == "Closed":
            return api_response(
                success=False,
                error={
                    "message": "This drive is closed and no longer accepting applications.",
                    "code": "DRIVE_CLOSED",
                },
                status=400,
            )
        if _is_deadline_passed(elig["drive"].get("Deadline")):
            return api_response(
                success=False,
                error={
                    "message": "The application deadline for this drive has passed.",
                    "code": "DRIVE_DEADLINE_PASSED",
                },
                status=400,
            )
        if not elig["is_eligible"]:
            if elig.get("blocked_by_tier"):
                log_automation_event(
                    activity_type="TIER_POLICY_BLOCKED",
                    actor_role="student",
                    actor_id=student_id,
                    entity_type="application",
                    entity_id=internship_id,
                    summary=f"Tier policy blocked student #{student_id} ({elig['student'].get('Highest_Offer_Tier')}) from drive #{internship_id} ({elig['drive'].get('Placement_Tier')})",
                    metadata={"internship_id": internship_id, "reasons": elig["reasons"]},
                )
            return api_response(
                success=False,
                error={
                    "message": "Application blocked: student is not eligible for this drive",
                    "code": "TIER_POLICY_BLOCKED" if elig.get("blocked_by_tier") else "INELIGIBLE",
                    "reasons": elig["reasons"],
                },
                status=403,
            )

        # 3. Verified Resume Gate
        if requested_resume_id:
            cursor.execute(
                """
                SELECT Resume_ID, Label, Parsed_Skills, Verification_Status
                FROM STUDENT_RESUME
                WHERE Resume_ID = %s AND Student_ID = %s
                """,
                (int(requested_resume_id), student_id),
            )
            resume_row = cursor.fetchone()
        else:
            cursor.execute(
                """
                SELECT Resume_ID, Label, Parsed_Skills, Verification_Status
                FROM STUDENT_RESUME
                WHERE Student_ID = %s
                ORDER BY Is_Default DESC, Uploaded_At DESC
                LIMIT 1
                """,
                (student_id,),
            )
            resume_row = cursor.fetchone()

        if not resume_row or resume_row.get("Verification_Status") != "Verified":
            return api_response(
                success=False,
                error={
                    "message": "A verified resume is required to apply for drives",
                    "code": "RESUME_NOT_VERIFIED",
                },
                status=403,
            )

        # 4. Skill-Gap Snapshot from selected verified resume + profile skills
        combined_skills = _combined_student_skills(elig["student"], resume_row.get("Parsed_Skills"))
        gap = compute_skill_gap(combined_skills, elig["drive"].get("Required_Skills"))
        missing_csv = ", ".join(gap["missing_skills"]) if gap["missing_skills"] else None

        cursor.execute(
            """
            INSERT INTO APPLICATION
            (Student_ID, Internship_ID, Resume_ID, Status, Apply_Date, Resume_Match_Score, Missing_Skills)
            VALUES (%s, %s, %s, 'Applied', CURDATE(), %s, %s)
            """,
            (student_id, internship_id, resume_row["Resume_ID"], gap["match_score"], missing_csv),
        )
        db.commit()
        app_id = cursor.lastrowid

        log_activity(
            student_id=student_id,
            activity_type="APPLICATION_SUBMITTED",
            description=f"Student #{student_id} applied to {elig['drive'].get('Role')} (Match: {gap['match_score']}%)",
            module="applications",
            api="/apply",
            method="POST",
            entity_type="application",
            entity_id=app_id,
            extra_data={"internship_id": internship_id, "resume_id": resume_row["Resume_ID"], "match_score": gap["match_score"]},
        )

        return api_response(
            success=True,
            message="Application submitted successfully",
            data={
                "app_id": app_id,
                "resume_id": resume_row["Resume_ID"],
                "match_score": gap["match_score"],
                "matched_skills": gap["matched_skills"],
                "missing_skills": gap["missing_skills"],
            },
            status=201,
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


def _recalculate_highest_offer_tier(cursor, student_id):
    """Recalculate Highest_Offer_Tier strictly from Approved offers and Selected applications.

    Uses locking reads (`FOR UPDATE`) on STUDENT, DIRECT_OFFER, and APPLICATION so
    overlapping approvals/overrides for the same student serialize cleanly and
    never overwrite a higher committed tier with a stale snapshot.
    """
    cursor.execute("SELECT Student_ID FROM STUDENT WHERE Student_ID = %s FOR UPDATE", (student_id,))
    cursor.execute(
        """
        SELECT Placement_Tier
        FROM DIRECT_OFFER
        WHERE Student_ID = %s
          AND Status = 'Approved'
          AND Placement_Tier IN ('TIER_3', 'TIER_2', 'TIER_1')
        FOR UPDATE
        """,
        (student_id,),
    )
    offer_rows = cursor.fetchall()
    cursor.execute(
        """
        SELECT i.Placement_Tier
        FROM APPLICATION a
        JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
        WHERE a.Student_ID = %s
          AND a.Status = 'Selected'
          AND i.Placement_Tier IN ('TIER_3', 'TIER_2', 'TIER_1')
        FOR UPDATE
        """,
        (student_id,),
    )
    app_rows = cursor.fetchall()

    best_tier = "None"
    best_rank = 0
    for row in offer_rows + app_rows:
        tier = (row.get("Placement_Tier") or "None").strip()
        rank = TIER_RANK.get(tier, 0)
        if rank > best_rank:
            best_rank = rank
            best_tier = tier
    cursor.execute(
        "UPDATE STUDENT SET Highest_Offer_Tier = %s WHERE Student_ID = %s",
        (best_tier, student_id),
    )
    return best_tier


@app.route("/update-status", methods=["PUT"])
@admin_required
def update_application_status():
    try:
        data = request.get_json() or {}
        app_id = data.get("app_id")
        status_val = data.get("status")
        remarks = (data.get("remarks") or data.get("notes") or "").strip() or None
        is_override = bool(data.get("override", False))
        expected_status = data.get("expected_status")
        ctx = get_admin_context()

        if not app_id or status_val not in VALID_APP_STATUSES:
            return api_response(success=False, error={"message": f"app_id and valid status ({', '.join(VALID_APP_STATUSES)}) required"}, status=400)
        if status_val == "Rejected" and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when rejecting an application"}, status=400)
        if is_override and not ctx["is_super_admin"]:
            return api_response(success=False, error={"code": "SUPER_ADMIN_REQUIRED", "message": "Only Super Admin can override a recorded decision"}, status=403)
        if is_override and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when overriding a decision"}, status=400)

        cursor.execute(
            """
            SELECT a.Student_ID, a.Internship_ID, a.Status, a.Reviewed_By, a.Reviewed_At,
                   i.Placement_Tier, i.Role, c.Company_Name, s.Highest_Offer_Tier, s.Dept AS Branch, s.USN
            FROM APPLICATION a
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            WHERE a.App_ID = %s
            """,
            (app_id,),
        )
        app_row = cursor.fetchone()
        if not app_row:
            return api_response(success=False, error={"message": "Application not found"}, status=404)

        if not can_access_branch(app_row.get("Branch")):
            return api_response(
                success=False,
                error={"message": f"Forbidden: branch '{app_row.get('Branch')}' is outside your assigned branches"},
                status=403,
            )

        previous_status = app_row["Status"]
        if not is_override:
            if previous_status in ("Selected", "Rejected"):
                return _conflict_response(app_row.get("Reviewed_By"), app_row.get("Reviewed_At"), previous_status)
            if expected_status is not None:
                if expected_status in ("Selected", "Rejected"):
                    return api_response(
                        success=False,
                        error={
                            "code": "TERMINAL_STATUS_LOCKED",
                            "message": "Cannot transition from a terminal status without Super Admin override",
                        },
                        status=403,
                    )
                if expected_status not in ("Applied", "Interview"):
                    return api_response(
                        success=False,
                        error={"message": f"Invalid expected_status '{expected_status}'"},
                        status=400,
                    )
            lock_status = expected_status or previous_status
            if lock_status == status_val:
                return _conflict_response(app_row.get("Reviewed_By"), app_row.get("Reviewed_At"), previous_status)
            cursor.execute(
                """
                UPDATE APPLICATION
                SET Status = %s, Notes = COALESCE(%s, Notes), Reviewed_By = %s, Reviewed_At = NOW()
                WHERE App_ID = %s AND Status = %s AND Status NOT IN ('Selected', 'Rejected')
                """,
                (status_val, remarks, ctx["user_id"], app_id, lock_status),
            )
            if cursor.rowcount == 0:
                db.rollback()
                cursor.execute("SELECT Status, Reviewed_By, Reviewed_At FROM APPLICATION WHERE App_ID = %s", (app_id,))
                latest = cursor.fetchone() or app_row
                return _conflict_response(latest.get("Reviewed_By"), latest.get("Reviewed_At"), latest.get("Status"))
        else:
            cursor.execute(
                "SELECT Status FROM APPLICATION WHERE App_ID = %s FOR UPDATE",
                (app_id,),
            )
            locked = cursor.fetchone()
            if not locked:
                db.rollback()
                return api_response(success=False, error={"message": "Application not found"}, status=404)
            previous_status = locked["Status"]
            cursor.execute(
                """
                UPDATE APPLICATION
                SET Status = %s, Notes = COALESCE(%s, Notes), Reviewed_By = %s, Reviewed_At = NOW()
                WHERE App_ID = %s
                """,
                (status_val, remarks, ctx["user_id"], app_id),
            )

        # Recalculate Highest_Offer_Tier in both directions (upgrades and overrides/reverts)
        new_highest_tier = None
        if (
            (status_val == "Selected" or previous_status == "Selected")
            and app_row.get("Placement_Tier") in FULL_TIME_TIERS
        ):
            new_highest_tier = _recalculate_highest_offer_tier(cursor, app_row["Student_ID"])
            sync_student_eligibility_all_drives(
                app_row["Student_ID"], cursor=cursor, db=db, actor_role="admin", actor_id=ctx["user_id"], commit=False
            )
        db.commit()

        _log_decision_audit(
            activity_type="DECISION_OVERRIDE" if is_override else "APPLICATION_STATUS_UPDATED",
            action="OVERRIDE_APPLICATION_STATUS" if is_override else f"APPLICATION_{status_val.upper()}",
            previous_status=previous_status,
            new_status=status_val,
            reviewed_by_ctx=ctx,
            remarks=remarks,
            entity_type="application",
            entity_id=app_id,
            summary=f"{'Override: ' if is_override else ''}Application for {app_row.get('USN')} ({app_row['Company_Name']}) moved {previous_status} -> {status_val}",
            extra_metadata={"app_id": app_id, "branch": app_row.get("Branch"), "placement_tier": app_row.get("Placement_Tier")},
        )

        create_notification(
            cursor, db, category="Offer" if status_val == "Selected" else "Drive",
            title=f"Application Update: {app_row['Company_Name']}",
            message=f"Your application for {app_row['Role']} is now '{status_val}'." + (f" Remarks: {remarks}" if remarks else ""),
            target_student_id=app_row["Student_ID"],
        )
        return api_response(
            success=True,
            message="Application status updated successfully",
            data={
                "app_id": app_id,
                "status": status_val,
                "previous_status": previous_status,
                "highest_offer_tier": new_highest_tier,
                "reviewedBy": ctx["name"],
            },
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


# ================================================================
# DIRECT / OFF-CAMPUS OFFERS
# ================================================================
@app.route("/offers", methods=["GET"])
@jwt_required()
def list_offers():
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        if payload.get("role") == "admin":
            status_filter = request.args.get("status")
            conditions = []
            params = []
            if status_filter and status_filter != "All":
                conditions.append("o.Status = %s")
                params.append(status_filter)

            scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
            if scope_err:
                return api_response(success=False, error={"message": scope_err}, status=403)
            if scope_clause:
                conditions.append(scope_clause)
                params.extend(scope_params)

            where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
            cursor.execute(
                f"""
                SELECT o.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.Highest_Offer_Tier,
                       f.Name AS Reviewed_By_Name
                FROM DIRECT_OFFER o
                JOIN STUDENT s ON o.Student_ID = s.Student_ID
                LEFT JOIN FACULTY f ON o.Reviewed_By = f.Faculty_ID
                {where_sql}
                ORDER BY o.Created_At DESC, o.Offer_ID DESC
                """,
                tuple(params),
            )
        else:
            cursor.execute(
                """
                SELECT o.*, s.USN, s.Name AS Student_Name
                FROM DIRECT_OFFER o
                JOIN STUDENT s ON o.Student_ID = s.Student_ID
                WHERE o.Student_ID = %s
                ORDER BY o.Created_At DESC, o.Offer_ID DESC
                """,
                (payload.get("user_id"),),
            )
        rows = cursor.fetchall()
        for r in rows:
            r["letter_url"] = f"/offers/{r['Offer_ID']}/letter"
        return api_response(success=True, data=rows)
    except Exception as e:
        return _internal_error_response(e)


@app.route("/offers", methods=["POST"])
@jwt_required("student")
def submit_direct_offer():
    try:
        student_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id")
        company_name = (request.form.get("company_name") or "").strip()
        role = (request.form.get("role") or "").strip()
        offer_type = request.form.get("offer_type")
        package_lpa = request.form.get("package_lpa")
        stipend_monthly = request.form.get("stipend_monthly")
        letter = request.files.get("offer_letter_pdf")

        if not company_name or not role or offer_type not in ("Internship", "Full-Time") or not letter or not letter.filename:
            return api_response(
                success=False,
                error={"message": "company_name, role, offer_type ('Internship'|'Full-Time'), and offer_letter_pdf are required"},
                status=400,
            )

        filename = secure_filename(letter.filename)
        if not _allowed_file(filename, {"pdf"}):
            return api_response(success=False, error={"message": "Offer letter must be a PDF"}, status=400)

        lpa_val = round(float(package_lpa), 2) if package_lpa not in (None, "") else None
        stipend_val = int(stipend_monthly) if stipend_monthly not in (None, "") else None
        tier = classify_placement_tier(offer_type, lpa_val)

        file_bytes, pdf_err, pdf_status = _read_and_validate_pdf(
            letter, MAX_OFFER_PROOF_BYTES, "offer proofs"
        )
        if pdf_err:
            return api_response(success=False, error={"message": pdf_err}, status=pdf_status)

        # Lock student row to serialize identical pending offer checks & inserts cleanly
        cursor.execute("SELECT USN FROM STUDENT WHERE Student_ID = %s FOR UPDATE", (student_id,))
        stu_row = cursor.fetchone()
        if not stu_row:
            db.rollback()
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        cursor.execute(
            """
            SELECT Offer_ID FROM DIRECT_OFFER
            WHERE Student_ID = %s AND Status = 'Pending'
              AND LOWER(TRIM(Company_Name)) = LOWER(%s)
              AND LOWER(TRIM(Role)) = LOWER(%s)
              AND Offer_Type = %s
              AND ((Package_LPA IS NULL AND %s IS NULL) OR Package_LPA = %s)
              AND ((Stipend_Monthly IS NULL AND %s IS NULL) OR Stipend_Monthly = %s)
            LIMIT 1
            """,
            (student_id, company_name, role, offer_type, lpa_val, lpa_val, stipend_val, stipend_val),
        )
        if cursor.fetchone():
            db.rollback()
            return api_response(
                success=False,
                error={
                    "message": "An identical verification request is already under review.",
                    "code": "DUPLICATE_PENDING_REQUEST",
                },
                status=409,
            )

        usn_for_file = stu_row.get("USN") or f"STU{student_id}"
        stored_name = _build_offer_proof_filename(usn_for_file, company_name)
        letter_path = _store_pdf_file(file_bytes, stored_name)

        cursor.execute(
            """
            INSERT INTO DIRECT_OFFER
            (Student_ID, Company_Name, Role, Offer_Type, Package_LPA, Stipend_Monthly,
             Placement_Tier, Offer_Letter_Path, Status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'Pending')
            """,
            (student_id, company_name, role, offer_type, lpa_val, stipend_val, tier, letter_path),
        )
        db.commit()
        offer_id = cursor.lastrowid
        return api_response(
            success=True,
            message="Direct offer submitted for TPO verification",
            data={
                "offer_id": offer_id,
                "placement_tier": tier,
                "status": "Pending",
                "filename": stored_name,
            },
            status=201,
        )
    except PyMongoError as e:
        db.rollback()
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/admin/offers/<int:offer_id>", methods=["PATCH"])
@admin_required
def admin_review_offer(offer_id):
    try:
        data = request.get_json() or {}
        decision = data.get("status")
        remarks = (data.get("remarks") or "").strip() or None
        is_override = bool(data.get("override", False))
        ctx = get_admin_context()

        if decision not in ("Approved", "Rejected"):
            return api_response(success=False, error={"message": "status must be 'Approved' or 'Rejected'"}, status=400)
        if decision == "Rejected" and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when rejecting an offer"}, status=400)
        if is_override and not ctx["is_super_admin"]:
            return api_response(success=False, error={"code": "SUPER_ADMIN_REQUIRED", "message": "Only Super Admin can override a recorded decision"}, status=403)
        if is_override and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when overriding a decision"}, status=400)

        cursor.execute(
            """
            SELECT o.*, s.Dept AS Branch, s.USN
            FROM DIRECT_OFFER o
            JOIN STUDENT s ON o.Student_ID = s.Student_ID
            WHERE o.Offer_ID = %s
            """,
            (offer_id,),
        )
        offer = cursor.fetchone()
        if not offer:
            return api_response(success=False, error={"message": "Offer not found"}, status=404)

        if not can_access_branch(offer.get("Branch")):
            return api_response(
                success=False,
                error={"message": f"Forbidden: branch '{offer.get('Branch')}' is outside your assigned branches"},
                status=403,
            )

        admin_id = ctx["user_id"]
        student_id = offer["Student_ID"]
        previous_status = offer["Status"]

        if is_override:
            cursor.execute(
                "SELECT Status FROM DIRECT_OFFER WHERE Offer_ID = %s FOR UPDATE",
                (offer_id,),
            )
            locked = cursor.fetchone()
            if not locked:
                db.rollback()
                return api_response(success=False, error={"message": "Offer not found"}, status=404)
            previous_status = locked["Status"]
            cursor.execute(
                """
                UPDATE DIRECT_OFFER
                SET Status = %s, Admin_Remarks = %s, Reviewed_By = %s, Reviewed_At = NOW()
                WHERE Offer_ID = %s
                """,
                (decision, remarks, admin_id, offer_id),
            )
        else:
            cursor.execute(
                """
                UPDATE DIRECT_OFFER
                SET Status = %s, Admin_Remarks = %s, Reviewed_By = %s, Reviewed_At = NOW()
                WHERE Offer_ID = %s AND Status = 'Pending'
                """,
                (decision, remarks, admin_id, offer_id),
            )
            if cursor.rowcount == 0:
                db.rollback()
                cursor.execute(
                    "SELECT Status, Reviewed_By, Reviewed_At FROM DIRECT_OFFER WHERE Offer_ID = %s",
                    (offer_id,),
                )
                latest = cursor.fetchone() or offer
                return _conflict_response(latest.get("Reviewed_By"), latest.get("Reviewed_At"), latest.get("Status"))

        elig_summary = None
        offer_tier = offer["Placement_Tier"]
        new_highest_tier = None
        if decision == "Approved" or previous_status == "Approved":
            if offer_tier in FULL_TIME_TIERS:
                new_highest_tier = _recalculate_highest_offer_tier(cursor, student_id)
            elig_summary = sync_student_eligibility_all_drives(
                student_id, cursor=cursor, db=db, actor_role="admin", actor_id=admin_id, commit=False
            )
        db.commit()
        if decision == "Approved":
            create_notification(
                cursor, db, category="Offer",
                title=(
                    f"Direct Offer Re-approved: {offer['Company_Name']}"
                    if is_override and previous_status == "Rejected"
                    else f"Direct Offer Approved: {offer['Company_Name']}"
                ),
                message=(
                    f"Your {format_tier_label(offer_tier)} offer ({offer['Role']}) has been "
                    f"{'re-approved by Super Admin' if is_override and previous_status == 'Rejected' else 'verified'}. "
                    f"Drive eligibility has been updated."
                    + (f" Remarks: {remarks}" if is_override and remarks else "")
                ),
                target_student_id=student_id,
            )
        else:
            create_notification(
                cursor, db, category="Offer",
                title=(
                    f"Direct Offer Reverted: {offer['Company_Name']}"
                    if is_override and previous_status == "Approved"
                    else f"Direct Offer Rejected: {offer['Company_Name']}"
                ),
                message=(
                    f"Your submitted offer ({offer['Role']}) was "
                    f"{'reverted to Rejected by Super Admin' if is_override and previous_status == 'Approved' else 'rejected'}. "
                    f"Reason: {remarks}"
                ),
                target_student_id=student_id,
            )

        _log_decision_audit(
            activity_type="DECISION_OVERRIDE" if is_override else "OFFER_APPROVED",
            action="OVERRIDE_DIRECT_OFFER" if is_override else f"OFFER_{decision.upper()}",
            previous_status=previous_status,
            new_status=decision,
            reviewed_by_ctx=ctx,
            remarks=remarks,
            entity_type="offer",
            entity_id=offer_id,
            summary=f"{'Override: ' if is_override else ''}{format_tier_label(offer_tier)} offer {decision.lower()} for {offer.get('USN') or student_id}: {offer['Company_Name']} - {offer['Role']}",
            extra_metadata={"offer_id": offer_id, "branch": offer.get("Branch"), "placement_tier": offer_tier, "company_name": offer["Company_Name"]},
        )

        return api_response(
            success=True,
            message=f"Offer {decision.lower()}",
            data={
                "offer_id": offer_id,
                "status": decision,
                "previous_status": previous_status,
                "highest_offer_tier": new_highest_tier,
                "reviewedBy": ctx["name"],
                "eligibility_summary": elig_summary,
            },
        )
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/offers/<int:offer_id>/letter", methods=["GET"])
@jwt_required()
def download_offer_letter(offer_id):
    try:
        cursor.execute(
            """
            SELECT o.Student_ID, o.Company_Name, o.Offer_Letter_Path, o.Created_At, s.USN
            FROM DIRECT_OFFER o
            JOIN STUDENT s ON o.Student_ID = s.Student_ID
            WHERE o.Offer_ID = %s
            """,
            (offer_id,),
        )
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Offer not found"}, status=404)
        if not _can_access_student(row["Student_ID"]):
            return api_response(success=False, error={"message": "Forbidden"}, status=403)
        std_filename = _build_offer_proof_filename(
            row.get("USN") or f"STU{row['Student_ID']}",
            row.get("Company_Name"),
            row.get("Created_At"),
        )
        return _send_stored_file(
            row["Offer_Letter_Path"],
            fallback_name=std_filename,
            download_name=std_filename,
        )
    except Exception as e:
        return _internal_error_response(e)


# ================================================================
# INTERVIEW SLOT SCHEDULING
# ================================================================
@app.route("/interviews/allocate", methods=["POST"])
@admin_required
def allocate_interviews():
    try:
        data = request.get_json() or {}
        internship_id = data.get("internship_id")
        if not internship_id:
            return api_response(success=False, error={"message": "internship_id is required"}, status=400)

        result = allocate_interview_slots(
            cursor=cursor, db=db, internship_id=int(internship_id),
            round_type=data.get("round_type", "Technical"),
            start_time_str=data.get("start_time"),
            end_time_str=data.get("end_time"),
            slot_duration_minutes=int(data.get("slot_duration_minutes", 30)),
            panels=data.get("panels"),
            location_or_link=data.get("location_or_link", "Placement Cell / Online Meet"),
            include_statuses=data.get("include_statuses") or ["Interview"],
        )
        msg = f"Allocated {result['allocated_count']} interview slot(s)"
        if result["unallocated_overflow_count"] > 0:
            msg += f"; {result['unallocated_overflow_count']} candidate(s) exceeded end_time capacity"
        return api_response(success=True, message=msg, data=result, status=201)
    except ValueError as ve:
        db.rollback()
        return api_response(success=False, error={"message": str(ve)}, status=400)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/interviews", methods=["GET"])
@jwt_required()
def list_interviews():
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        conditions, params = [], []

        if payload.get("role") != "admin":
            conditions.append("sl.Student_ID = %s")
            params.append(payload.get("user_id"))
        else:
            scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
            if scope_err:
                return api_response(success=False, error={"message": scope_err}, status=403)
            if scope_clause:
                conditions.append(scope_clause)
                params.extend(scope_params)
            if request.args.get("student_id"):
                conditions.append("sl.Student_ID = %s")
                params.append(int(request.args["student_id"]))

        if request.args.get("internship_id"):
            conditions.append("sl.Internship_ID = %s")
            params.append(int(request.args["internship_id"]))

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        cursor.execute(
            f"""
            SELECT
                sl.Slot_ID, sl.App_ID, sl.Internship_ID, sl.Student_ID,
                s.USN, s.Name AS Student_Name, s.Dept AS Branch,
                c.Company_Name, i.Role, sl.Round_Type, sl.Panel_Name,
                sl.Start_Time, sl.End_Time, sl.Location_Or_Link, sl.Created_At,
                a.Status AS Application_Status
            FROM INTERVIEW_SLOT sl
            JOIN STUDENT s ON sl.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON sl.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            LEFT JOIN APPLICATION a ON sl.App_ID = a.App_ID
            {where_clause}
            ORDER BY sl.Created_At DESC, sl.Slot_ID DESC
            """,
            tuple(params),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/interviews/<int:slot_id>", methods=["DELETE"])
@admin_required
def delete_interview_slot(slot_id):
    try:
        cursor.execute("DELETE FROM INTERVIEW_SLOT WHERE Slot_ID = %s", (slot_id,))
        db.commit()
        if cursor.rowcount == 0:
            return api_response(success=False, error={"message": "Slot not found"}, status=404)
        return api_response(success=True, message="Interview slot deleted")
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


# ================================================================
# REPORTS (INTERNSHIP COMPLETION DOCUMENTS)
# ================================================================
@app.route("/reports", methods=["GET"])
@admin_required
def list_reports():
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        where_sql = f"WHERE {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"""
            SELECT r.Report_ID, r.Student_ID, s.USN, s.Name AS Student_Name, s.Dept AS Branch,
                   r.Faculty_ID, r.File_Path, r.Submission_Date
            FROM REPORT r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            {where_sql}
            ORDER BY r.Report_ID DESC
            """,
            tuple(scope_params),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return _internal_error_response(e)


@app.route("/reports/<int:report_id>", methods=["GET"])
@jwt_required()
def get_report(report_id):
    cursor.execute("SELECT Report_ID, Student_ID, Faculty_ID, File_Path, Submission_Date FROM REPORT WHERE Report_ID = %s", (report_id,))
    report = cursor.fetchone()
    if not report:
        return api_response(success=False, error={"message": "Report not found"}, status=404)
    if not _can_access_student(report["Student_ID"]):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    return api_response(success=True, data=report)


@app.route("/reports/<int:report_id>/download", methods=["GET"])
@jwt_required()
def download_report(report_id):
    cursor.execute("SELECT Student_ID, File_Path FROM REPORT WHERE Report_ID = %s", (report_id,))
    row = cursor.fetchone()
    if not row:
        return api_response(success=False, error={"message": "Report not found"}, status=404)
    if not _can_access_student(row["Student_ID"]):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    return _send_stored_file(row["File_Path"], f"report_{report_id}.pdf")


@app.route("/upload-report", methods=["POST"])
@jwt_required()
def upload_report():
    try:
        file = request.files.get("file")
        if not file or not file.filename:
            return api_response(success=False, error={"message": "No file selected"}, status=400)
        student_id = request.form.get("student_id")
        faculty_id = request.form.get("faculty_id") or None
        if not student_id:
            return api_response(success=False, error={"message": "student_id is required"}, status=400)
        if not _can_access_student(student_id):
            return api_response(success=False, error={"message": "Forbidden"}, status=403)

        filename = secure_filename(file.filename)
        file_bytes, pdf_err, pdf_status = _read_and_validate_pdf(
            file, MAX_REPORT_BYTES, "internship reports"
        )
        if pdf_err:
            return api_response(success=False, error={"message": pdf_err}, status=pdf_status)

        stored_filename = f"{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{filename}"
        rel_path = _store_pdf_file(file_bytes, stored_filename)
        cursor.execute(
            "INSERT INTO REPORT (Student_ID, Faculty_ID, File_Path, Submission_Date) VALUES (%s, %s, %s, CURDATE())",
            (student_id, faculty_id, rel_path),
        )
        db.commit()
        return api_response(success=True, message="Report uploaded successfully", data={"report_id": cursor.lastrowid, "file_path": rel_path}, status=201)
    except PyMongoError as e:
        db.rollback()
        return _storage_unavailable_response(e)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


# ================================================================
# INTELLIGENCE, AUDIT FEED, NOTIFICATIONS & EXPORTS
# ================================================================
@app.route("/analytics/summary", methods=["GET"])
@admin_required
def analytics_summary():
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        scoped_where = f"WHERE {scope_clause}" if scope_clause else ""
        scoped_and = f"AND {scope_clause}" if scope_clause else ""
        sp = tuple(scope_params)

        def _count(sql, params=()):
            cursor.execute(sql, params)
            return int((cursor.fetchone() or {}).get("cnt") or 0)

        total_students = _count(f"SELECT COUNT(*) AS cnt FROM STUDENT s {scoped_where}", sp)
        placed_students = _count(
            f"SELECT COUNT(*) AS cnt FROM STUDENT s WHERE s.Highest_Offer_Tier != 'None' {scoped_and}",
            sp,
        )
        placement_rate = round((placed_students / total_students) * 100, 1) if total_students else 0.0

        pending_academics = _count(
            f"""
            SELECT COUNT(*) AS cnt
            FROM ACADEMIC_VERIFICATION_REQUEST r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            WHERE r.Status = 'Pending' {scoped_and}
            """,
            sp,
        )
        pending_resumes = _count(
            f"""
            SELECT COUNT(*) AS cnt
            FROM STUDENT_RESUME r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            WHERE r.Verification_Status = 'Pending' {scoped_and}
            """,
            sp,
        )
        pending_offers = _count(
            f"""
            SELECT COUNT(*) AS cnt
            FROM DIRECT_OFFER o
            JOIN STUDENT s ON o.Student_ID = s.Student_ID
            WHERE o.Status = 'Pending' {scoped_and}
            """,
            sp,
        )

        return api_response(
            success=True,
            data={
                "total_students": total_students,
                "total_companies": _count("SELECT COUNT(*) AS cnt FROM COMPANY"),
                "total_internships": _count("SELECT COUNT(*) AS cnt FROM INTERNSHIP"),
                "total_applications": _count(
                    f"""
                    SELECT COUNT(*) AS cnt
                    FROM APPLICATION a
                    JOIN STUDENT s ON a.Student_ID = s.Student_ID
                    {scoped_where}
                    """,
                    sp,
                ),
                "total_selected": _count(
                    f"""
                    SELECT COUNT(*) AS cnt
                    FROM APPLICATION a
                    JOIN STUDENT s ON a.Student_ID = s.Student_ID
                    WHERE a.Status = 'Selected' {scoped_and}
                    """,
                    sp,
                ),
                "total_interviews_scheduled": _count(
                    f"""
                    SELECT COUNT(*) AS cnt
                    FROM INTERVIEW_SLOT sl
                    JOIN STUDENT s ON sl.Student_ID = s.Student_ID
                    {scoped_where}
                    """,
                    sp,
                ),
                "total_reports": _count(
                    f"""
                    SELECT COUNT(*) AS cnt
                    FROM REPORT r
                    JOIN STUDENT s ON r.Student_ID = s.Student_ID
                    {scoped_where}
                    """,
                    sp,
                ),
                "placed_students": placed_students,
                "placement_rate": placement_rate,
                "pending_verifications": pending_academics + pending_resumes + pending_offers,
                "pending_breakdown": {
                    "academics": pending_academics,
                    "resumes": pending_resumes,
                    "offers": pending_offers,
                },
                "blocked_duplicates": get_activity_count("DUPLICATE_BLOCKED"),
                "blocked_tier_policy": get_activity_count("TIER_POLICY_BLOCKED"),
                "total_activity_logs": get_activity_count(),
            },
        )
    except Exception as e:
        return _internal_error_response(e)


@app.route("/analytics/applications/status-breakdown", methods=["GET"])
@admin_required
def analytics_app_status_breakdown():
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        where_sql = f"WHERE {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"""
            SELECT a.Status, COUNT(*) AS cnt
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            {where_sql}
            GROUP BY a.Status
            """,
            tuple(scope_params),
        )
        breakdown = [{"status": r["Status"], "count": int(r["cnt"])} for r in cursor.fetchall()]
        return api_response(success=True, data={"breakdown": breakdown})
    except Exception as e:
        return _internal_error_response(e)


@app.route("/analytics/branch-breakdown", methods=["GET"])
@admin_required
def analytics_branch_breakdown():
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        where_sql = f"WHERE {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"""
            SELECT
                s.Dept AS branch,
                COUNT(DISTINCT s.Student_ID) AS total_students,
                COUNT(DISTINCT CASE WHEN s.Highest_Offer_Tier != 'None' THEN s.Student_ID END) AS placed_students
            FROM STUDENT s
            {where_sql}
            GROUP BY s.Dept
            ORDER BY total_students DESC
            """,
            tuple(scope_params),
        )
        rows = cursor.fetchall()
        for r in rows:
            total = int(r["total_students"] or 0)
            placed = int(r["placed_students"] or 0)
            r["total_students"] = total
            r["placed_students"] = placed
            r["placement_rate"] = round((placed / total) * 100, 1) if total else 0.0
        return api_response(success=True, data={"breakdown": rows})
    except Exception as e:
        return _internal_error_response(e)


@app.route("/analytics/company-breakdown", methods=["GET"])
@admin_required
def analytics_company_breakdown():
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        if scope_clause:
            app_join = f"""
                LEFT JOIN (
                    SELECT a.App_ID, a.Internship_ID, a.Status
                    FROM APPLICATION a
                    JOIN STUDENT s ON a.Student_ID = s.Student_ID
                    WHERE {scope_clause}
                ) a ON i.Internship_ID = a.Internship_ID
            """
        else:
            app_join = "LEFT JOIN APPLICATION a ON i.Internship_ID = a.Internship_ID"
        cursor.execute(
            f"""
            SELECT
                c.Company_Name AS company_name,
                COUNT(DISTINCT i.Internship_ID) AS total_drives,
                COUNT(DISTINCT a.App_ID) AS total_applications,
                COUNT(DISTINCT CASE WHEN a.Status = 'Selected' THEN a.App_ID END) AS selected_count
            FROM COMPANY c
            LEFT JOIN INTERNSHIP i ON c.Company_ID = i.Company_ID
            {app_join}
            GROUP BY c.Company_ID, c.Company_Name
            ORDER BY selected_count DESC, total_applications DESC
            """,
            tuple(scope_params),
        )
        return api_response(success=True, data={"breakdown": cursor.fetchall()})
    except Exception as e:
        return _internal_error_response(e)


@app.route("/analytics/skill-radar", methods=["GET"])
@admin_required
def analytics_skill_radar():
    """Campus Skill Demand vs. Supply Gap Radar."""
    try:
        limit = int(request.args.get("limit", 15))
        return api_response(success=True, data=get_campus_skill_radar(cursor, limit=limit))
    except Exception as e:
        return _internal_error_response(e)


@app.route("/analytics/funnel/<int:drive_id>", methods=["GET"])
@admin_required
def analytics_drive_funnel(drive_id):
    """Drive conversion funnel: eligible -> applied -> shortlisted -> selected."""
    try:
        scope_clause, scope_params, scope_err = _branch_scope_clause("s.Dept", request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        scoped_and = f"AND {scope_clause}" if scope_clause else ""
        sp = tuple([drive_id] + scope_params)

        cursor.execute(
            f"""
            SELECT COUNT(*) AS cnt
            FROM DRIVE_ELIGIBILITY e
            JOIN STUDENT s ON e.Student_ID = s.Student_ID
            WHERE e.Internship_ID = %s AND e.Is_Eligible = 1 {scoped_and}
            """,
            sp,
        )
        eligible = int((cursor.fetchone() or {}).get("cnt") or 0)

        cursor.execute(
            f"""
            SELECT COUNT(*) AS cnt
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            WHERE a.Internship_ID = %s {scoped_and}
            """,
            sp,
        )
        applied = int((cursor.fetchone() or {}).get("cnt") or 0)

        cursor.execute(
            f"""
            SELECT COUNT(*) AS cnt
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            WHERE a.Internship_ID = %s AND a.Status IN ('Interview', 'Selected') {scoped_and}
            """,
            sp,
        )
        shortlisted = int((cursor.fetchone() or {}).get("cnt") or 0)

        cursor.execute(
            f"""
            SELECT COUNT(*) AS cnt
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            WHERE a.Internship_ID = %s AND a.Status = 'Selected' {scoped_and}
            """,
            sp,
        )
        selected = int((cursor.fetchone() or {}).get("cnt") or 0)

        return api_response(success=True, data={"eligible": eligible, "applied": applied, "shortlisted": shortlisted, "selected": selected})
    except Exception as e:
        return _internal_error_response(e)


@app.route("/admin/audit-feed", methods=["GET"])
@admin_required
def admin_audit_feed():
    """Fetch canonical automation audit events from MongoDB Atlas."""
    try:
        activity_type = request.args.get("activity_type") or None
        limit = int(request.args.get("limit", 50))
        events = get_recent_activities(limit=limit, activity_type=activity_type)
        return api_response(success=True, data={"events": events, "mongo_connected": is_mongo_connected()})
    except Exception as e:
        return _internal_error_response(e)


@app.route("/analytics/recent-activities", methods=["GET"])
@admin_required
def analytics_recent_activities():
    try:
        limit = int(request.args.get("limit", 15))
        activity_type = request.args.get("type") or None
        return api_response(success=True, data={"activities": get_recent_activities(limit=limit, activity_type=activity_type)})
    except Exception as e:
        return _internal_error_response(e)


# --- Notifications & Broadcasts ---
@app.route("/notifications", methods=["GET"])
@jwt_required()
def get_notifications():
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        if payload.get("role") == "admin":
            cursor.execute("SELECT * FROM NOTIFICATION ORDER BY Created_At DESC, Notification_ID DESC LIMIT 50")
            rows = cursor.fetchall()
        else:
            student_id = payload.get("user_id")
            cursor.execute("SELECT Dept FROM STUDENT WHERE Student_ID = %s", (student_id,))
            branch = (cursor.fetchone() or {}).get("Dept")
            cursor.execute(
                """
                SELECT * FROM NOTIFICATION
                WHERE Target_Student_ID = %s
                   OR (Target_Student_ID IS NULL AND (Target_Branch IS NULL OR UPPER(Target_Branch) = UPPER(%s)))
                ORDER BY Created_At DESC, Notification_ID DESC
                LIMIT 50
                """,
                (student_id, branch or ""),
            )
            rows = cursor.fetchall()

        unread_count = 0
        for r in rows:
            r["Is_Read"] = bool(r["Is_Read"])
            if not r["Is_Read"]:
                unread_count += 1
        return api_response(success=True, data={"notifications": rows, "unread_count": unread_count})
    except Exception as e:
        return _internal_error_response(e)


@app.route("/notifications/<int:notification_id>/read", methods=["PATCH"])
@jwt_required()
def mark_notification_read(notification_id):
    try:
        cursor.execute("UPDATE NOTIFICATION SET Is_Read = TRUE WHERE Notification_ID = %s", (notification_id,))
        db.commit()
        if cursor.rowcount == 0:
            return api_response(success=False, error={"message": "Notification not found"}, status=404)
        return api_response(success=True, message="Notification marked as read")
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


@app.route("/admin/notifications/broadcast", methods=["POST"])
@admin_required
def send_broadcast_notification():
    try:
        data = request.get_json() or {}
        title = (data.get("title") or "").strip()
        message = (data.get("message") or "").strip()
        target_branch = (data.get("target_branch") or "").strip().upper() or None
        if target_branch == "ALL":
            target_branch = None
        elif target_branch and target_branch not in ALLOWED_BRANCHES:
            return api_response(
                success=False,
                error={"message": f"Invalid target_branch '{target_branch}'. Allowed: {', '.join(ALLOWED_BRANCHES)}, ALL"},
                status=400,
            )

        if not title or not message:
            return api_response(success=False, error={"message": "title and message are required"}, status=400)

        admin_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id") or 0
        notif_id = create_notification(
            cursor, db, category="Broadcast", title=title, message=message, target_branch=target_branch
        )
        log_automation_event(
            activity_type="BROADCAST_SENT",
            actor_role="admin",
            actor_id=admin_id,
            entity_type="student",
            entity_id=notif_id,
            summary=f"Broadcast sent to {target_branch or 'ALL branches'}: {title}",
            metadata={"notification_id": notif_id, "target_branch": target_branch, "title": title},
        )
        return api_response(success=True, message="Broadcast sent", data={"notification_id": notif_id}, status=201)
    except Exception as e:
        db.rollback()
        return _internal_error_response(e)


# --- CSV / PDF Analytics Export ---
def _fetch_export_rows(report_type, scope_clause=None, scope_params=()):
    sp = tuple(scope_params)
    if report_type == "placements":
        scoped_and = f"AND {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"""
            SELECT USN, Student_Name, Branch, CGPA, Company_Name, Internship_Role,
                   Placement_Tier, Package_LPA, Apply_Date
            FROM student_application_view
            WHERE Application_Status = 'Selected' {scoped_and}
            ORDER BY Company_Name, Student_Name
            """,
            sp,
        )
        headers = ["USN", "Student Name", "Branch", "CGPA", "Company", "Role", "Tier", "Package LPA", "Apply Date"]
        keys = ["USN", "Student_Name", "Branch", "CGPA", "Company_Name", "Internship_Role", "Placement_Tier", "Package_LPA", "Apply_Date"]
    elif report_type == "eligibility":
        scoped_where = f"WHERE {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"""
            SELECT s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.CGPA, s.Active_Backlogs,
                   c.Company_Name, i.Role, i.Placement_Tier,
                   CASE WHEN e.Is_Eligible = 1 THEN 'Eligible' ELSE 'Ineligible' END AS Eligibility,
                   e.Reasons
            FROM DRIVE_ELIGIBILITY e
            JOIN STUDENT s ON e.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON e.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            {scoped_where}
            ORDER BY c.Company_Name, i.Role, e.Is_Eligible DESC, s.USN
            """,
            sp,
        )
        headers = ["USN", "Student", "Branch", "CGPA", "Backlogs", "Company", "Role", "Tier", "Status", "Reasons"]
        keys = ["USN", "Student_Name", "Branch", "CGPA", "Active_Backlogs", "Company_Name", "Role", "Placement_Tier", "Eligibility", "Reasons"]
    else:
        scoped_where = f"WHERE {scope_clause}" if scope_clause else ""
        cursor.execute(
            f"""
            SELECT USN, Student_Name, Branch, CGPA, Company_Name, Internship_Role,
                   Placement_Tier, Application_Status, Resume_Match_Score, Apply_Date
            FROM student_application_view
            {scoped_where}
            ORDER BY Apply_Date DESC, App_ID DESC
            """,
            sp,
        )
        headers = ["USN", "Student", "Branch", "CGPA", "Company", "Role", "Tier", "Status", "Match %", "Apply Date"]
        keys = ["USN", "Student_Name", "Branch", "CGPA", "Company_Name", "Internship_Role", "Placement_Tier", "Application_Status", "Resume_Match_Score", "Apply_Date"]

    rows = []
    for r in cursor.fetchall():
        vals = []
        for k in keys:
            val = r.get(k)
            if k == "Reasons":
                val = "; ".join(_parse_json_list(val))
            elif isinstance(val, (datetime, date)):
                val = val.isoformat()
            elif val is None:
                val = ""
            vals.append(str(val))
        rows.append(vals)
    return headers, rows


@app.route("/analytics/export", methods=["GET"])
@admin_required
def export_analytics_report():
    fmt = (request.args.get("format") or "csv").lower()
    report_type = (request.args.get("type") or "applications").lower()
    if fmt not in ("csv", "pdf") or report_type not in ("applications", "placements", "eligibility"):
        return api_response(success=False, error={"message": "Invalid format or report type"}, status=400)

    try:
        branch_col = "s.Dept" if report_type == "eligibility" else "Branch"
        scope_clause, scope_params, scope_err = _branch_scope_clause(branch_col, request.args.get("branch"))
        if scope_err:
            return api_response(success=False, error={"message": scope_err}, status=403)
        headers, rows = _fetch_export_rows(report_type, scope_clause=scope_clause, scope_params=scope_params)
        filename_base = f"rnsit_placement_{report_type}_{datetime.now().strftime('%Y%m%d')}"

        if fmt == "csv":
            output = io.StringIO()
            writer = csv.writer(output)
            writer.writerow(headers)
            writer.writerows(rows)
            return Response(
                output.getvalue(),
                mimetype="text/csv",
                headers={"Content-Disposition": f'attachment; filename="{filename_base}.csv"'},
            )

        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

        pdf_buf = io.BytesIO()
        doc = SimpleDocTemplate(pdf_buf, pagesize=landscape(A4), leftMargin=24, rightMargin=24, topMargin=28, bottomMargin=28)
        styles = getSampleStyleSheet()
        elements = [
            Paragraph("RNSIT Placement &amp; Career Intelligence Platform", styles["Title"]),
            Paragraph(f"Report: {report_type.title()} &nbsp;|&nbsp; Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')} &nbsp;|&nbsp; Rows: {len(rows)}", styles["Normal"]),
            Spacer(1, 12),
        ]
        table_data = [headers] + (rows if rows else [["No records found"] + [""] * (len(headers) - 1)])
        formatted = [[c[:62] + "..." if len(c) > 65 else c for c in r] for r in table_data]
        tbl = Table(formatted, repeatRows=1)
        tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1B365D")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#DDE2E9")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F6F7F9")]),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ]))
        elements.append(tbl)
        doc.build(elements)
        pdf_buf.seek(0)
        return send_file(pdf_buf, mimetype="application/pdf", as_attachment=True, download_name=f"{filename_base}.pdf")
    except Exception as e:
        return _internal_error_response(e)


if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "False").lower() in ("1", "true", "yes")
    app.run(debug=debug, threaded=False)
