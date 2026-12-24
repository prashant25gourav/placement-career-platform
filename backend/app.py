"""Flask REST API for the Student Placement & Career Intelligence Platform.

Integrates:
  - MySQL 8.0 (`placement_platform`) for ACID relational data
  - MongoDB Atlas + GridFS for automation/audit logs and PDF storage
  - Dedicated automation modules under `backend/services/`:
      * eligibility.py     (automated drive eligibility engine)
      * duplicate_check.py (strict duplicate application prevention)
      * resume_parser.py   (PDF resume parsing & JD skill-gap analysis)
      * slot_allocator.py  (deterministic interview slot scheduler)
"""

import csv
import io
import json
import os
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
    save_file_to_mongo,
)
from services.duplicate_check import check_duplicate_application
from services.eligibility import (
    check_student_drive_eligibility,
    recompute_drive_eligibility,
    recompute_student_eligibility,
)
from services.resume_parser import (
    compute_skill_gap,
    parse_and_log_resume,
    parse_skill_list,
)
from services.slot_allocator import allocate_interview_slots

app = Flask(__name__)
CORS(app)

# Upload configuration
ALLOWED_EXTENSIONS = {"pdf", "doc", "docx"}
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB limit
UPLOAD_FOLDER = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER

VALID_APP_STATUSES = ("Applied", "Interview", "Selected", "Rejected")

# Active MySQL handles refreshed before each request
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
    """Recursively convert Decimal/date/datetime values into clean JSON types."""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, list):
        return [_json_safe(v) for v in value]
    if isinstance(value, dict):
        return {k: _json_safe(v) for k, v in value.items()}
    return value


def _parse_reasons(raw):
    """Safely decode JSON reasons list stored in DRIVE_ELIGIBILITY.Reasons."""
    if not raw:
        return []
    if isinstance(raw, list):
        return raw
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else [str(parsed)]
    except Exception:
        return [str(raw)]


def _combined_student_skills(student_row):
    """Merge self-declared Skills and PDF-extracted Parsed_Skills without duplicates."""
    manual = parse_skill_list(student_row.get("Skills"))
    parsed = parse_skill_list(student_row.get("Parsed_Skills"))
    return parse_skill_list(",".join(manual + parsed))


def _can_access_student(student_id):
    """Admins can access any student; students can only access their own record."""
    payload = getattr(request, "jwt_payload", {}) or {}
    if payload.get("role") == "admin":
        return True
    token_user_id = payload.get("user_id")
    # If legacy token had no user_id, deny cross-student edits safely
    return token_user_id is not None and int(token_user_id) == int(student_id)


def api_response(success=True, data=None, message=None, error=None, status=200, meta=None):
    """Return a consistent JSON envelope across all API routes."""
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
    return api_response(
        success=False,
        error={"message": "File size exceeds 10MB limit"},
        status=413,
    )


# ================================================================
# HEALTH & STATUS
# ================================================================
@app.route("/")
def home():
    return api_response(
        success=True,
        message="Placement & Career Intelligence Platform API running",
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
# AUTHENTICATION (STUDENT & FACULTY/ADMIN)
# ================================================================
@app.route("/register-student", methods=["POST"])
def register_student():
    try:
        data = request.get_json()
        if not data:
            return api_response(success=False, error={"message": "No data received"}, status=400)

        usn = (data.get("usn") or "").strip().upper() or None
        name = (data.get("name") or "").strip()
        dept = (data.get("dept") or "").strip().upper()
        semester = data.get("semester")
        email = (data.get("email") or "").strip().lower()
        phone = data.get("phone")
        skills = data.get("skills")
        cgpa = data.get("cgpa")
        active_backlogs = data.get("active_backlogs", 0)
        password = data.get("password")

        if not name or not dept or not email or not password:
            return api_response(success=False, error={"message": "Missing required fields (name, dept, email, password)"}, status=400)

        # Validate CGPA
        cgpa_val = None
        if cgpa is not None and cgpa != "":
            try:
                cgpa_val = float(cgpa)
            except (ValueError, TypeError):
                return api_response(success=False, error={"message": "CGPA must be numeric"}, status=400)
            if cgpa_val < 0 or cgpa_val > 10:
                return api_response(success=False, error={"message": "CGPA must be between 0 and 10"}, status=400)

        # Validate active backlogs
        try:
            backlogs_val = int(active_backlogs or 0)
            if backlogs_val < 0:
                return api_response(success=False, error={"message": "Active backlogs cannot be negative"}, status=400)
        except (ValueError, TypeError):
            return api_response(success=False, error={"message": "Active backlogs must be an integer"}, status=400)

        # Validate semester if provided
        sem_val = None
        if semester is not None and semester != "":
            try:
                sem_val = int(semester)
            except (ValueError, TypeError):
                return api_response(success=False, error={"message": "Semester must be an integer"}, status=400)

        # Duplicate check on email or USN
        if usn:
            cursor.execute("SELECT Student_ID FROM STUDENT WHERE LOWER(Email) = %s OR UPPER(USN) = %s", (email, usn))
        else:
            cursor.execute("SELECT Student_ID FROM STUDENT WHERE LOWER(Email) = %s", (email,))
        if cursor.fetchone():
            return api_response(success=False, error={"message": "Student with this email or USN already exists"}, status=400)

        hashed_password = generate_password_hash(password, method="pbkdf2:sha256")
        cursor.execute(
            """
            INSERT INTO STUDENT
            (USN, Name, Dept, Semester, Email, Phone, Skills, CGPA, Active_Backlogs, Password)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (usn, name, dept, sem_val, email, phone, skills, cgpa_val, backlogs_val, hashed_password),
        )
        db.commit()
        new_student_id = cursor.lastrowid

        # Compute initial drive eligibility for the newly registered student
        recompute_student_eligibility(cursor, db, new_student_id)

        return api_response(
            success=True,
            message="Student registered successfully",
            data={"student_id": new_student_id},
            status=201,
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/login-student", methods=["POST"])
def login_student():
    try:
        data = request.get_json()
        if not data:
            return api_response(success=False, error={"message": "No data received"}, status=400)

        email = (data.get("email") or "").strip().lower()
        password = data.get("password")
        if not email or not password:
            return api_response(success=False, error={"message": "Email and password are required"}, status=400)

        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Email, Phone, Skills,
                   Resume_File_Path, Parsed_Skills, CGPA, Active_Backlogs, Password
            FROM STUDENT
            WHERE LOWER(Email) = %s
            """,
            (email,),
        )
        student = cursor.fetchone()
        if not student:
            return api_response(success=False, error={"message": "Student not found"}, status=404)

        stored_password = student.get("Password")
        if stored_password:
            if not check_password_hash(stored_password, password):
                return api_response(success=False, error={"message": "Invalid password"}, status=401)
        elif password != "password":
            return api_response(success=False, error={"message": "Legacy account: use 'password' to login"}, status=401)

        student.pop("Password", None)

        log_activity(
            student_id=student["Student_ID"],
            activity_type="login",
            description="Student logged into the platform",
            module="authentication",
            api="/login-student",
            method="POST",
            extra_data={"email": student["Email"], "usn": student.get("USN"), "department": student["Dept"]},
        )

        token = create_token(
            role="student",
            user_id=student["Student_ID"],
            email=student["Email"],
            usn=student.get("USN"),
        )
        return api_response(success=True, data={"student": student, "token": token}, message="Login successful")
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/register-faculty", methods=["POST"])
def register_faculty():
    try:
        data = request.get_json()
        if not data:
            return api_response(success=False, error={"message": "No data received"}, status=400)

        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        dept = (data.get("dept") or "").strip()
        password = data.get("password")

        if not name or not email or not password:
            return api_response(success=False, error={"message": "Missing required fields"}, status=400)

        cursor.execute("SELECT Faculty_ID FROM FACULTY WHERE LOWER(Email) = %s", (email,))
        if cursor.fetchone():
            return api_response(success=False, error={"message": "Faculty already registered"}, status=400)

        hashed_password = generate_password_hash(password, method="pbkdf2:sha256")
        cursor.execute(
            "INSERT INTO FACULTY (Name, Dept, Email, Password) VALUES (%s, %s, %s, %s)",
            (name, dept, email, hashed_password),
        )
        db.commit()
        return api_response(success=True, message="Faculty registered successfully", status=201)
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/login-faculty", methods=["POST"])
def login_faculty():
    try:
        data = request.get_json()
        if not data:
            return api_response(success=False, error={"message": "No data received"}, status=400)

        email = (data.get("email") or "").strip().lower()
        password = data.get("password")
        if not email or not password:
            return api_response(success=False, error={"message": "Email and password are required"}, status=400)

        cursor.execute("SELECT * FROM FACULTY WHERE LOWER(Email) = %s", (email,))
        faculty = cursor.fetchone()

        if not faculty:
            admin_password = os.getenv("ADMIN_PASSWORD")
            if email == "admin" and admin_password and password == admin_password:
                token = create_token(role="admin", user_id=0, email="admin")
                return api_response(
                    success=True,
                    data={"token": token, "faculty": {"Name": "Placement Admin", "Email": "admin"}},
                    message="Login successful",
                )
            return api_response(success=False, error={"message": "Faculty not found"}, status=404)

        stored_password = faculty.get("Password")
        if stored_password:
            if not check_password_hash(stored_password, password):
                return api_response(success=False, error={"message": "Invalid password"}, status=401)
        elif password != "password":
            return api_response(success=False, error={"message": "Legacy account: use 'password' to login"}, status=401)

        faculty.pop("Password", None)
        token = create_token(role="admin", user_id=faculty.get("Faculty_ID"), email=faculty.get("Email"))
        return api_response(success=True, data={"token": token, "faculty": faculty}, message="Login successful")
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/auth/token", methods=["POST"])
def get_auth_token():
    """Fallback env-password admin token endpoint."""
    try:
        data = request.get_json() or {}
        password = data.get("password")
        if not password:
            return api_response(success=False, error={"message": "Password required"}, status=400)

        admin_password = os.getenv("ADMIN_PASSWORD")
        if not admin_password:
            return api_response(success=False, error={"message": "Server misconfigured: ADMIN_PASSWORD not set"}, status=500)
        if password != admin_password:
            return api_response(success=False, error={"message": "Invalid credentials"}, status=401)

        token = create_token(role="admin", user_id=0, email="admin")
        return api_response(success=True, data={"token": token}, message="Token issued")
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


# ================================================================
# STUDENT PROFILES, RESUMES & PERSONAL ELIGIBILITY
# ================================================================
@app.route("/students", methods=["GET"])
@admin_required
def get_students():
    try:
        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Email, Phone, Skills,
                   Resume_File_Path, Parsed_Skills, CGPA, Active_Backlogs
            FROM STUDENT
            ORDER BY Student_ID ASC
            """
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
            SELECT Student_ID, USN, Name, Dept, Semester, Email, Phone, Skills,
                   Resume_File_Path, Parsed_Skills, CGPA, Active_Backlogs, Updated_At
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
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        data = request.get_json() or {}
        if not data:
            return api_response(success=False, error={"message": "No update fields provided"}, status=400)

        allowed_fields = {}
        if "usn" in data:
            allowed_fields["USN"] = (data.get("usn") or "").strip().upper() or None
        if "name" in data and data.get("name"):
            allowed_fields["Name"] = str(data["name"]).strip()
        if "dept" in data and data.get("dept"):
            allowed_fields["Dept"] = str(data["dept"]).strip().upper()
        if "semester" in data:
            allowed_fields["Semester"] = int(data["semester"]) if data["semester"] not in (None, "") else None
        if "phone" in data:
            allowed_fields["Phone"] = (data.get("phone") or "").strip() or None
        if "skills" in data:
            allowed_fields["Skills"] = (data.get("skills") or "").strip() or None
        if "cgpa" in data and data["cgpa"] not in (None, ""):
            cgpa_val = float(data["cgpa"])
            if cgpa_val < 0 or cgpa_val > 10:
                return api_response(success=False, error={"message": "CGPA must be between 0 and 10"}, status=400)
            allowed_fields["CGPA"] = cgpa_val
        if "active_backlogs" in data and data["active_backlogs"] not in (None, ""):
            backlogs_val = int(data["active_backlogs"])
            if backlogs_val < 0:
                return api_response(success=False, error={"message": "Active backlogs cannot be negative"}, status=400)
            allowed_fields["Active_Backlogs"] = backlogs_val

        if not allowed_fields:
            return api_response(success=False, error={"message": "No valid fields to update"}, status=400)

        set_clause = ", ".join(f"{col} = %s" for col in allowed_fields.keys())
        values = list(allowed_fields.values()) + [student_id]
        cursor.execute(f"UPDATE STUDENT SET {set_clause} WHERE Student_ID = %s", tuple(values))
        db.commit()

        # Re-evaluate student's eligibility whenever academic details change
        elig_summary = recompute_student_eligibility(cursor, db, student_id)

        cursor.execute(
            """
            SELECT Student_ID, USN, Name, Dept, Semester, Email, Phone, Skills,
                   Resume_File_Path, Parsed_Skills, CGPA, Active_Backlogs, Updated_At
            FROM STUDENT WHERE Student_ID = %s
            """,
            (student_id,),
        )
        updated_student = cursor.fetchone()
        return api_response(
            success=True,
            message="Student profile updated and eligibility refreshed",
            data={"student": updated_student, "eligibility_summary": elig_summary},
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/students/<int:student_id>/resume", methods=["POST"])
@jwt_required()
def upload_student_resume(student_id):
    """Upload a PDF resume to MongoDB GridFS, parse skills, and save metadata."""
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        if "file" not in request.files:
            return api_response(success=False, error={"message": "No file uploaded (expected form field 'file')"}, status=400)

        file = request.files["file"]
        if not file.filename:
            return api_response(success=False, error={"message": "No selected file"}, status=400)

        filename = secure_filename(file.filename)
        if not _allowed_file(filename, {"pdf"}):
            return api_response(success=False, error={"message": "Only PDF resumes are supported"}, status=400)

        file_bytes = file.read()
        if not file_bytes:
            return api_response(success=False, error={"message": "Uploaded file is empty"}, status=400)

        # Parse PDF text and detect technical skills
        parsed = parse_and_log_resume(student_id, filename, file_bytes)

        # Persist PDF durably in MongoDB GridFS (fallback to local uploads/ if Mongo is down)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        stored_name = f"resume_{student_id}_{timestamp}_{filename}"
        if is_mongo_connected():
            file_id = save_file_to_mongo(io.BytesIO(file_bytes), stored_name, content_type="application/pdf")
            resume_path = f"mongodb://{file_id}"
        else:
            local_path = os.path.join(app.config["UPLOAD_FOLDER"], stored_name)
            with open(local_path, "wb") as f:
                f.write(file_bytes)
            resume_path = os.path.join("uploads", stored_name)

        cursor.execute(
            "UPDATE STUDENT SET Resume_File_Path = %s, Parsed_Skills = %s WHERE Student_ID = %s",
            (resume_path, parsed["skills_csv"], student_id),
        )
        db.commit()

        return api_response(
            success=True,
            message="Resume uploaded and parsed successfully",
            data={
                "student_id": student_id,
                "resume_file_path": resume_path,
                "extracted_skills": parsed["extracted_skills"],
                "text_length": parsed["text_length"],
                "text_preview": parsed["text_preview"],
            },
            status=201,
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/students/<int:student_id>/resume/download", methods=["GET"])
@jwt_required()
def download_student_resume(student_id):
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute("SELECT Resume_File_Path FROM STUDENT WHERE Student_ID = %s", (student_id,))
        row = cursor.fetchone()
        if not row or not row.get("Resume_File_Path"):
            return api_response(success=False, error={"message": "Resume not found for this student"}, status=404)

        file_path = row["Resume_File_Path"]
        if file_path.startswith("mongodb://"):
            file_id = file_path.replace("mongodb://", "")
            grid_out = get_file_from_mongo(file_id)
            return send_file(
                io.BytesIO(grid_out.read()),
                download_name=grid_out.filename,
                mimetype="application/pdf",
                as_attachment=True,
            )

        file_abspath = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), file_path))
        uploads_abs = os.path.abspath(app.config["UPLOAD_FOLDER"])
        if os.path.commonpath([uploads_abs, file_abspath]) != uploads_abs or not os.path.exists(file_abspath):
            return api_response(success=False, error={"message": "Resume file missing on server"}, status=404)

        return send_from_directory(
            os.path.dirname(file_abspath),
            os.path.basename(file_abspath),
            as_attachment=True,
        )
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/students/<int:student_id>/eligibility", methods=["GET"])
@jwt_required()
def get_student_eligibility(student_id):
    """Return every drive paired with this student's eligibility status and reasons."""
    if not _can_access_student(student_id):
        return api_response(success=False, error={"message": "Forbidden"}, status=403)
    try:
        cursor.execute(
            """
            SELECT
                i.Internship_ID, c.Company_Name, i.Role, i.Job_Type, i.Min_CGPA,
                i.Max_Backlogs, i.Allowed_Branches, i.Status AS Drive_Status,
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
            r["Reasons"] = _parse_reasons(r.get("Reasons"))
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
            """
            SELECT Company_ID, Company_Name, Industry, Location, Website, HR_Email, Created_At
            FROM COMPANY
            ORDER BY Company_ID ASC
            """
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
        industry = (data.get("industry") or "").strip() or None
        location = (data.get("location") or "").strip() or None
        website = (data.get("website") or "").strip() or None
        hr_email = (data.get("hr_email") or "").strip().lower() or None

        if not name:
            return api_response(success=False, error={"message": "company_name is required"}, status=400)

        cursor.execute(
            """
            INSERT INTO COMPANY (Company_Name, Industry, Location, Website, HR_Email)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (name, industry, location, website, hr_email),
        )
        db.commit()
        return api_response(
            success=True,
            message="Company registered successfully",
            data={"company_id": cursor.lastrowid},
            status=201,
        )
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
        return api_response(
            success=False,
            error={"message": "Cannot delete company because recruitment drives reference it"},
            status=400,
        )


# ================================================================
# RECRUITMENT DRIVES & INTERNSHIPS (table: INTERNSHIP)
# ================================================================
@app.route("/internships", methods=["GET"])
def get_internships():
    try:
        cursor.execute(
            """
            SELECT
                i.Internship_ID,
                i.Company_ID,
                c.Company_Name,
                c.Industry,
                c.Location,
                i.Role,
                i.Job_Type,
                i.Description,
                i.Required_Skills,
                i.Duration,
                i.Stipend,
                i.Min_CGPA,
                i.Max_Backlogs,
                i.Allowed_Branches,
                i.Drive_Date,
                i.Deadline,
                i.Status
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
    """Create a recruitment drive and auto-compute student eligibility."""
    try:
        data = request.get_json() or {}
        company_id = data.get("company_id")
        role = (data.get("role") or "").strip()
        if not company_id or not role:
            return api_response(success=False, error={"message": "company_id and role are required"}, status=400)

        job_type = data.get("job_type") or "Internship"
        if job_type not in ("Internship", "Full-Time", "Both"):
            job_type = "Internship"

        min_cgpa = float(data.get("min_cgpa") or 0.0)
        max_backlogs = int(data.get("max_backlogs") if data.get("max_backlogs") not in (None, "") else 0)
        allowed_branches = (data.get("allowed_branches") or "ALL").strip().upper()
        status_val = data.get("status") if data.get("status") in ("Open", "Closed") else "Open"

        cursor.execute(
            """
            INSERT INTO INTERNSHIP
            (Company_ID, Role, Job_Type, Description, Required_Skills, Duration, Stipend,
             Min_CGPA, Max_Backlogs, Allowed_Branches, Drive_Date, Deadline, Status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                company_id,
                role,
                job_type,
                data.get("description"),
                data.get("required_skills"),
                data.get("duration"),
                data.get("stipend") if data.get("stipend") not in ("", None) else None,
                min_cgpa,
                max_backlogs,
                allowed_branches,
                data.get("drive_date") or None,
                data.get("deadline") or None,
                status_val,
            ),
        )
        db.commit()
        internship_id = cursor.lastrowid

        # Automatically evaluate eligibility for every student against this new drive
        elig_summary = recompute_drive_eligibility(cursor, db, internship_id)

        return api_response(
            success=True,
            message="Drive created and eligibility evaluated automatically",
            data={"internship_id": internship_id, "eligibility_summary": elig_summary},
            status=201,
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/internships/<int:internship_id>", methods=["PUT"])
@admin_required
def update_internship(internship_id):
    """Update drive criteria/details and re-run automated eligibility engine."""
    try:
        data = request.get_json() or {}
        field_map = {
            "role": "Role",
            "job_type": "Job_Type",
            "description": "Description",
            "required_skills": "Required_Skills",
            "duration": "Duration",
            "stipend": "Stipend",
            "min_cgpa": "Min_CGPA",
            "max_backlogs": "Max_Backlogs",
            "allowed_branches": "Allowed_Branches",
            "drive_date": "Drive_Date",
            "deadline": "Deadline",
            "status": "Status",
        }
        updates = {}
        for key, col in field_map.items():
            if key in data:
                val = data[key]
                if key == "allowed_branches" and val:
                    val = str(val).strip().upper()
                elif key == "min_cgpa":
                    val = float(val or 0.0)
                elif key == "max_backlogs":
                    val = int(val or 0)
                elif key in ("drive_date", "deadline", "stipend") and val == "":
                    val = None
                updates[col] = val

        if not updates:
            return api_response(success=False, error={"message": "No valid fields to update"}, status=400)

        set_clause = ", ".join(f"{col} = %s" for col in updates.keys())
        cursor.execute(
            f"UPDATE INTERNSHIP SET {set_clause} WHERE Internship_ID = %s",
            tuple(list(updates.values()) + [internship_id]),
        )
        db.commit()
        if cursor.rowcount == 0:
            cursor.execute("SELECT Internship_ID FROM INTERNSHIP WHERE Internship_ID = %s", (internship_id,))
            if not cursor.fetchone():
                return api_response(success=False, error={"message": "Drive not found"}, status=404)

        elig_summary = recompute_drive_eligibility(cursor, db, internship_id)
        return api_response(
            success=True,
            message="Drive updated and eligibility recomputed",
            data={"internship_id": internship_id, "eligibility_summary": elig_summary},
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
        return api_response(
            success=False,
            error={"message": "Cannot delete drive because applications exist for it"},
            status=400,
        )


@app.route("/drives/<int:internship_id>/eligibility", methods=["GET"])
@admin_required
def get_drive_eligibility(internship_id):
    """Fetch Eligible/Ineligible student list + reasons for a drive."""
    try:
        if request.args.get("recompute", "").lower() in ("1", "true", "yes"):
            recompute_drive_eligibility(cursor, db, internship_id)

        cursor.execute(
            """
            SELECT
                s.Student_ID, s.USN, s.Name, s.Dept, s.Email, s.CGPA, s.Active_Backlogs,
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
            r["Reasons"] = _parse_reasons(r.get("Reasons"))
            if r["Is_Eligible"]:
                eligible_count += 1
            else:
                ineligible_count += 1

        return api_response(
            success=True,
            data={
                "internship_id": internship_id,
                "eligible_count": eligible_count,
                "ineligible_count": ineligible_count,
                "students": rows,
            },
        )
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/drives/<int:internship_id>/skill-gap/<int:student_id>", methods=["GET"])
@jwt_required()
def get_drive_skill_gap(internship_id, student_id):
    """Compute resume/profile skill match % and missing skills for a drive."""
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

        combined_skills = _combined_student_skills(student)
        gap = compute_skill_gap(combined_skills, drive.get("Required_Skills"))

        return api_response(
            success=True,
            data={
                "internship_id": internship_id,
                "role": drive.get("Role"),
                "student_id": student_id,
                "usn": student.get("USN"),
                **gap,
            },
        )
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


# ================================================================
# APPLICATIONS (with duplicate check + eligibility gate + skill gap)
# ================================================================
@app.route("/applications", methods=["GET"])
@admin_required
def get_applications():
    try:
        cursor.execute(
            """
            SELECT
                a.App_ID,
                a.Student_ID,
                s.USN,
                s.Name AS Student_Name,
                s.Dept AS Branch,
                s.CGPA,
                i.Internship_ID,
                c.Company_Name,
                i.Role,
                a.Status,
                a.Resume_Match_Score,
                a.Missing_Skills,
                a.Apply_Date
            FROM APPLICATION a
            JOIN STUDENT s ON a.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            ORDER BY a.Apply_Date DESC, a.App_ID DESC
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
                a.App_ID,
                i.Internship_ID,
                c.Company_Name,
                i.Role,
                i.Job_Type,
                a.Status,
                a.Resume_Match_Score,
                a.Missing_Skills,
                a.Apply_Date
            FROM APPLICATION a
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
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
            SELECT
                a.App_ID, s.USN, s.Name AS Student_Name, i.Role,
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
    """Submit an application guarded by:
      1. services/duplicate_check.py (strict USN/email + drive ID check, Mongo audit)
      2. services/eligibility.py (blocks ineligible applicants with explicit reasons)
      3. services/resume_parser.py (stores skill-gap match score & missing skills)
    """
    try:
        data = request.get_json() or {}
        student_id = data.get("student_id")
        internship_id = data.get("internship_id")
        if not student_id or not internship_id:
            return api_response(success=False, error={"message": "student_id and internship_id are required"}, status=400)

        if not _can_access_student(student_id):
            return api_response(success=False, error={"message": "Cannot apply on behalf of another student"}, status=403)

        # 1. Duplicate Application Detection
        dup_result = check_duplicate_application(
            cursor,
            student_id=student_id,
            internship_id=internship_id,
            email=data.get("email"),
            usn=data.get("usn"),
        )
        if dup_result["is_duplicate"]:
            return api_response(
                success=False,
                error={"message": dup_result["reason"], "code": "DUPLICATE_APPLICATION"},
                data={"existing_app_id": dup_result["existing_app_id"]},
                status=409,
            )

        # 2. Automated Eligibility Engine Gate
        elig = check_student_drive_eligibility(cursor, student_id, internship_id)
        if not elig["exists"]:
            return api_response(success=False, error={"message": "Student or drive not found"}, status=404)
        if not elig["is_eligible"]:
            log_activity(
                student_id=student_id,
                activity_type="ineligible_application_blocked",
                description=f"Blocked ineligible application to drive #{internship_id}",
                module="automation.eligibility",
                api="/apply",
                method="POST",
                extra_data={"internship_id": internship_id, "reasons": elig["reasons"]},
            )
            return api_response(
                success=False,
                error={
                    "message": "Application blocked: student is not eligible for this drive",
                    "code": "INELIGIBLE",
                    "reasons": elig["reasons"],
                },
                status=403,
            )

        # 3. Skill-Gap Analysis snapshot
        combined_skills = _combined_student_skills(elig["student"])
        gap = compute_skill_gap(combined_skills, elig["drive"].get("Required_Skills"))
        missing_csv = ", ".join(gap["missing_skills"]) if gap["missing_skills"] else None

        cursor.execute(
            """
            INSERT INTO APPLICATION
            (Student_ID, Internship_ID, Status, Apply_Date, Resume_Match_Score, Missing_Skills)
            VALUES (%s, %s, 'Applied', CURDATE(), %s, %s)
            """,
            (student_id, internship_id, gap["match_score"], missing_csv),
        )
        db.commit()
        app_id = cursor.lastrowid

        log_activity(
            student_id=student_id,
            activity_type="apply_drive",
            description=f"Student applied to {elig['drive'].get('Role')} (Match: {gap['match_score']}%)",
            module="applications",
            api="/apply",
            method="POST",
            extra_data={
                "app_id": app_id,
                "internship_id": internship_id,
                "match_score": gap["match_score"],
                "missing_skills": gap["missing_skills"],
                "other_company_applications": dup_result["other_company_applications"],
            },
        )

        return api_response(
            success=True,
            message="Application submitted successfully",
            data={
                "app_id": app_id,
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

        if not app_id or not status_val:
            return api_response(success=False, error={"message": "app_id and status are required"}, status=400)
        if status_val not in VALID_APP_STATUSES:
            return api_response(
                success=False,
                error={"message": f"Invalid status. Allowed: {', '.join(VALID_APP_STATUSES)}"},
                status=400,
            )

        cursor.execute(
            "UPDATE APPLICATION SET Status = %s, Notes = COALESCE(%s, Notes) WHERE App_ID = %s",
            (status_val, notes, app_id),
        )
        db.commit()
        if cursor.rowcount == 0:
            return api_response(success=False, error={"message": "Application not found"}, status=404)

        log_activity(
            student_id="admin",
            activity_type="application_status_updated",
            description=f"Application #{app_id} moved to '{status_val}'",
            module="applications",
            api="/update-status",
            method="PUT",
            extra_data={"app_id": app_id, "new_status": status_val, "notes": notes},
            role="admin",
        )
        return api_response(success=True, message="Application status updated successfully")
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


# ================================================================
# INTERVIEW SLOT SCHEDULING (services/slot_allocator.py)
# ================================================================
@app.route("/interviews/allocate", methods=["POST"])
@admin_required
def allocate_interviews():
    """Deterministically assign non-overlapping interview slots for a drive."""
    try:
        data = request.get_json() or {}
        internship_id = data.get("internship_id")
        if not internship_id:
            return api_response(success=False, error={"message": "internship_id is required"}, status=400)

        result = allocate_interview_slots(
            cursor=cursor,
            db=db,
            internship_id=int(internship_id),
            round_type=data.get("round_type", "Technical"),
            start_time_str=data.get("start_time"),
            slot_duration_minutes=int(data.get("slot_duration_minutes", 30)),
            panels=data.get("panels"),
            location_or_link=data.get("location_or_link", "Placement Cell / Online Meet"),
            include_statuses=data.get("include_statuses") or ["Interview"],
        )
        return api_response(
            success=True,
            message=f"Allocated {result['allocated_count']} interview slot(s)",
            data=result,
            status=201,
        )
    except ValueError as ve:
        db.rollback()
        return api_response(success=False, error={"message": str(ve)}, status=400)
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/interviews", methods=["GET"])
@jwt_required()
def list_interviews():
    """List scheduled interview slots (students see only their own slots)."""
    try:
        payload = getattr(request, "jwt_payload", {}) or {}
        conditions = []
        params = []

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
                c.Company_Name, i.Role,
                sl.Round_Type, sl.Panel_Name, sl.Start_Time, sl.End_Time,
                sl.Location_Or_Link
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
# REPORTS (INTERNSHIP / PLACEMENT COMPLETION DOCUMENTS)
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
    try:
        cursor.execute(
            "SELECT Report_ID, Student_ID, Faculty_ID, File_Path, Submission_Date FROM REPORT WHERE Report_ID = %s",
            (report_id,),
        )
        report = cursor.fetchone()
        if not report:
            return api_response(success=False, error={"message": "Report not found"}, status=404)
        return api_response(success=True, data=report)
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/reports/<int:report_id>/download", methods=["GET"])
def download_report(report_id):
    try:
        cursor.execute("SELECT File_Path FROM REPORT WHERE Report_ID = %s", (report_id,))
        row = cursor.fetchone()
        if not row:
            return api_response(success=False, error={"message": "Report not found"}, status=404)

        file_path = row["File_Path"]
        if file_path.startswith("mongodb://"):
            file_id = file_path.replace("mongodb://", "")
            grid_out = get_file_from_mongo(file_id)
            return send_file(io.BytesIO(grid_out.read()), download_name=grid_out.filename, as_attachment=True)

        file_abspath = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), file_path))
        uploads_abs = os.path.abspath(app.config["UPLOAD_FOLDER"])
        if os.path.commonpath([uploads_abs, file_abspath]) != uploads_abs or not os.path.exists(file_abspath):
            return api_response(success=False, error={"message": "File not found on server"}, status=404)

        filename = os.path.basename(file_abspath)
        log_activity(
            student_id="system",
            activity_type="download_report",
            description="Report downloaded from platform",
            module="reports",
            api=f"/reports/{report_id}/download",
            method="GET",
            extra_data={"report_id": report_id, "file_name": filename},
        )
        return send_from_directory(os.path.dirname(file_abspath), filename, as_attachment=True)
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


@app.route("/upload-report", methods=["POST"])
@jwt_required()
def upload_report():
    try:
        if "file" not in request.files:
            return api_response(success=False, error={"message": "No file part in the request"}, status=400)
        file = request.files["file"]
        if file.filename == "":
            return api_response(success=False, error={"message": "No selected file"}, status=400)

        student_id = request.form.get("student_id")
        faculty_id = request.form.get("faculty_id") or None
        if not student_id:
            return api_response(success=False, error={"message": "student_id is required"}, status=400)

        filename = secure_filename(file.filename)
        if not _allowed_file(filename):
            return api_response(
                success=False,
                error={"message": f"Invalid file type. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}"},
                status=400,
            )

        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        stored_filename = f"{timestamp}_{filename}"

        if is_mongo_connected():
            file_id = save_file_to_mongo(file, stored_filename)
            rel_path = f"mongodb://{file_id}"
        else:
            local_path = os.path.join(app.config["UPLOAD_FOLDER"], stored_filename)
            file.save(local_path)
            rel_path = os.path.join("uploads", stored_filename)

        cursor.execute(
            "INSERT INTO REPORT (Student_ID, Faculty_ID, File_Path, Submission_Date) VALUES (%s, %s, %s, CURDATE())",
            (student_id, faculty_id, rel_path),
        )
        db.commit()
        report_id = cursor.lastrowid

        log_activity(
            student_id=student_id,
            activity_type="upload_report",
            description="Student uploaded placement/internship report",
            module="reports",
            api="/upload-report",
            method="POST",
            extra_data={"report_id": report_id, "file_name": stored_filename},
        )
        return api_response(
            success=True,
            message="Report uploaded successfully",
            data={"report_id": report_id, "file_path": rel_path},
            status=201,
        )
    except Exception as e:
        db.rollback()
        return api_response(success=False, error={"message": str(e)}, status=500)


# ================================================================
# ANALYTICS & DOWNLOADABLE REPORTS (CSV / PDF)
# ================================================================
@app.route("/analytics/summary", methods=["GET"])
@admin_required
def analytics_summary():
    try:
        def _count(sql):
            cursor.execute(sql)
            row = cursor.fetchone()
            return int(row["cnt"]) if row and row.get("cnt") is not None else 0

        total_students = _count("SELECT COUNT(*) AS cnt FROM STUDENT")
        total_selected_students = _count(
            "SELECT COUNT(DISTINCT Student_ID) AS cnt FROM APPLICATION WHERE Status = 'Selected'"
        )
        placement_rate = round((total_selected_students / total_students) * 100, 1) if total_students else 0.0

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
                "placed_students": total_selected_students,
                "placement_rate": placement_rate,
                "blocked_duplicates": get_activity_count("duplicate_application_blocked"),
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
    """Return student count, selected count, and placement % grouped by branch."""
    try:
        cursor.execute(
            """
            SELECT
                s.Dept AS branch,
                COUNT(DISTINCT s.Student_ID) AS total_students,
                COUNT(DISTINCT CASE WHEN a.Status = 'Selected' THEN s.Student_ID END) AS placed_students
            FROM STUDENT s
            LEFT JOIN APPLICATION a ON s.Student_ID = a.Student_ID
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
    """Return drives, applicants, and selected count per company."""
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


@app.route("/analytics/recent-activities", methods=["GET"])
@admin_required
def analytics_recent_activities():
    try:
        limit = int(request.args.get("limit", 15))
        activity_type = request.args.get("type") or None
        return api_response(
            success=True,
            data={"activities": get_recent_activities(limit=limit, activity_type=activity_type)},
        )
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


def _fetch_export_rows(report_type):
    """Fetch tabular headers & rows for CSV/PDF analytics exports."""
    if report_type == "placements":
        cursor.execute(
            """
            SELECT USN, Student_Name, Branch, CGPA, Company_Name, Internship_Role, Job_Type, Apply_Date
            FROM student_application_view
            WHERE Application_Status = 'Selected'
            ORDER BY Company_Name, Student_Name
            """
        )
        headers = ["USN", "Student Name", "Branch", "CGPA", "Company", "Role", "Type", "Apply Date"]
        keys = ["USN", "Student_Name", "Branch", "CGPA", "Company_Name", "Internship_Role", "Job_Type", "Apply_Date"]
    elif report_type == "eligibility":
        cursor.execute(
            """
            SELECT s.USN, s.Name AS Student_Name, s.Dept AS Branch, s.CGPA,
                   s.Active_Backlogs, c.Company_Name, i.Role,
                   CASE WHEN e.Is_Eligible = 1 THEN 'Eligible' ELSE 'Ineligible' END AS Eligibility,
                   e.Reasons
            FROM DRIVE_ELIGIBILITY e
            JOIN STUDENT s ON e.Student_ID = s.Student_ID
            JOIN INTERNSHIP i ON e.Internship_ID = i.Internship_ID
            JOIN COMPANY c ON i.Company_ID = c.Company_ID
            ORDER BY c.Company_Name, i.Role, e.Is_Eligible DESC, s.USN
            """
        )
        headers = ["USN", "Student", "Branch", "CGPA", "Backlogs", "Company", "Role", "Status", "Reasons"]
        keys = ["USN", "Student_Name", "Branch", "CGPA", "Active_Backlogs", "Company_Name", "Role", "Eligibility", "Reasons"]
    else:
        cursor.execute(
            """
            SELECT USN, Student_Name, Branch, CGPA, Company_Name, Internship_Role,
                   Application_Status, Resume_Match_Score, Apply_Date
            FROM student_application_view
            ORDER BY Apply_Date DESC, App_ID DESC
            """
        )
        headers = ["USN", "Student", "Branch", "CGPA", "Company", "Role", "Status", "Match %", "Apply Date"]
        keys = [
            "USN", "Student_Name", "Branch", "CGPA", "Company_Name",
            "Internship_Role", "Application_Status", "Resume_Match_Score", "Apply_Date",
        ]

    raw_rows = cursor.fetchall()
    rows = []
    for r in raw_rows:
        row_vals = []
        for k in keys:
            val = r.get(k)
            if k == "Reasons":
                val = "; ".join(_parse_reasons(val))
            elif isinstance(val, (datetime, date)):
                val = val.isoformat()
            elif val is None:
                val = ""
            row_vals.append(str(val))
        rows.append(row_vals)
    return headers, rows


@app.route("/analytics/export", methods=["GET"])
@admin_required
def export_analytics_report():
    """Download placement analytics as CSV or formatted PDF."""
    fmt = (request.args.get("format") or "csv").lower()
    report_type = (request.args.get("type") or "applications").lower()
    if fmt not in ("csv", "pdf"):
        return api_response(success=False, error={"message": "format must be 'csv' or 'pdf'"}, status=400)
    if report_type not in ("applications", "placements", "eligibility"):
        return api_response(
            success=False,
            error={"message": "type must be 'applications', 'placements', or 'eligibility'"},
            status=400,
        )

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

        # PDF export via ReportLab
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

        pdf_buf = io.BytesIO()
        doc = SimpleDocTemplate(pdf_buf, pagesize=landscape(A4), leftMargin=24, rightMargin=24, topMargin=28, bottomMargin=28)
        styles = getSampleStyleSheet()
        elements = [
            Paragraph("RNSIT Student Placement &amp; Career Intelligence Platform", styles["Title"]),
            Paragraph(
                f"Report: {report_type.title()} &nbsp;|&nbsp; Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')} &nbsp;|&nbsp; Rows: {len(rows)}",
                styles["Normal"],
            ),
            Spacer(1, 12),
        ]

        table_data = [headers] + (rows if rows else [["No records found"] + [""] * (len(headers) - 1)])
        # Trim very long reason strings so columns stay readable
        formatted_data = [
            [cell[:65] + "..." if len(cell) > 68 else cell for cell in row]
            for row in table_data
        ]
        tbl = Table(formatted_data, repeatRows=1)
        tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ]))
        elements.append(tbl)
        doc.build(elements)
        pdf_buf.seek(0)

        return send_file(
            pdf_buf,
            mimetype="application/pdf",
            as_attachment=True,
            download_name=f"{filename_base}.pdf",
        )
    except Exception as e:
        return api_response(success=False, error={"message": str(e)}, status=500)


if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "False").lower() in ("1", "true", "yes")
    app.run(debug=debug, threaded=False)
