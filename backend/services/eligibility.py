"""Automated Eligibility Engine (services/eligibility.py).

Evaluates whether a student satisfies a recruitment drive's rules:
  1. Minimum CGPA (`CGPA >= Min_CGPA`)
  2. Maximum active backlogs (`Active_Backlogs <= Max_Backlogs`)
  3. Allowed branches (`Dept` in `Allowed_Branches`, or `ALL` / empty)

Every evaluation produces an explicit boolean status and a list of
human-readable reasons when ineligible. Results are persisted in
`DRIVE_ELIGIBILITY` and summarized in MongoDB Atlas audit logs.
"""

import json
from mongo_config import log_automation_event


def parse_allowed_branches(allowed_branches_str):
    """Parse comma-separated branch names into an uppercase set.

    Returns an empty set when all branches are allowed (`None`, `""`, or `"ALL"`).
    """
    if not allowed_branches_str:
        return set()
    cleaned = [b.strip().upper() for b in str(allowed_branches_str).split(",") if b.strip()]
    if not cleaned or "ALL" in cleaned:
        return set()
    return set(cleaned)


def evaluate_student_for_drive(student, drive):
    """Pure rule-evaluation function comparing one student against one drive.

    Returns:
        tuple[bool, list[str]]: (is_eligible, reasons)
            `reasons` is empty when eligible; otherwise lists every failed rule.
    """
    reasons = []

    # Rule 1: Minimum CGPA check
    min_cgpa = float(drive.get("Min_CGPA") or 0.0)
    raw_cgpa = student.get("CGPA")
    if min_cgpa > 0:
        if raw_cgpa is None:
            reasons.append(f"CGPA not provided (minimum required: {min_cgpa:.2f})")
        else:
            student_cgpa = float(raw_cgpa)
            if student_cgpa < min_cgpa:
                reasons.append(f"CGPA {student_cgpa:.2f} is below required minimum {min_cgpa:.2f}")

    # Rule 2: Active backlogs check
    max_backlogs = int(drive.get("Max_Backlogs") if drive.get("Max_Backlogs") is not None else 0)
    student_backlogs = int(student.get("Active_Backlogs") or 0)
    if student_backlogs > max_backlogs:
        reasons.append(
            f"Active backlogs ({student_backlogs}) exceed allowed maximum ({max_backlogs})"
        )

    # Rule 3: Allowed branch check
    allowed_set = parse_allowed_branches(drive.get("Allowed_Branches"))
    student_branch = (student.get("Dept") or "").strip().upper()
    if allowed_set and student_branch not in allowed_set:
        allowed_display = ", ".join(sorted(allowed_set))
        reasons.append(
            f"Branch '{student_branch or 'Unknown'}' is not in allowed branches ({allowed_display})"
        )

    return (len(reasons) == 0, reasons)


def _upsert_eligibility_row(cursor, internship_id, student_id, is_eligible, reasons):
    """Insert or update a single student × drive result in DRIVE_ELIGIBILITY."""
    query = """
        INSERT INTO DRIVE_ELIGIBILITY (Internship_ID, Student_ID, Is_Eligible, Reasons)
        VALUES (%s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            Is_Eligible = VALUES(Is_Eligible),
            Reasons = VALUES(Reasons),
            Evaluated_At = CURRENT_TIMESTAMP
    """
    reasons_json = json.dumps(reasons) if reasons else None
    cursor.execute(query, (internship_id, student_id, int(is_eligible), reasons_json))


def recompute_drive_eligibility(cursor, db, internship_id):
    """Re-evaluate ALL students for a single drive after creation or update.

    Returns a summary dict with eligible/ineligible counts.
    """
    cursor.execute(
        """
        SELECT Internship_ID, Role, Min_CGPA, Max_Backlogs, Allowed_Branches
        FROM INTERNSHIP
        WHERE Internship_ID = %s
        """,
        (internship_id,),
    )
    drive = cursor.fetchone()
    if not drive:
        return None

    cursor.execute(
        "SELECT Student_ID, USN, Name, Dept, CGPA, Active_Backlogs FROM STUDENT"
    )
    students = cursor.fetchall()

    eligible_count = 0
    ineligible_count = 0

    for student in students:
        is_eligible, reasons = evaluate_student_for_drive(student, drive)
        _upsert_eligibility_row(cursor, internship_id, student["Student_ID"], is_eligible, reasons)
        if is_eligible:
            eligible_count += 1
        else:
            ineligible_count += 1

    db.commit()

    summary = {
        "internship_id": internship_id,
        "role": drive.get("Role"),
        "total_evaluated": len(students),
        "eligible_count": eligible_count,
        "ineligible_count": ineligible_count,
    }

    log_automation_event(
        event_type="eligibility_recomputed",
        service_name="eligibility",
        description=f"Evaluated {len(students)} students for drive #{internship_id} ({drive.get('Role')})",
        metadata=summary,
    )
    return summary


def recompute_student_eligibility(cursor, db, student_id):
    """Re-evaluate ONE student against all drives (e.g. after profile update)."""
    cursor.execute(
        "SELECT Student_ID, USN, Name, Dept, CGPA, Active_Backlogs FROM STUDENT WHERE Student_ID = %s",
        (student_id,),
    )
    student = cursor.fetchone()
    if not student:
        return None

    cursor.execute(
        "SELECT Internship_ID, Role, Min_CGPA, Max_Backlogs, Allowed_Branches FROM INTERNSHIP"
    )
    drives = cursor.fetchall()

    eligible_count = 0
    ineligible_count = 0

    for drive in drives:
        is_eligible, reasons = evaluate_student_for_drive(student, drive)
        _upsert_eligibility_row(cursor, drive["Internship_ID"], student_id, is_eligible, reasons)
        if is_eligible:
            eligible_count += 1
        else:
            ineligible_count += 1

    db.commit()

    summary = {
        "student_id": student_id,
        "usn": student.get("USN"),
        "total_drives": len(drives),
        "eligible_count": eligible_count,
        "ineligible_count": ineligible_count,
    }

    log_automation_event(
        event_type="student_eligibility_updated",
        service_name="eligibility",
        description=f"Re-evaluated student #{student_id} across {len(drives)} drives",
        metadata=summary,
        actor_id=student_id,
        actor_role="student",
    )
    return summary


def check_student_drive_eligibility(cursor, student_id, internship_id):
    """Live eligibility check used by POST /apply to block ineligible applicants.

    Returns:
        dict with keys: exists, is_eligible, reasons, drive, student
    """
    cursor.execute(
        "SELECT Student_ID, USN, Name, Dept, Email, CGPA, Active_Backlogs, Skills, Parsed_Skills FROM STUDENT WHERE Student_ID = %s",
        (student_id,),
    )
    student = cursor.fetchone()

    cursor.execute(
        """
        SELECT Internship_ID, Company_ID, Role, Required_Skills, Min_CGPA,
               Max_Backlogs, Allowed_Branches, Status
        FROM INTERNSHIP
        WHERE Internship_ID = %s
        """,
        (internship_id,),
    )
    drive = cursor.fetchone()

    if not student or not drive:
        return {"exists": False, "is_eligible": False, "reasons": ["Student or drive not found"], "drive": drive, "student": student}

    is_eligible, reasons = evaluate_student_for_drive(student, drive)
    if drive.get("Status") == "Closed":
        is_eligible = False
        reasons.append("This recruitment drive is closed")

    return {
        "exists": True,
        "is_eligible": is_eligible,
        "reasons": reasons,
        "drive": drive,
        "student": student,
    }
