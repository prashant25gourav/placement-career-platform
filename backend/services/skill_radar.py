"""Campus Skill Demand vs. Supply Gap Radar (services/skill_radar.py).

Compares skill demand across active recruitment drives against skill supply
across TPO-verified student resumes to rank campus-wide training priorities.

Formula:
  demand_pct = round((drives_requiring_skill / total_open_drives) * 100, 2)
  supply_pct = round((verified_students_with_skill / total_verified_students) * 100, 2)
  gap_score  = round(demand_pct - supply_pct, 2)
"""

import json
from collections import Counter
from services.resume_parser import SKILL_ALIASES, parse_skill_list


def _canonicalize_skill(skill_name):
    """Map aliases (e.g. 'reactjs', 'postgres') back to canonical casing."""
    low = str(skill_name).strip().lower()
    if not low:
        return None
    for canonical, aliases in SKILL_ALIASES.items():
        if low == canonical.lower() or low in [a.lower() for a in aliases]:
            return canonical
    return str(skill_name).strip()


def _parse_skills_field(raw_value):
    """Parse either a JSON array string (new vault) or comma-separated string."""
    if not raw_value:
        return []
    if isinstance(raw_value, list):
        return raw_value
    text = str(raw_value).strip()
    if text.startswith("["):
        try:
            loaded = json.loads(text)
            if isinstance(loaded, list):
                return [str(x).strip() for x in loaded if str(x).strip()]
        except Exception:
            pass
    return parse_skill_list(text)


def compute_skill_radar(drives, verified_student_skills_map, limit=20):
    """Pure deterministic aggregator for unit testing and API use.

    Args:
        drives (list[dict]): Active drives with `Required_Skills`.
        verified_student_skills_map (dict[int, set[str] | list[str]]):
            Mapping `student_id -> iterable of skills` across verified resumes.
        limit (int): Maximum number of skills to return.

    Returns:
        list[dict]: Sorted descending by `gap_score`, then `demand_count`.
    """
    total_drives = len(drives)
    total_students = len(verified_student_skills_map)

    demand_counter = Counter()
    for drive in drives:
        raw_req = _parse_skills_field(drive.get("Required_Skills"))
        canonical_req = {_canonicalize_skill(s) for s in raw_req}
        canonical_req.discard(None)
        for skill in canonical_req:
            demand_counter[skill] += 1

    supply_counter = Counter()
    for _sid, skills in verified_student_skills_map.items():
        canonical_sup = {_canonicalize_skill(s) for s in skills}
        canonical_sup.discard(None)
        for skill in canonical_sup:
            supply_counter[skill] += 1

    all_skills = set(demand_counter.keys())
    results = []
    for skill in all_skills:
        d_count = int(demand_counter.get(skill, 0))
        s_count = int(supply_counter.get(skill, 0))
        d_pct = round((d_count / total_drives) * 100.0, 2) if total_drives else 0.0
        s_pct = round((s_count / total_students) * 100.0, 2) if total_students else 0.0
        gap = round(d_pct - s_pct, 2)
        results.append({
            "skill": skill,
            "demand_count": d_count,
            "demand_pct": d_pct,
            "supply_count": s_count,
            "supply_pct": s_pct,
            "gap_score": gap,
        })

    results.sort(key=lambda r: (-r["gap_score"], -r["demand_count"], r["skill"].lower()))
    return results[:limit] if limit else results


def get_campus_skill_radar(cursor, limit=15):
    """Query open drives and verified student resumes to compute live skill gaps."""
    cursor.execute(
        """
        SELECT Internship_ID, Required_Skills
        FROM INTERNSHIP
        WHERE Status = 'Open'
        """
    )
    open_drives = cursor.fetchall()

    # Use DISTINCT student coverage across verified resumes
    cursor.execute(
        """
        SELECT Student_ID, Parsed_Skills
        FROM STUDENT_RESUME
        WHERE Verification_Status = 'Verified'
        """
    )
    verified_resumes = cursor.fetchall()

    student_skills_map = {}
    for row in verified_resumes:
        sid = row["Student_ID"]
        parsed = _parse_skills_field(row.get("Parsed_Skills"))
        student_skills_map.setdefault(sid, set()).update(parsed)

    return compute_skill_radar(open_drives, student_skills_map, limit=limit)
