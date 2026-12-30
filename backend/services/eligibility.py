"""Automated Eligibility & Offer Tier Policy Engine (services/eligibility.py).

Single source of truth for:
  - ALLOWED_BRANCHES: ('CSE', 'CY', 'AIML', 'DS', 'ECE', 'EEE', 'MECH', 'CIVIL')
  - Standardized Offer Tiers:
      * TIER_1: Premier Offer   (> 12 LPA)
      * TIER_2: Standard Offer  (6 - 12 LPA)
      * TIER_3: Entry Offer     (< 6 LPA)
      * Internship               (does not block Full-Time drives)
      * None                     (Unplaced)

Evaluates 4 deterministic gates for every student × drive pair:
  1. Verified CGPA (`CGPA >= Min_CGPA`)
  2. Verified Active Backlogs (`Active_Backlogs <= Max_Backlogs`)
  3. Allowed Branches (`Dept` in `Allowed_Branches`, or `ALL` / empty)
  4. Offer Tier & One-Offer Upgrade Policy:
       - Tier rank order: None (0) < TIER_3 (1) < TIER_2 (2) < TIER_1 (3).
       - A student holding an approved offer at Tier T is blocked from Full-Time drives
         with Tier <= T and remains eligible only for strictly higher tiers.
"""

import json
import db_config
from mongo_config import log_automation_event

ALLOWED_BRANCHES = ("CSE", "CY", "AIML", "DS", "ECE", "EEE", "MECH", "CIVIL")

FULL_TIME_TIERS = ("TIER_3", "TIER_2", "TIER_1")

TIER_LABELS = {
    "TIER_1": "Tier 1 (Premier Offer)",
    "TIER_2": "Tier 2 (Standard Offer)",
    "TIER_3": "Tier 3 (Entry Offer)",
    "Internship": "Internship",
    "None": "Unplaced",
}

TIER_RANK = {
    "None": 0,
    "Internship": 0,
    "TIER_3": 1,
    "TIER_2": 2,
    "TIER_1": 3,
}


def format_tier_label(tier):
    """Return human-readable label for a standardized tier code."""
    return TIER_LABELS.get(tier or "None", str(tier or "Unplaced"))


def validate_allowed_branches(allowed_branches_str):
    """Validate and normalize a comma-separated branch string or 'ALL'."""
    if not allowed_branches_str or not str(allowed_branches_str).strip():
        return ("ALL", [])
    tokens = [b.strip().upper() for b in str(allowed_branches_str).split(",") if b.strip()]
    if not tokens or "ALL" in tokens:
        return ("ALL", [])
    unique_tokens = list(dict.fromkeys(tokens))
    invalid = [t for t in unique_tokens if t not in ALLOWED_BRANCHES]
    return (",".join(unique_tokens), invalid)


def classify_placement_tier(job_type, package_lpa=None):
    """Deterministically classify a drive or offer into a standardized tier code."""
    if not job_type or str(job_type).strip() == "Internship":
        return "Internship"

    if package_lpa is None or package_lpa == "":
        return "TIER_3"

    lpa = float(package_lpa)
    if lpa < 6.0:
        return "TIER_3"
    if lpa <= 12.0:
        return "TIER_2"
    return "TIER_1"


def parse_allowed_branches(allowed_branches_str):
    """Parse comma-separated branch names into an uppercase set (empty = ALL)."""
    if not allowed_branches_str:
        return set()
    cleaned = [b.strip().upper() for b in str(allowed_branches_str).split(",") if b.strip()]
    if not cleaned or "ALL" in cleaned:
        return set()
    return set(cleaned)


def evaluate_student_for_drive(student, drive):
    """Pure 4-gate rule evaluation comparing one student against one drive."""
    reasons = []
    blocked_by_tier = False

    # Gate 1: Minimum verified CGPA check
    min_cgpa = float(drive.get("Min_CGPA") or 0.0)
    raw_cgpa = student.get("CGPA")
    if min_cgpa > 0:
        if raw_cgpa is None:
            reasons.append(f"CGPA not provided (minimum required: {min_cgpa:.2f})")
        else:
            student_cgpa = float(raw_cgpa)
            if student_cgpa < min_cgpa:
                reasons.append(f"CGPA {student_cgpa:.2f} is below required minimum {min_cgpa:.2f}")

    # Gate 2: Verified active backlogs check
    max_backlogs = int(drive.get("Max_Backlogs") if drive.get("Max_Backlogs") is not None else 0)
    student_backlogs = int(student.get("Active_Backlogs") or 0)
    if student_backlogs > max_backlogs:
        reasons.append(
            f"Active backlogs ({student_backlogs}) exceed allowed maximum ({max_backlogs})"
        )

    # Gate 3: Allowed branch check
    allowed_set = parse_allowed_branches(drive.get("Allowed_Branches"))
    student_branch = (student.get("Dept") or "").strip().upper()
    if allowed_set and student_branch not in allowed_set:
        allowed_display = ", ".join(sorted(allowed_set))
        reasons.append(
            f"Branch '{student_branch or 'Unknown'}' is not in allowed branches ({allowed_display})"
        )

    # Gate 4: Offer Tier & One-Offer Upgrade Policy (Full-Time drives only)
    drive_tier = drive.get("Placement_Tier")
    if not drive_tier:
        drive_tier = classify_placement_tier(drive.get("Job_Type"), drive.get("Package_LPA"))

    highest_offer_tier = (student.get("Highest_Offer_Tier") or "None").strip()
    is_full_time_drive = drive_tier in FULL_TIME_TIERS

    if is_full_time_drive and highest_offer_tier in FULL_TIME_TIERS:
        if TIER_RANK.get(highest_offer_tier, 0) >= TIER_RANK.get(drive_tier, 0):
            blocked_by_tier = True
            reasons.append(
                f"Already placed in {format_tier_label(highest_offer_tier)}: eligible only for higher-tier Full-Time drives (Internships remain open)"
            )

    return (len(reasons) == 0, reasons, blocked_by_tier)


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


def recompute_drive_eligibility(cursor, db, internship_id, actor_role="admin", actor_id=0):
    """Re-evaluate ALL students for a single drive after creation or update."""
    cursor.execute(
        """
        SELECT Internship_ID, Role, Job_Type, Package_LPA, Placement_Tier,
               Min_CGPA, Max_Backlogs, Allowed_Branches
        FROM INTERNSHIP
        WHERE Internship_ID = %s
        """,
        (internship_id,),
    )
    drive = cursor.fetchone()
    if not drive:
        return None

    cursor.execute(
        """
        SELECT Student_ID, USN, Name, Dept, CGPA, Active_Backlogs, Highest_Offer_Tier
        FROM STUDENT
        """
    )
    students = cursor.fetchall()

    eligible_count = 0
    ineligible_count = 0

    for student in students:
        is_eligible, reasons, _ = evaluate_student_for_drive(student, drive)
        _upsert_eligibility_row(cursor, internship_id, student["Student_ID"], is_eligible, reasons)
        if is_eligible:
            eligible_count += 1
        else:
            ineligible_count += 1

    db.commit()

    summary = {
        "internship_id": internship_id,
        "role": drive.get("Role"),
        "placement_tier": drive.get("Placement_Tier"),
        "total_evaluated": len(students),
        "eligible_count": eligible_count,
        "ineligible_count": ineligible_count,
    }

    log_automation_event(
        activity_type="ELIGIBILITY_RECOMPUTED",
        actor_role=actor_role,
        actor_id=actor_id,
        entity_type="drive",
        entity_id=internship_id,
        summary=f"Eligibility evaluated for drive #{internship_id} ({drive.get('Role')}): {eligible_count} eligible, {ineligible_count} ineligible",
        metadata=summary,
    )
    return summary


def sync_student_eligibility_all_drives(
    student_id, cursor=None, db=None, actor_role="system", actor_id=0, commit=True
):
    """Re-evaluate ONE student against every drive in the database.

    Pass `commit=False` when calling inside a larger ACID transaction.
    """
    if db is None:
        db = db_config.get_db()
    if cursor is None:
        cursor = db_config.get_cursor()

    cursor.execute(
        """
        SELECT Student_ID, USN, Name, Dept, CGPA, Active_Backlogs, Highest_Offer_Tier
        FROM STUDENT
        WHERE Student_ID = %s
        """,
        (student_id,),
    )
    student = cursor.fetchone()
    if not student:
        return None

    cursor.execute(
        """
        SELECT Internship_ID, Role, Job_Type, Package_LPA, Placement_Tier,
               Min_CGPA, Max_Backlogs, Allowed_Branches
        FROM INTERNSHIP
        """
    )
    drives = cursor.fetchall()

    eligible_count = 0
    ineligible_count = 0

    for drive in drives:
        is_eligible, reasons, _ = evaluate_student_for_drive(student, drive)
        _upsert_eligibility_row(cursor, drive["Internship_ID"], student_id, is_eligible, reasons)
        if is_eligible:
            eligible_count += 1
        else:
            ineligible_count += 1

    if commit:
        db.commit()

    summary = {
        "student_id": student_id,
        "usn": student.get("USN"),
        "highest_offer_tier": student.get("Highest_Offer_Tier"),
        "total_drives": len(drives),
        "eligible_count": eligible_count,
        "ineligible_count": ineligible_count,
    }

    log_automation_event(
        activity_type="ELIGIBILITY_RECOMPUTED",
        actor_role=actor_role,
        actor_id=actor_id,
        entity_type="student",
        entity_id=student_id,
        summary=f"Eligibility synced for student #{student_id} ({student.get('USN') or student.get('Name')}): {eligible_count}/{len(drives)} drives eligible",
        metadata=summary,
    )
    return summary


def recompute_student_eligibility(cursor, db, student_id):
    return sync_student_eligibility_all_drives(student_id, cursor=cursor, db=db)


def check_student_drive_eligibility(cursor, student_id, internship_id):
    """Live eligibility check used by POST /apply to block ineligible applicants."""
    cursor.execute(
        """
        SELECT Student_ID, USN, Name, Dept, Email, CGPA, Active_Backlogs,
               Highest_Offer_Tier, Skills, Parsed_Skills
        FROM STUDENT
        WHERE Student_ID = %s
        """,
        (student_id,),
    )
    student = cursor.fetchone()

    cursor.execute(
        """
        SELECT Internship_ID, Company_ID, Role, Job_Type, Package_LPA, Placement_Tier,
               Required_Skills, Min_CGPA, Max_Backlogs, Allowed_Branches, Deadline, Status
        FROM INTERNSHIP
        WHERE Internship_ID = %s
        """,
        (internship_id,),
    )
    drive = cursor.fetchone()

    if not student or not drive:
        return {
            "exists": False,
            "is_eligible": False,
            "blocked_by_tier": False,
            "reasons": ["Student or drive not found"],
            "drive": drive,
            "student": student,
        }

    is_eligible, reasons, blocked_by_tier = evaluate_student_for_drive(student, drive)
    if drive.get("Status") == "Closed":
        is_eligible = False
        reasons.append("This recruitment drive is closed")

    return {
        "exists": True,
        "is_eligible": is_eligible,
        "blocked_by_tier": blocked_by_tier,
        "reasons": reasons,
        "drive": drive,
        "student": student,
    }
