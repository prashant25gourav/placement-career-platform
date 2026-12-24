"""Duplicate Application Detection (services/duplicate_check.py).

Guards against duplicate applications for the same student and drive using:
  1. Direct `Student_ID` + `Internship_ID` check.
  2. Strict identity cross-check on `USN` and `Email` + `Internship_ID`
     (catches duplicate accounts pointing to the same real student).

Every blocked duplicate attempt is written to MongoDB Atlas so placement
officers can audit suspicious or repeated submission attempts.
"""

from mongo_config import log_automation_event


def check_duplicate_application(cursor, student_id, internship_id, email=None, usn=None):
    """Check whether this student (by ID, email, or USN) already applied to `internship_id`.

    Returns:
        dict: {
            "is_duplicate": bool,
            "reason": str | None,
            "existing_app_id": int | None,
            "company_id": int | None,
            "other_company_applications": int
        }
    """
    # Resolve student identity if email/usn were not passed directly
    if email is None or usn is None:
        cursor.execute(
            "SELECT Student_ID, Email, USN FROM STUDENT WHERE Student_ID = %s",
            (student_id,),
        )
        student_row = cursor.fetchone()
        if student_row:
            email = email or student_row.get("Email")
            usn = usn or student_row.get("USN")

    # Fetch drive company for audit metadata
    cursor.execute(
        "SELECT Company_ID, Role FROM INTERNSHIP WHERE Internship_ID = %s",
        (internship_id,),
    )
    drive_row = cursor.fetchone()
    company_id = drive_row.get("Company_ID") if drive_row else None
    role = drive_row.get("Role") if drive_row else None

    # Build strict identity match across Student_ID, Email, and USN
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

    # Check if student already applied to another drive at the same company (informational)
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

        # Log blocked attempt to MongoDB Atlas
        log_automation_event(
            event_type="duplicate_application_blocked",
            service_name="duplicate_check",
            description=reason,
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
            actor_id=student_id,
            actor_role="student",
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
