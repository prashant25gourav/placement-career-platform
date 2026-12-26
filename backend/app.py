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
import io
import json
import os
import re
from datetime import date, datetime, timezone
from decimal import Decimal

from flask import Flask, Response, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

import db_config
from auth import admin_required, create_token, jwt_required
from mongo_config import (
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
    TIER_RANK,
    check_student_drive_eligibility,
    classify_placement_tier,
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
    CORS(app)
else:
    _allowed_origins = [o.strip().rstrip("/") for o in _raw_cors_origins.split(",") if o.strip()]
    CORS(app, origins=_allowed_origins)

ALLOWED_EXTENSIONS = {"pdf", "doc", "docx"}
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB
UPLOAD_FOLDER = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER

VALID_APP_STATUSES = ("Applied", "Interview", "Selected", "Rejected")
USN_REGEX = re.compile(r"^1RN\d{2}[A-Z]{2}\d{3}$")
RNSIT_EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9._%+-]+@rnsit\.ac\.in$", re.IGNORECASE)

db = db_config.db
cursor = db_config.cursor


@app.before_request
def _ensure_db():
    """Reconnect MySQL if an idle cloud connection dropped."""
    global db, cursor
    try:
        db_config.get_db()
    except Exception:
        pass
    db = db_config.db
    cursor = db_config.cursor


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
    """Save PDF bytes to MongoDB GridFS (or local uploads/ fallback)."""
    if is_mongo_connected():
        file_id = save_file_to_mongo(io.BytesIO(file_bytes), stored_name, content_type="application/pdf")
        return f"mongodb://{file_id}"
    local_path = os.path.join(app.config["UPLOAD_FOLDER"], stored_name)
    with open(local_path, "wb") as f:
        f.write(file_bytes)
    return os.path.join("uploads", stored_name)


def _send_stored_file(file_path, fallback_name="document.pdf"):
    """Stream a file from MongoDB GridFS or local uploads/ safely."""
    if not file_path:
        return api_response(success=False, error={"message": "File path not found"}, status=404)
    if file_path.startswith("mongodb://"):
        file_id = file_path.replace("mongodb://", "")
        grid_out = get_file_from_mongo(file_id)
        return send_file(
            io.BytesIO(grid_out.read()),
            download_name=grid_out.filename or fallback_name,
            mimetype="application/pdf" if (grid_out.filename or fallback_name).lower().endswith(".pdf") else None,
            as_attachment=True,
        )

    file_abspath = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), file_path))
    uploads_abs = os.path.abspath(app.config["UPLOAD_FOLDER"])
    if os.path.commonpath([uploads_abs, file_abspath]) != uploads_abs or not os.path.exists(file_abspath):
        return api_response(success=False, error={"message": "File not found on server"}, status=404)
    return send_from_directory(
        os.path.dirname(file_abspath),
        os.path.basename(file_abspath),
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
        return True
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
        db_error = str(e)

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

        if len(str(password)) < 6:
            return api_response(
                success=False,
                error={"message": "Password must be at least 6 characters"},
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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
                       GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Parsed_Skills,
                       CGPA, Active_Backlogs, Highest_Offer_Tier, Password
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
                       GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Parsed_Skills,
                       CGPA, Active_Backlogs, Highest_Offer_Tier, Password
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
        token = create_token(role="student", user_id=student["Student_ID"], email=student["Email"], usn=student.get("USN"))
        return api_response(success=True, data={"student": student, "token": token}, message="Login successful")
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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

        stored_password = faculty.get("Password")
        if not stored_password or not check_password_hash(stored_password, password):
            return api_response(success=False, error={"message": "Invalid password"}, status=401)

        faculty.pop("Password", None)
        token = create_token(role="admin", user_id=faculty.get("Faculty_ID"), email=faculty.get("Email"))
        return api_response(success=True, data={"token": token, "faculty": faculty}, message="Login successful")
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/admin/admins", methods=["GET"])
@admin_required
def list_admins():
    """List all provisioned Admin accounts (excludes password hashes)."""
    try:
        cursor.execute(
            "SELECT Faculty_ID, Name, Dept, Email FROM FACULTY ORDER BY Faculty_ID ASC"
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/admin/admins", methods=["POST"])
@admin_required
def create_admin():
    """Provision a new Admin account internally (Admin-only, no public signup)."""
    try:
        data = request.get_json() or {}
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        department = (data.get("department") or data.get("dept") or "").strip().upper() or "CSE"
        password = data.get("password") or ""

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

        if len(str(password)) < 6:
            return api_response(
                success=False,
                error={"message": "Password must be at least 6 characters"},
                status=400,
            )

        cursor.execute("SELECT Faculty_ID FROM FACULTY WHERE LOWER(Email) = %s", (email,))
        if cursor.fetchone():
            return api_response(
                success=False,
                error={"message": "An admin with this email already exists"},
                status=409,
            )

        hashed_password = generate_password_hash(password, method="pbkdf2:sha256")
        cursor.execute(
            "INSERT INTO FACULTY (Name, Dept, Email, Password) VALUES (%s, %s, %s, %s)",
            (name, department, email, hashed_password),
        )
        db.commit()
        new_id = cursor.lastrowid

        actor_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id") or 0
        log_automation_event(
            activity_type="ADMIN_PROVISIONED",
            actor_role="admin",
            actor_id=actor_id,
            entity_type="admin",
            entity_id=new_id,
            summary=f"Provisioned new Admin account: {name} ({email}, {department})",
            metadata={"faculty_id": new_id, "email": email, "department": department},
        )

        return api_response(
            success=True,
            message="Admin account provisioned successfully",
            data={"Faculty_ID": new_id, "Name": name, "Email": email, "Dept": department},
            status=201,
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/auth/token", methods=["POST"])
def get_auth_token():
    try:
        data = request.get_json() or {}
        password = data.get("password")
        admin_password = os.getenv("ADMIN_PASSWORD")
        if not password or not admin_password:
            return api_response(success=False, error={"message": "Invalid request or ADMIN_PASSWORD not configured"}, status=400)
        if password != admin_password:
            return api_response(success=False, error={"message": "Invalid credentials"}, status=401)
        token = create_token(role="admin", user_id=0, email="admin")
        return api_response(success=True, data={"token": token}, message="Token issued")
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        if len(str(new_password)) < 6:
            return api_response(success=False, error={"message": "New password must be at least 6 characters"}, status=400)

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
        return api_response(success=False, error={"message": str(e)}, status=500)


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

        branch = (request.args.get("branch") or "").strip().upper()
        if branch and branch != "ALL":
            conditions.append("UPPER(Dept) = %s")
            params.append(branch)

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
            else:
                conditions.append("Highest_Offer_Tier = %s")
                params.append(tier)

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        cursor.execute(
            f"""
            SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                   GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Parsed_Skills,
                   CGPA, Active_Backlogs, Highest_Offer_Tier, Updated_At
            FROM STUDENT
            {where_clause}
            ORDER BY Student_ID ASC
            """,
            tuple(params),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/students/<int:student_id>", methods=["GET"])
@jwt_required()
def get_student_profile(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Batch_Year, Email, Phone,
                   GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Parsed_Skills,
                   CGPA, Active_Backlogs, Highest_Offer_Tier, Updated_At
            FROM STUDENT
            WHERE Student_ID = %s
            """,
            (student_id,),
        )
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)
        return api_response(success=True, data=student)
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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
                   GitHub_URL, LinkedIn_URL, Bio, Skills, Resume_File_Path, Parsed_Skills,
                   CGPA, Active_Backlogs, Highest_Offer_Tier, Updated_At
            FROM STUDENT WHERE Student_ID = %s
            """,
            (student_id,),
        )
        return api_response(
            success=True,
            message="Profile updated successfully",
            data={"student": cursor.fetchone()},
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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

        cgpa_val = float(proposed_cgpa)
        if cgpa_val < 0 or cgpa_val > 10:
            return api_response(success=False, error={"message": "proposed_cgpa must be between 0 and 10"}, status=400)
        backlogs_val = int(proposed_backlogs)
        if backlogs_val < 0:
            return api_response(success=False, error={"message": "proposed_backlogs cannot be negative"}, status=400)

        filename = secure_filename(proof_file.filename)
        if not _allowed_file(filename, {"pdf"}):
            return api_response(success=False, error={"message": "Proof file must be a PDF"}, status=400)

        cursor.execute("SELECT CGPA, Active_Backlogs FROM STUDENT WHERE Student_ID = %s", (student_id,))
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        file_bytes = proof_file.read()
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
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/admin/verifications/academics", methods=["GET"])
@admin_required
def admin_list_academic_verifications():
    try:
        status_filter = request.args.get("status")
        if status_filter and status_filter != "All":
            cursor.execute(
                """
                SELECT r.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.Email
                FROM ACADEMIC_VERIFICATION_REQUEST r
                JOIN STUDENT s ON r.Student_ID = s.Student_ID
                WHERE r.Status = %s
                ORDER BY r.Created_At DESC, r.Request_ID DESC
                """,
                (status_filter,),
            )
        else:
            cursor.execute(
                """
                SELECT r.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.Email
                FROM ACADEMIC_VERIFICATION_REQUEST r
                JOIN STUDENT s ON r.Student_ID = s.Student_ID
                ORDER BY r.Created_At DESC, r.Request_ID DESC
                """
            )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/admin/verifications/academics/<int:req_id>", methods=["PATCH"])
@admin_required
def admin_review_academic_verification(req_id):
    """Approve/Reject academic change. On Approved, atomically updates STUDENT,
    flags stale resumes automatically via snapshot comparison, re-syncs eligibility,
    logs ACADEMIC_VERIFIED to MongoDB, and sends a Verification notification.
    """
    try:
        data = request.get_json() or {}
        decision = data.get("status")
        remarks = (data.get("remarks") or "").strip() or None
        if decision not in ("Approved", "Rejected"):
            return api_response(success=False, error={"message": "status must be 'Approved' or 'Rejected'"}, status=400)
        if decision == "Rejected" and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when rejecting a request"}, status=400)

        cursor.execute("SELECT * FROM ACADEMIC_VERIFICATION_REQUEST WHERE Request_ID = %s", (req_id,))
        req_row = cursor.fetchone()
        if not req_row:
            return api_response(success=False, error={"message": "Verification request not found"}, status=404)

        admin_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id") or 0
        student_id = req_row["Student_ID"]

        cursor.execute(
            """
            UPDATE ACADEMIC_VERIFICATION_REQUEST
            SET Status = %s, Admin_Remarks = %s, Reviewed_By = %s, Reviewed_At = NOW()
            WHERE Request_ID = %s
            """,
            (decision, remarks, admin_id, req_id),
        )

        elig_summary = None
        if decision == "Approved":
            cursor.execute(
                "UPDATE STUDENT SET CGPA = %s, Active_Backlogs = %s WHERE Student_ID = %s",
                (req_row["Proposed_CGPA"], req_row["Proposed_Backlogs"], student_id),
            )
            db.commit()

            # Re-sync eligibility across all drives
            elig_summary = sync_student_eligibility_all_drives(
                student_id, cursor=cursor, db=db, actor_role="admin", actor_id=admin_id
            )

            log_automation_event(
                activity_type="ACADEMIC_VERIFIED",
                actor_role="admin",
                actor_id=admin_id,
                entity_type="student",
                entity_id=student_id,
                summary=(
                    f"Academic update approved for student #{student_id}: "
                    f"CGPA {req_row['Current_CGPA']} -> {req_row['Proposed_CGPA']}, "
                    f"Backlogs {req_row['Current_Backlogs']} -> {req_row['Proposed_Backlogs']}"
                ),
                metadata={
                    "request_id": req_id,
                    "old_cgpa": float(req_row["Current_CGPA"]),
                    "new_cgpa": float(req_row["Proposed_CGPA"]),
                    "old_backlogs": int(req_row["Current_Backlogs"]),
                    "new_backlogs": int(req_row["Proposed_Backlogs"]),
                    "eligibility_summary": elig_summary,
                },
            )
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

        return api_response(
            success=True,
            message=f"Academic verification request {decision.lower()}",
            data={"request_id": req_id, "status": decision, "eligibility_summary": elig_summary},
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        if not _allowed_file(filename, {"pdf"}):
            return api_response(success=False, error={"message": "Only PDF resumes are allowed"}, status=400)

        file_bytes = file.read()
        if not file_bytes:
            return api_response(success=False, error={"message": "Uploaded file is empty"}, status=400)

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
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/admin/verifications/resumes", methods=["GET"])
@admin_required
def admin_list_resumes():
    try:
        status_filter = request.args.get("status")
        if status_filter and status_filter != "All":
            cursor.execute(
                """
                SELECT r.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch,
                       s.CGPA AS Current_CGPA, s.Active_Backlogs AS Current_Backlogs
                FROM STUDENT_RESUME r
                JOIN STUDENT s ON r.Student_ID = s.Student_ID
                WHERE r.Verification_Status = %s
                ORDER BY r.Uploaded_At DESC, r.Resume_ID DESC
                """,
                (status_filter,),
            )
        else:
            cursor.execute(
                """
                SELECT r.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch,
                       s.CGPA AS Current_CGPA, s.Active_Backlogs AS Current_Backlogs
                FROM STUDENT_RESUME r
                JOIN STUDENT s ON r.Student_ID = s.Student_ID
                ORDER BY r.Uploaded_At DESC, r.Resume_ID DESC
                """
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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/admin/verifications/resumes/<int:resume_id>", methods=["PATCH"])
@admin_required
def admin_review_resume(resume_id):
    try:
        data = request.get_json() or {}
        decision = data.get("status")
        remarks = (data.get("remarks") or "").strip() or None
        if decision not in ("Verified", "Rejected"):
            return api_response(success=False, error={"message": "status must be 'Verified' or 'Rejected'"}, status=400)
        if decision == "Rejected" and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when rejecting a resume"}, status=400)

        cursor.execute("SELECT * FROM STUDENT_RESUME WHERE Resume_ID = %s", (resume_id,))
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Resume not found"}, status=404)

        admin_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id") or 0
        cursor.execute(
            """
            UPDATE STUDENT_RESUME
            SET Verification_Status = %s, Admin_Remarks = %s,
                Verified_At = CASE WHEN %s = 'Verified' THEN NOW() ELSE NULL END
            WHERE Resume_ID = %s
            """,
            (decision, remarks, decision, resume_id),
        )
        db.commit()

        log_automation_event(
            activity_type="RESUME_VERIFIED",
            actor_role="admin",
            actor_id=admin_id,
            entity_type="resume",
            entity_id=resume_id,
            summary=f"Resume '{row['Label']}' (#{resume_id}) marked {decision} for student #{row['Student_ID']}",
            metadata={"resume_id": resume_id, "student_id": row["Student_ID"], "status": decision, "remarks": remarks},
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
        return api_response(success=True, message=f"Resume marked as {decision}", data={"resume_id": resume_id, "status": decision})
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        if not _allowed_file(filename, {"pdf"}):
            return api_response(success=False, error={"message": "Only PDF resumes are supported"}, status=400)
        file_bytes = file.read()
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
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
                title=f"New {placement_tier} Drive: {cname}",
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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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

        cursor.execute(
            """
            SELECT
                s.Student_ID, s.USN, s.Name, s.Dept, s.Email, s.CGPA,
                s.Active_Backlogs, s.Highest_Offer_Tier,
                e.Is_Eligible, e.Reasons, e.Evaluated_At
            FROM STUDENT s
            LEFT JOIN DRIVE_ELIGIBILITY e
                ON e.Student_ID = s.Student_ID AND e.Internship_ID = %s
            ORDER BY e.Is_Eligible DESC, s.CGPA DESC, s.Student_ID ASC
            """,
            (internship_id,),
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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


# ================================================================
# APPLICATIONS (Verified Resume Gate + Duplicate + Tier Policy)
# ================================================================
@app.route("/applications", methods=["GET"])
@admin_required
def get_applications():
    try:
        cursor.execute(
            """
            SELECT
                a.App_ID, a.Student_ID, s.USN, s.Name AS Student_Name, s.Dept AS Branch,
                s.CGPA, s.Highest_Offer_Tier, i.Internship_ID, c.Company_Name, i.Role,
                i.Job_Type, i.Package_LPA, i.Placement_Tier, a.Resume_ID,
                r.Label AS Resume_Label, a.Status, a.Resume_Match_Score, a.Missing_Skills,
                a.Apply_Date
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            LEFT JOIN STUDENT_RESUME r ON a.Resume_ID = r.Resume_ID
            ORDER BY a.Resume_Match_Score DESC, s.CGPA DESC, a.App_ID DESC
            """
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/applications-view", methods=["GET"])
@admin_required
def get_applications_view():
    try:
        cursor.execute("SELECT * FROM student_application_view ORDER BY App_ID DESC")
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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
                a.Status, a.Resume_Match_Score, a.Missing_Skills, a.Apply_Date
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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/update-status", methods=["PUT"])
@admin_required
def update_application_status():
    try:
        data = request.get_json() or {}
        app_id = data.get("app_id")
        status_val = data.get("status")
        notes = data.get("notes")

        if not app_id or status_val not in VALID_APP_STATUSES:
            return api_response(success=False, error={"message": f"app_id and valid status ({', '.join(VALID_APP_STATUSES)}) required"}, status=400)

        cursor.execute(
            """
            SELECT a.Student_ID, a.Internship_ID, i.Placement_Tier, i.Role, c.Company_Name, s.Highest_Offer_Tier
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

        cursor.execute("UPDATE APPLICATION SET Status = %s, Notes = COALESCE(%s, Notes) WHERE App_ID = %s", (status_val, notes, app_id))

        # Upgrade student's Highest_Offer_Tier when selected on a Full-Time drive
        if status_val == "Selected" and app_row.get("Placement_Tier") in ("Standard", "Dream", "Super Dream"):
            cur_rank = TIER_RANK.get(app_row.get("Highest_Offer_Tier") or "None", 0)
            new_rank = TIER_RANK.get(app_row["Placement_Tier"], 0)
            if new_rank > cur_rank:
                cursor.execute(
                    "UPDATE STUDENT SET Highest_Offer_Tier = %s WHERE Student_ID = %s",
                    (app_row["Placement_Tier"], app_row["Student_ID"]),
                )
        db.commit()

        if status_val == "Selected" and app_row.get("Placement_Tier") in ("Standard", "Dream", "Super Dream"):
            sync_student_eligibility_all_drives(app_row["Student_ID"], cursor=cursor, db=db, actor_role="admin")

        create_notification(
            cursor, db, category="Offer" if status_val == "Selected" else "Drive",
            title=f"Application Update: {app_row['Company_Name']}",
            message=f"Your application for {app_row['Role']} is now '{status_val}'.",
            target_student_id=app_row["Student_ID"],
        )
        return api_response(success=True, message="Application status updated successfully")
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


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
            if status_filter and status_filter != "All":
                cursor.execute(
                    """
                    SELECT o.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.Highest_Offer_Tier
                    FROM DIRECT_OFFER o
                    JOIN STUDENT s ON o.Student_ID = s.Student_ID
                    WHERE o.Status = %s
                    ORDER BY o.Created_At DESC, o.Offer_ID DESC
                    """,
                    (status_filter,),
                )
            else:
                cursor.execute(
                    """
                    SELECT o.*, s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.Highest_Offer_Tier
                    FROM DIRECT_OFFER o
                    JOIN STUDENT s ON o.Student_ID = s.Student_ID
                    ORDER BY o.Created_At DESC, o.Offer_ID DESC
                    """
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
        return api_response(success=False, error={"message": str(e)}, status=500)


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

        lpa_val = float(package_lpa) if package_lpa not in (None, "") else None
        stipend_val = int(stipend_monthly) if stipend_monthly not in (None, "") else None
        tier = classify_placement_tier(offer_type, lpa_val)

        file_bytes = letter.read()
        stored_name = f"offer_{student_id}_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{filename}"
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
            data={"offer_id": offer_id, "placement_tier": tier, "status": "Pending"},
            status=201,
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/admin/offers/<int:offer_id>", methods=["PATCH"])
@admin_required
def admin_review_offer(offer_id):
    try:
        data = request.get_json() or {}
        decision = data.get("status")
        remarks = (data.get("remarks") or "").strip() or None
        if decision not in ("Approved", "Rejected"):
            return api_response(success=False, error={"message": "status must be 'Approved' or 'Rejected'"}, status=400)
        if decision == "Rejected" and not remarks:
            return api_response(success=False, error={"message": "Remarks are required when rejecting an offer"}, status=400)

        cursor.execute("SELECT * FROM DIRECT_OFFER WHERE Offer_ID = %s", (offer_id,))
        offer = cursor.fetchone()
        if not offer:
            return api_response(success=False, error={"message": "Offer not found"}, status=404)

        admin_id = (getattr(request, "jwt_payload", {}) or {}).get("user_id") or 0
        student_id = offer["Student_ID"]

        cursor.execute(
            """
            UPDATE DIRECT_OFFER
            SET Status = %s, Admin_Remarks = %s, Reviewed_By = %s, Reviewed_At = NOW()
            WHERE Offer_ID = %s
            """,
            (decision, remarks, admin_id, offer_id),
        )

        elig_summary = None
        if decision == "Approved":
            offer_tier = offer["Placement_Tier"]
            if offer_tier in ("Standard", "Dream", "Super Dream"):
                cursor.execute("SELECT Highest_Offer_Tier FROM STUDENT WHERE Student_ID = %s", (student_id,))
                cur_tier = (cursor.fetchone() or {}).get("Highest_Offer_Tier") or "None"
                if TIER_RANK.get(offer_tier, 0) > TIER_RANK.get(cur_tier, 0):
                    cursor.execute(
                        "UPDATE STUDENT SET Highest_Offer_Tier = %s WHERE Student_ID = %s",
                        (offer_tier, student_id),
                    )
            db.commit()
            elig_summary = sync_student_eligibility_all_drives(
                student_id, cursor=cursor, db=db, actor_role="admin", actor_id=admin_id
            )
            log_automation_event(
                activity_type="OFFER_APPROVED",
                actor_role="admin",
                actor_id=admin_id,
                entity_type="offer",
                entity_id=offer_id,
                summary=f"Approved {offer_tier} offer for student #{student_id}: {offer['Company_Name']} — {offer['Role']}",
                metadata={"offer_id": offer_id, "student_id": student_id, "placement_tier": offer_tier, "company_name": offer["Company_Name"]},
            )
            create_notification(
                cursor, db, category="Offer",
                title=f"Direct Offer Approved: {offer['Company_Name']}",
                message=f"Your {offer_tier} offer ({offer['Role']}) has been verified. Drive eligibility has been updated.",
                target_student_id=student_id,
            )
        else:
            db.commit()
            create_notification(
                cursor, db, category="Offer",
                title=f"Direct Offer Rejected: {offer['Company_Name']}",
                message=f"Your submitted offer #{offer_id} was rejected. Reason: {remarks}",
                target_student_id=student_id,
            )

        return api_response(
            success=True,
            message=f"Offer {decision.lower()}",
            data={"offer_id": offer_id, "status": decision, "eligibility_summary": elig_summary},
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/offers/<int:offer_id>/letter", methods=["GET"])
@jwt_required()
def download_offer_letter(offer_id):
    try:
        cursor.execute("SELECT Student_ID, Offer_Letter_Path FROM DIRECT_OFFER WHERE Offer_ID = %s", (offer_id,))
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Offer not found"}, status=404)
        if not _can_access_student(row["Student_ID"]):
            return api_response(success=False, error={"message": "Forbidden"}, status=403)
        return _send_stored_file(row["Offer_Letter_Path"], f"offer_letter_{offer_id}.pdf")
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/interviews", methods=["GET"])
@jwt_required()
def list_interviews():
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        conditions, params = [], []

        if payload.get("role") != "admin":
            conditions.append("sl.Student_ID = %s")
            params.append(payload.get("user_id"))
        elif request.args.get("student_id"):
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
                sl.Start_Time, sl.End_Time, sl.Location_Or_Link
            FROM INTERVIEW_SLOT sl
            JOIN STUDENT s ON sl.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON sl.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            {where_clause}
            ORDER BY sl.Start_Time ASC, sl.Panel_Name ASC
            """,
            tuple(params),
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


# ================================================================
# REPORTS (INTERNSHIP COMPLETION DOCUMENTS)
# ================================================================
@app.route("/reports", methods=["GET"])
@admin_required
def list_reports():
    try:
        cursor.execute(
            """
            SELECT r.Report_ID, r.Student_ID, s.USN, s.Name AS Student_Name,
                   r.Faculty_ID, r.File_Path, r.Submission_Date
            FROM REPORT r
            JOIN STUDENT s ON r.Student_ID = s.Student_ID
            ORDER BY r.Report_ID DESC
            """
        )
        return api_response(success=True, data=cursor.fetchall())
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/reports/<int:report_id>", methods=["GET"])
@jwt_required()
def get_report(report_id):
    cursor.execute("SELECT Report_ID, Student_ID, Faculty_ID, File_Path, Submission_Date FROM REPORT WHERE Report_ID = %s", (report_id,))
    report = cursor.fetchone()
    if not report:
        return api_response(success=False, error={"message": "Report not found"}, status=404)
    return api_response(success=True, data=report)


@app.route("/reports/<int:report_id>/download", methods=["GET"])
def download_report(report_id):
    cursor.execute("SELECT File_Path FROM REPORT WHERE Report_ID = %s", (report_id,))
    row = cursor.fetchone()
    if not row:
        return api_response(success=False, error={"message": "Report not found"}, status=404)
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

        filename = secure_filename(file.filename)
        if not _allowed_file(filename):
            return api_response(success=False, error={"message": f"Allowed file types: {', '.join(sorted(ALLOWED_EXTENSIONS))}"}, status=400)

        stored_filename = f"{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{filename}"
        rel_path = _store_pdf_file(file.read(), stored_filename)
        cursor.execute(
            "INSERT INTO REPORT (Student_ID, Faculty_ID, File_Path, Submission_Date) VALUES (%s, %s, %s, CURDATE())",
            (student_id, faculty_id, rel_path),
        )
        db.commit()
        return api_response(success=True, message="Report uploaded successfully", data={"report_id": cursor.lastrowid, "file_path": rel_path}, status=201)
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


# ================================================================
# INTELLIGENCE, AUDIT FEED, NOTIFICATIONS & EXPORTS
# ================================================================
@app.route("/analytics/summary", methods=["GET"])
@admin_required
def analytics_summary():
    try:
        def _count(sql):
            cursor.execute(sql)
            return int((cursor.fetchone() or {}).get("cnt") or 0)

        total_students = _count("SELECT COUNT(*) AS cnt FROM STUDENT")
        placed_students = _count("SELECT COUNT(*) AS cnt FROM STUDENT WHERE Highest_Offer_Tier != 'None'")
        placement_rate = round((placed_students / total_students) * 100, 1) if total_students else 0.0

        pending_academics = _count("SELECT COUNT(*) AS cnt FROM ACADEMIC_VERIFICATION_REQUEST WHERE Status = 'Pending'")
        pending_resumes = _count("SELECT COUNT(*) AS cnt FROM STUDENT_RESUME WHERE Verification_Status = 'Pending'")
        pending_offers = _count("SELECT COUNT(*) AS cnt FROM DIRECT_OFFER WHERE Status = 'Pending'")

        return api_response(
            success=True,
            data={
                "total_students": total_students,
                "total_companies": _count("SELECT COUNT(*) AS cnt FROM COMPANY"),
                "total_internships": _count("SELECT COUNT(*) AS cnt FROM INTERNSHIP"),
                "total_applications": _count("SELECT COUNT(*) AS cnt FROM APPLICATION"),
                "total_selected": _count("SELECT COUNT(*) AS cnt FROM APPLICATION WHERE Status = 'Selected'"),
                "total_interviews_scheduled": _count("SELECT COUNT(*) AS cnt FROM INTERVIEW_SLOT"),
                "total_reports": _count("SELECT COUNT(*) AS cnt FROM REPORT"),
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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/analytics/applications/status-breakdown", methods=["GET"])
@admin_required
def analytics_app_status_breakdown():
    try:
        cursor.execute("SELECT Status, COUNT(*) AS cnt FROM APPLICATION GROUP BY Status")
        breakdown = [{"status": r["Status"], "count": int(r["cnt"])} for r in cursor.fetchall()]
        return api_response(success=True, data={"breakdown": breakdown})
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/analytics/branch-breakdown", methods=["GET"])
@admin_required
def analytics_branch_breakdown():
    try:
        cursor.execute(
            """
            SELECT
                s.Dept AS branch,
                COUNT(DISTINCT s.Student_ID) AS total_students,
                COUNT(DISTINCT CASE WHEN s.Highest_Offer_Tier != 'None' THEN s.Student_ID END) AS placed_students
            FROM STUDENT s
            GROUP BY s.Dept
            ORDER BY total_students DESC
            """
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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/analytics/company-breakdown", methods=["GET"])
@admin_required
def analytics_company_breakdown():
    try:
        cursor.execute(
            """
            SELECT
                c.Company_Name AS company_name,
                COUNT(DISTINCT i.Internship_ID) AS total_drives,
                COUNT(DISTINCT a.App_ID) AS total_applications,
                COUNT(DISTINCT CASE WHEN a.Status = 'Selected' THEN a.App_ID END) AS selected_count
            FROM COMPANY c
            LEFT JOIN INTERNSHIP i ON c.Company_ID = i.Company_ID
            LEFT JOIN APPLICATION a ON i.Internship_ID = a.Internship_ID
            GROUP BY c.Company_ID, c.Company_Name
            ORDER BY selected_count DESC, total_applications DESC
            """
        )
        return api_response(success=True, data={"breakdown": cursor.fetchall()})
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/analytics/skill-radar", methods=["GET"])
@admin_required
def analytics_skill_radar():
    """Campus Skill Demand vs. Supply Gap Radar."""
    try:
        limit = int(request.args.get("limit", 15))
        return api_response(success=True, data=get_campus_skill_radar(cursor, limit=limit))
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/analytics/funnel/<int:drive_id>", methods=["GET"])
@admin_required
def analytics_drive_funnel(drive_id):
    """Drive conversion funnel: eligible -> applied -> shortlisted -> selected."""
    try:
        cursor.execute("SELECT COUNT(*) AS cnt FROM DRIVE_ELIGIBILITY WHERE Internship_ID = %s AND Is_Eligible = 1", (drive_id,))
        eligible = int((cursor.fetchone() or {}).get("cnt") or 0)

        cursor.execute("SELECT COUNT(*) AS cnt FROM APPLICATION WHERE Internship_ID = %s", (drive_id,))
        applied = int((cursor.fetchone() or {}).get("cnt") or 0)

        cursor.execute("SELECT COUNT(*) AS cnt FROM APPLICATION WHERE Internship_ID = %s AND Status IN ('Interview', 'Selected')", (drive_id,))
        shortlisted = int((cursor.fetchone() or {}).get("cnt") or 0)

        cursor.execute("SELECT COUNT(*) AS cnt FROM APPLICATION WHERE Internship_ID = %s AND Status = 'Selected'", (drive_id,))
        selected = int((cursor.fetchone() or {}).get("cnt") or 0)

        return api_response(success=True, data={"eligible": eligible, "applied": applied, "shortlisted": shortlisted, "selected": selected})
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/analytics/recent-activities", methods=["GET"])
@admin_required
def analytics_recent_activities():
    try:
        limit = int(request.args.get("limit", 15))
        activity_type = request.args.get("type") or None
        return api_response(success=True, data={"activities": get_recent_activities(limit=limit, activity_type=activity_type)})
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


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
        return api_response(success=False, error={"message": str(e)}, status=500)


# --- CSV / PDF Analytics Export ---
def _fetch_export_rows(report_type):
    if report_type == "placements":
        cursor.execute(
            """
            SELECT USN, Student_Name, Branch, CGPA, Company_Name, Internship_Role,
                   Placement_Tier, Package_LPA, Apply_Date
            FROM student_application_view
            WHERE Application_Status = 'Selected'
            ORDER BY Company_Name, Student_Name
            """
        )
        headers = ["USN", "Student Name", "Branch", "CGPA", "Company", "Role", "Tier", "Package LPA", "Apply Date"]
        keys = ["USN", "Student_Name", "Branch", "CGPA", "Company_Name", "Internship_Role", "Placement_Tier", "Package_LPA", "Apply_Date"]
    elif report_type == "eligibility":
        cursor.execute(
            """
            SELECT s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.CGPA, s.Active_Backlogs,
                   c.Company_Name, i.Role, i.Placement_Tier,
                   CASE WHEN e.Is_Eligible = 1 THEN 'Eligible' ELSE 'Ineligible' END AS Eligibility,
                   e.Reasons
            FROM DRIVE_ELIGIBILITY e
            JOIN STUDENT s ON e.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON e.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            ORDER BY c.Company_Name, i.Role, e.Is_Eligible DESC, s.USN
            """
        )
        headers = ["USN", "Student", "Branch", "CGPA", "Backlogs", "Company", "Role", "Tier", "Status", "Reasons"]
        keys = ["USN", "Student_Name", "Branch", "CGPA", "Active_Backlogs", "Company_Name", "Role", "Placement_Tier", "Eligibility", "Reasons"]
    else:
        cursor.execute(
            """
            SELECT USN, Student_Name, Branch, CGPA, Company_Name, Internship_Role,
                   Placement_Tier, Application_Status, Resume_Match_Score, Apply_Date
            FROM student_application_view
            ORDER BY Apply_Date DESC, App_ID DESC
            """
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
        headers, rows = _fetch_export_rows(report_type)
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
        return api_response(success=False, error={"message": str(e)}, status=500)


if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "False").lower() in ("1", "true", "yes")
    app.run(debug=debug, threaded=False)
