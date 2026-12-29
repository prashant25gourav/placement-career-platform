"""Automated Interview Slot Allocation (services/slot_allocator.py).

Assigns shortlisted students for a recruitment drive to non-overlapping
interview time slots using a deterministic round-robin scheduler:
  1. Candidates without a slot for `(App_ID, Round_Type)` are sorted by:
     `Resume_Match_Score DESC`, `CGPA DESC`, `Student_ID ASC`.
  2. Panels are assigned in round-robin order (`Panel A`, `Panel B`, ...).
  3. Both panel availability and student time conflicts are checked across
     ALL existing `INTERVIEW_SLOT` records so no panel or student is ever
     double-booked.
  4. When optional `end_time` (`HH:MM` or ISO datetime) is provided, no slot's
     end time may exceed it; candidates that exceed available panel capacity
     are returned in `unallocated_overflow` instead of scheduled past the window.
  5. Allocated schedules are saved in MySQL and logged to MongoDB Atlas.
"""

from datetime import datetime, timedelta
from mongo_config import log_automation_event
from services.notifications import create_notification


def _overlaps(start_a, end_a, start_b, end_b):
    """Return True if two half-open intervals [start_a, end_a) and [start_b, end_b) overlap."""
    return start_a < end_b and start_b < end_a


def _parse_start_datetime(start_time_str):
    """Parse an ISO-8601 datetime string (with space or 'T' separator)."""
    cleaned = str(start_time_str).strip().replace("Z", "")
    for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(cleaned, fmt)
        except ValueError:
            continue
    raise ValueError(f"Invalid start_time format '{start_time_str}'. Use YYYY-MM-DDTHH:MM.")


def _parse_end_datetime(end_time_str, base_start):
    """Parse optional `end_time` as either `HH:MM` (on `base_start`'s date) or full ISO datetime."""
    if not end_time_str:
        return None
    cleaned = str(end_time_str).strip().replace("Z", "")
    for fmt in ("%H:%M:%S", "%H:%M"):
        try:
            t = datetime.strptime(cleaned, fmt).time()
            return datetime.combine(base_start.date(), t)
        except ValueError:
            continue
    return _parse_start_datetime(cleaned)


def _find_slot_for_panel(panel, base_start, panel_cursor_time, duration, panel_busy, student_busy, student_id, window_end):
    """Return `(start, end, had_conflict)` for the earliest conflict-free slot on `panel`, or `(None, None, had_conflict)`."""
    panel_key = str(panel).strip().lower()
    candidate_start = max(base_start, panel_cursor_time.get(panel_key, base_start))
    had_conflict = False
    for _ in range(500):
        candidate_end = candidate_start + duration
        if window_end is not None and candidate_end > window_end:
            return (None, None, had_conflict)
        panel_conflict = any(
            _overlaps(candidate_start, candidate_end, b_start, b_end)
            for b_start, b_end in panel_busy.get(panel_key, [])
        )
        student_conflict = any(
            _overlaps(candidate_start, candidate_end, b_start, b_end)
            for b_start, b_end in student_busy.get(student_id, [])
        )
        if not panel_conflict and not student_conflict:
            return (candidate_start, candidate_end, had_conflict)
        had_conflict = True
        candidate_start += duration
    return (None, None, had_conflict)


def allocate_interview_slots(
    cursor,
    db,
    internship_id,
    round_type="Technical",
    start_time_str=None,
    end_time_str=None,
    slot_duration_minutes=30,
    panels=None,
    location_or_link="Placement Cell / Online Meet",
    include_statuses=None,
):
    """Deterministically assign non-overlapping interview slots for a drive.

    Returns a dict summarizing `allocated_count`, `skipped_already_scheduled`,
    `unallocated_overflow_count`, `unallocated_overflow`, and `slots`.
    """
    valid_rounds = ("Assessment", "Technical", "HR")
    if round_type not in valid_rounds:
        raise ValueError(f"round_type must be one of {valid_rounds}")

    duration_min = int(slot_duration_minutes)
    if duration_min < 10 or duration_min > 180:
        raise ValueError("slot_duration_minutes must be between 10 and 180")

    seen_panel_keys = set()
    panel_list = []
    for raw_p in (panels or ["Panel A", "Panel B"]):
        cleaned_p = str(raw_p).strip()
        if not cleaned_p:
            continue
        key = cleaned_p.lower()
        if key not in seen_panel_keys:
            seen_panel_keys.add(key)
            panel_list.append(cleaned_p)
    if not panel_list:
        panel_list = ["Panel A"]

    statuses = include_statuses or ["Interview"]
    base_start = _parse_start_datetime(start_time_str) if start_time_str else (
        datetime.now().replace(minute=0, second=0, microsecond=0) + timedelta(days=1)
    )
    window_end = _parse_end_datetime(end_time_str, base_start) if end_time_str else None
    if window_end is not None and window_end <= base_start:
        raise ValueError("end_time must be strictly after start_time")

    duration = timedelta(minutes=duration_min)

    # Fetch drive info for audit log
    cursor.execute(
        """
        SELECT i.Internship_ID, i.Role, c.Company_Name
        FROM INTERNSHIP i
        JOIN COMPANY c ON i.Company_ID = c.Company_ID
        WHERE i.Internship_ID = %s
        """,
        (internship_id,),
    )
    drive = cursor.fetchone()
    if not drive:
        raise ValueError(f"Drive #{internship_id} not found")

    # Fetch eligible candidate applications in deterministic priority order
    placeholders = ", ".join(["%s"] * len(statuses))
    cursor.execute(
        f"""
        SELECT
            a.App_ID,
            a.Student_ID,
            a.Status,
            COALESCE(a.Resume_Match_Score, 0) AS Match_Score,
            s.USN,
            s.Name AS Student_Name,
            COALESCE(s.CGPA, 0) AS CGPA
        FROM APPLICATION a
        JOIN STUDENT s ON a.Student_ID = s.Student_ID
        WHERE a.Internship_ID = %s
          AND a.Status IN ({placeholders})
        ORDER BY Match_Score DESC, CGPA DESC, s.Student_ID ASC
        """,
        tuple([internship_id] + statuses),
    )
    candidates = cursor.fetchall()

    # Load existing slots across ALL drives to prevent panel & student overlaps
    cursor.execute(
        """
        SELECT App_ID, Student_ID, Panel_Name, Start_Time, End_Time
        FROM INTERVIEW_SLOT
        """
    )
    existing_slots = cursor.fetchall()

    already_scheduled_apps = set()
    cursor.execute(
        """
        SELECT App_ID FROM INTERVIEW_SLOT
        WHERE Internship_ID = %s AND Round_Type = %s
        """,
        (internship_id, round_type),
    )
    for row in cursor.fetchall():
        already_scheduled_apps.add(row["App_ID"])

    panel_busy = {}
    student_busy = {}
    for s in existing_slots:
        st, et = s["Start_Time"], s["End_Time"]
        panel_busy.setdefault(str(s["Panel_Name"] or "").strip().lower(), []).append((st, et))
        student_busy.setdefault(s["Student_ID"], []).append((st, et))

    panel_cursor_time = {panel.lower(): base_start for panel in panel_list}

    allocated_slots = []
    unallocated_overflow = []
    skipped_count = 0
    skipped_time_conflict = 0
    rr_index = 0

    insert_sql = """
        INSERT INTO INTERVIEW_SLOT
        (App_ID, Internship_ID, Student_ID, Round_Type, Panel_Name, Start_Time, End_Time, Location_Or_Link)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
    """

    for cand in candidates:
        app_id = cand["App_ID"]
        student_id = cand["Student_ID"]

        if app_id in already_scheduled_apps:
            skipped_count += 1
            continue

        # Try preferred round-robin panel first; fall back to other panels in deterministic order
        chosen_panel = None
        chosen_window = None
        saw_conflict = False
        for offset in range(len(panel_list)):
            panel_candidate = panel_list[(rr_index + offset) % len(panel_list)]
            s_start, s_end, had_conflict = _find_slot_for_panel(
                panel=panel_candidate,
                base_start=base_start,
                panel_cursor_time=panel_cursor_time,
                duration=duration,
                panel_busy=panel_busy,
                student_busy=student_busy,
                student_id=student_id,
                window_end=window_end,
            )
            if had_conflict:
                saw_conflict = True
            if s_start is not None:
                chosen_panel = panel_candidate
                chosen_window = (s_start, s_end)
                rr_index = (rr_index + offset + 1) % len(panel_list)
                break

        if chosen_window is None:
            if saw_conflict:
                skipped_time_conflict += 1
            unallocated_overflow.append({
                "app_id": app_id,
                "student_id": student_id,
                "usn": cand.get("USN"),
                "student_name": cand.get("Student_Name"),
                "reason": (
                    f"Time conflict or exceeds interview window end time ({window_end.strftime('%Y-%m-%d %H:%M')})"
                    if window_end is not None and saw_conflict
                    else f"Exceeds interview window end time ({window_end.strftime('%Y-%m-%d %H:%M')})"
                    if window_end is not None
                    else "No conflict-free slot found within safety bound"
                ),
            })
            continue

        candidate_start, candidate_end = chosen_window
        cursor.execute(
            insert_sql,
            (
                app_id,
                internship_id,
                student_id,
                round_type,
                chosen_panel,
                candidate_start,
                candidate_end,
                location_or_link,
            ),
        )
        slot_id = cursor.lastrowid

        try:
            create_notification(
                cursor,
                db,
                category="Interview",
                title=f"Interview Slot Assigned: {drive.get('Company_Name')}",
                message=(
                    f"{round_type} round for {drive.get('Role')} on "
                    f"{candidate_start.strftime('%Y-%m-%d %H:%M')} - {candidate_end.strftime('%H:%M')} "
                    f"({chosen_panel}, {location_or_link})."
                ),
                target_student_id=student_id,
                commit=False,
            )
        except Exception:
            pass

        chosen_key = chosen_panel.lower()
        panel_busy.setdefault(chosen_key, []).append((candidate_start, candidate_end))
        student_busy.setdefault(student_id, []).append((candidate_start, candidate_end))
        panel_cursor_time[chosen_key] = candidate_end

        allocated_slots.append({
            "slot_id": slot_id,
            "app_id": app_id,
            "student_id": student_id,
            "usn": cand.get("USN"),
            "student_name": cand.get("Student_Name"),
            "panel_name": chosen_panel,
            "round_type": round_type,
            "start_time": candidate_start.isoformat(),
            "end_time": candidate_end.isoformat(),
            "location_or_link": location_or_link,
        })

    db.commit()

    summary = {
        "internship_id": internship_id,
        "company_name": drive.get("Company_Name"),
        "role": drive.get("Role"),
        "round_type": round_type,
        "panels": panel_list,
        "slot_duration_minutes": duration_min,
        "start_time": base_start.isoformat(),
        "end_time": window_end.isoformat() if window_end is not None else None,
        "allocated_count": len(allocated_slots),
        "eligible_candidates_found": len(candidates),
        "skipped_already_scheduled": skipped_count,
        "skipped_time_conflict": skipped_time_conflict,
        "unallocated_overflow_count": len(unallocated_overflow),
        "unallocated_overflow": unallocated_overflow,
    }

    log_automation_event(
        activity_type="SLOTS_ALLOCATED",
        actor_role="admin",
        actor_id=0,
        entity_type="interview",
        entity_id=internship_id,
        summary=(
            f"Allocated {len(allocated_slots)} {round_type} slot(s) for "
            f"{drive.get('Company_Name')} - {drive.get('Role')}"
            + (f" ({len(unallocated_overflow)} overflow)" if unallocated_overflow else "")
        ),
        metadata={**summary, "slots": allocated_slots},
    )

    return {
        **summary,
        "slots": allocated_slots,
    }
