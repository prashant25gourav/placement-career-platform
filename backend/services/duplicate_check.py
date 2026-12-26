"""Duplicate Application Detection (services/duplicate_check.py).

Guards against duplicate applications for the same student and drive using:
  1. Direct `Student_ID` + `Internship_ID` check.
  2. Strict identity cross-check on `USN` and `Email` + `Internship_ID`.

Every blocked attempt is logged to MongoDB Atlas as `DUPLICATE_BLOCKED`.
"""

from mongo_config import log_automation_event


def check_duplicate_application(cursor, student_id, internship_id, email=None, usn=None):
    """Check whether this student (by ID, email, or USN) already applied to `internship_id`."""
    if email:
        email = str(email).strip().lower()
    if usn:
        usn = str(usn).strip().upper()

    if email is None or usn is None:
        cursor.execute(
            "SELECT Student_ID, Email, USN FROM STUDENT WHERE Student_ID = %s",
            (student_id,),
        )
        student_row = cursor.fetchone()
        if student_row:
            email = email or (student_row.get("Email") or "").strip().lower() or None
            usn = usn or (student_row.get("USN") or "").strip().upper() or None

    cursor.execute(
        "SELECT Company_ID, Role FROM INTERNSHIP WHERE Internship_ID = %s",
        (internship_id,),
    )
    drive_row = cursor.fetchone()
    company_id = drive_row.get("Company_ID") if drive_row else None
    role = drive_row.get("Role") if drive_row else None

    conditions = ["a.Student_ID = %s"]
    params = [student_id]

    if email:
        conditions.append("LOWER(s.Email) = LOWER(%s)")
        params.append(email.strip())

    if usn:
        conditions.append("UPPER(s.USN) = UPPER(%s)")
        params.append(usn.strip())

    identity_clause = " OR ".join(conditions)
    query = f"""
        SELECT a.App_ID, a.Student_ID, a.Status, a.Apply_Date, s.Email, s.USN
        FROM APPLICATION a
        JOIN STUDENT s ON a.Student_ID = s.Student_ID
        WHERE a.Internship_ID = %s
          AND ({identity_clause})
        LIMIT 1
    """
    cursor.execute(query, tuple([internship_id] + params))
    existing = cursor.fetchone()

    other_company_apps = 0
    if company_id is not None:
        cursor.execute(
            """
            SELECT COUNT(*) AS cnt
            FROM APPLICATION a
            JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
            WHERE a.Student_ID = %s
              AND i.Company_ID = %s
              AND a.Internship_ID != %s
            """,
            (student_id, company_id, internship_id),
        )
        cnt_row = cursor.fetchone()
        other_company_apps = int(cnt_row["cnt"]) if cnt_row else 0

    if existing:
        if existing["Student_ID"] == int(student_id):
            reason = f"Duplicate application blocked: you already applied to this drive (App #{existing['App_ID']})."
        elif usn and existing.get("USN") and existing["USN"].upper() == usn.strip().upper():
            reason = f"Duplicate application blocked: USN {usn} already has an application for this drive (App #{existing['App_ID']})."
        else:
            reason = f"Duplicate application blocked: email {email} already has an application for this drive (App #{existing['App_ID']})."

        log_automation_event(
            activity_type="DUPLICATE_BLOCKED",
            actor_role="student",
            actor_id=student_id,
            entity_type="application",
            entity_id=existing["App_ID"],
            summary=reason,
            metadata={
                "student_id": student_id,
                "usn": usn,
                "email": email,
                "internship_id": internship_id,
                "company_id": company_id,
                "role": role,
                "existing_app_id": existing["App_ID"],
                "existing_status": existing.get("Status"),
            },
        )

        return {
            "is_duplicate": True,
            "reason": reason,
            "existing_app_id": existing["App_ID"],
            "company_id": company_id,
            "other_company_applications": other_company_apps,
        }

    return {
        "is_duplicate": False,
        "reason": None,
        "existing_app_id": None,
        "company_id": company_id,
        "other_company_applications": other_company_apps,
    }
