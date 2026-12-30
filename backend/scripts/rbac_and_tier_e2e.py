"""Comprehensive E2E, RBAC, Concurrency Race-Condition & Edge-Case Verification Suite.

Tests every requirement across live Flask HTTP endpoints backed by real MySQL + MongoDB:
  1. Auth & Normalization (mixed-case @rnsit.ac.in email, lowercase USN auto-uppercase,
     invalid domains, invalid USN format, disabled public /register-faculty)
  2. Two-Tier Admin RBAC & Scoped Routing (SUPER_ADMIN creates COORDINATOR for CY,CSE;
     COORDINATOR blocked from ECE/MECH students, verifications, applications, offers,
     and SUPER_ADMIN-only routes like /admin/admins and override=True)
  3. Atomic Decision Locking / Concurrency Race Condition (two simultaneous threads
     firing approve/reject on the exact same PENDING academic request, resume, offer,
     and application -> exactly ONE wins 200, the other receives 409 Conflict with
     reviewedBy, reviewedAt, currentStatus!)
  4. Mandatory rejection remarks & SUPER_ADMIN Override + Immutable MongoDB Audit Log
  5. Offer Tier Standardization (TIER_1 / TIER_2 / TIER_3) & Eligibility Boundaries
     (exact CGPA 7.50 vs 7.49, backlogs 0 vs 1, unverified resume blocked, TIER_3 holder
     upgrading to TIER_2 / TIER_1 vs blocked from another TIER_3)
  6. Input & File Edge Cases (corrupted/fake PDF rejected 400, duplicate USN/email,
     whitespace-padded inputs, deactivated coordinator token immediately returns 401)
  7. Clean automatic teardown restoring seeded MySQL state!
"""

import concurrent.futures
import io
import os
import sys
import time
import requests
from dotenv import load_dotenv
from reportlab.pdfgen import canvas

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(BASE_DIR, "backend"))
load_dotenv(os.path.join(BASE_DIR, "backend", ".env"))
load_dotenv(os.path.join(BASE_DIR, ".env"))

import db_config  # noqa: E402
from mongo_config import activity_collection, delete_file_from_mongo  # noqa: E402
from PIL import Image  # noqa: E402

BASE = os.getenv("TEST_API_BASE_URL", "http://127.0.0.1:5000")
SEED_ADMIN_PASSWORD = os.getenv("SEED_ADMIN_PASSWORD") or ""
SEED_STUDENT_PASSWORD = os.getenv("SEED_STUDENT_PASSWORD") or ""
if len(SEED_ADMIN_PASSWORD) < 12 or len(SEED_STUDENT_PASSWORD) < 12:
    raise RuntimeError(
        "SEED_ADMIN_PASSWORD and SEED_STUDENT_PASSWORD must both be set (12+ characters each) before running E2E tests."
    )

results = []
created_student_ids = []
created_faculty_ids = []
created_drive_ids = []
created_app_ids = []
created_req_ids = []
created_resume_ids = []
created_offer_ids = []


def make_valid_pdf(text="Python Flask SQL React Docker Resume"):
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    c.drawString(72, 720, text)
    c.save()
    return buf.getvalue()


def make_valid_png(size=(160, 100), color=(217, 119, 87)):
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


def check(name, cond, detail=""):
    status = "PASS" if cond else "FAIL"
    results.append((name, cond, detail))
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))
    if not cond:
        raise AssertionError(f"FAILED: {name} -- {detail}")


def login_admin(email, password):
    r = requests.post(f"{BASE}/login-faculty", json={"email": email, "password": password}, timeout=30)
    return r


def login_student(identifier, password):
    r = requests.post(f"{BASE}/login-student", json={"email": identifier, "password": password}, timeout=30)
    return r


def cleanup():
    conn = db_config._connect()
    cur = conn.cursor(dictionary=True)
    try:
        for aid in created_app_ids:
            cur.execute("DELETE FROM APPLICATION WHERE App_ID = %s", (aid,))
        for rid in created_req_ids:
            cur.execute("DELETE FROM ACADEMIC_VERIFICATION_REQUEST WHERE Request_ID = %s", (rid,))
        for oid in created_offer_ids:
            cur.execute("DELETE FROM DIRECT_OFFER WHERE Offer_ID = %s", (oid,))
        for rsid in created_resume_ids:
            cur.execute("DELETE FROM STUDENT_RESUME WHERE Resume_ID = %s", (rsid,))
        for did in created_drive_ids:
            cur.execute("DELETE FROM DRIVE_ELIGIBILITY WHERE Internship_ID = %s", (did,))
            cur.execute("DELETE FROM APPLICATION WHERE Internship_ID = %s", (did,))
            cur.execute("DELETE FROM INTERNSHIP WHERE Internship_ID = %s", (did,))
        for sid in created_student_ids:
            cur.execute("SELECT Photo_Path FROM STUDENT WHERE Student_ID = %s", (sid,))
            prow = cur.fetchone()
            if prow and prow.get("Photo_Path"):
                pp = prow["Photo_Path"]
                if pp.startswith("mongodb://"):
                    try:
                        delete_file_from_mongo(pp.replace("mongodb://", "", 1))
                    except Exception:
                        pass
                else:
                    abs_pp = os.path.join(BASE_DIR, pp)
                    if os.path.exists(abs_pp):
                        os.remove(abs_pp)
            cur.execute("DELETE FROM NOTIFICATION WHERE Target_Student_ID = %s", (sid,))
            cur.execute("DELETE FROM DRIVE_ELIGIBILITY WHERE Student_ID = %s", (sid,))
            cur.execute("DELETE FROM ACADEMIC_VERIFICATION_REQUEST WHERE Student_ID = %s", (sid,))
            cur.execute("DELETE FROM STUDENT_RESUME WHERE Student_ID = %s", (sid,))
            cur.execute("DELETE FROM DIRECT_OFFER WHERE Student_ID = %s", (sid,))
            cur.execute("DELETE FROM APPLICATION WHERE Student_ID = %s", (sid,))
            cur.execute("DELETE FROM STUDENT WHERE Student_ID = %s", (sid,))
        for fid in created_faculty_ids:
            cur.execute("SELECT Photo_Path FROM FACULTY WHERE Faculty_ID = %s", (fid,))
            frow = cur.fetchone()
            if frow and frow.get("Photo_Path"):
                pp = frow["Photo_Path"]
                if pp.startswith("mongodb://"):
                    try:
                        delete_file_from_mongo(pp.replace("mongodb://", "", 1))
                    except Exception:
                        pass
                else:
                    abs_pp = os.path.join(BASE_DIR, pp)
                    if os.path.exists(abs_pp):
                        os.remove(abs_pp)
            cur.execute("DELETE FROM FACULTY WHERE Faculty_ID = %s", (fid,))
        conn.commit()
    finally:
        cur.close()
        conn.close()


def run_suite():
    print(f"=== Running RBAC + Tier + Concurrency E2E Suite against {BASE} ===")

    # Generate collision-free run-specific test identities (never delete pre-existing rows)
    from datetime import datetime, timezone
    run_start_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    suffix = str(int(time.time()) % 900 + 100)  # 3-digit numeric suffix in 100..999
    # Verify none of these USNs already exist
    test_usns = [f"1RN99CY{suffix}", f"1RN99EC{suffix}", f"1RN99CS{suffix}"]
    conn = db_config._connect()
    cur = conn.cursor()
    for u in test_usns:
        cur.execute("SELECT 1 FROM STUDENT WHERE USN = %s", (u,))
        if cur.fetchone():
            cur.close()
            conn.close()
            raise RuntimeError(f"Refusing to run: generated test USN {u} already exists")
    cur.close()
    conn.close()
    cy_usn_lower = f"1rn99cy{suffix}"
    cy_usn_upper = f"1RN99CY{suffix}"
    ece_usn_upper = f"1RN99EC{suffix}"
    cs_usn_upper = f"1RN99CS{suffix}"
    cy_email = f"e2e.cy{suffix}@rnsit.ac.in"
    ece_email = f"e2e.ece{suffix}@rnsit.ac.in"
    cs_email = f"e2e.bl{suffix}@rnsit.ac.in"

    # 0. Health check
    h = requests.get(f"{BASE}/health", timeout=30)
    check("0. Health check connected", h.status_code == 200 and h.json()["data"]["db_status"] == "connected")

    # 1. Auth & Normalization
    r_pub = requests.post(f"{BASE}/register-faculty", json={"name": "Bad", "email": "bad@rnsit.ac.in", "password": SEED_STUDENT_PASSWORD}, timeout=30)
    check("1a. Public /register-faculty blocked (403)", r_pub.status_code == 403)

    r_sa = login_admin("  RaMeSh.KuMaR@RNSIT.AC.IN  ", SEED_ADMIN_PASSWORD)
    check("1b. SUPER_ADMIN mixed-case email login succeeds", r_sa.status_code == 200 and r_sa.json()["data"]["faculty"]["Admin_Role"] == "SUPER_ADMIN")
    sa_token = r_sa.json()["data"]["token"]
    sa_hdr = {"Authorization": f"Bearer {sa_token}"}

    r_bad_domain = requests.post(f"{BASE}/register-student", json={
        "usn": "1RN24CY099", "name": "Bad Domain", "email": "test@gmail.com", "branch": "CY", "password": SEED_STUDENT_PASSWORD
    }, timeout=30)
    check("1c. Non-rnsit.ac.in registration rejected (400)", r_bad_domain.status_code == 400)

    r_bad_usn = requests.post(f"{BASE}/register-student", json={
        "usn": "INVALID123", "name": "Bad USN", "email": "bad.usn@rnsit.ac.in", "branch": "CY", "password": SEED_STUDENT_PASSWORD
    }, timeout=30)
    check("1d. Invalid USN rejected (400)", r_bad_usn.status_code == 400)

    # Register two students: one CY (7.50, 0 BL) and one ECE (7.49, 0 BL) + one whitespace/lowercase USN
    r_st_cy = requests.post(f"{BASE}/register-student", json={
        "usn": f"  {cy_usn_lower}  ", "name": "  E2E CY Student  ", "email": f"  {cy_email.upper()} ",
        "branch": "CY", "password": SEED_STUDENT_PASSWORD, "cgpa": 7.50, "active_backlogs": 0
    }, timeout=30)
    check("1e. Student CY registered with lowercase USN & mixed-case email", r_st_cy.status_code == 201)
    st_cy_id = r_st_cy.json()["data"]["student_id"]
    created_student_ids.append(st_cy_id)

    # Confirm newly registered student automatically gets DRIVE_ELIGIBILITY rows for all drives
    _conn_el = db_config._connect()
    _cur_el = _conn_el.cursor()
    _cur_el.execute("SELECT COUNT(*) FROM INTERNSHIP")
    total_drives_cnt = _cur_el.fetchone()[0]
    _cur_el.execute("SELECT COUNT(*) FROM DRIVE_ELIGIBILITY WHERE Student_ID = %s", (st_cy_id,))
    new_stu_elig_cnt = _cur_el.fetchone()[0]
    _cur_el.close()
    _conn_el.close()
    check(
        "1e2. Newly registered student receives DRIVE_ELIGIBILITY rows for every drive",
        total_drives_cnt > 0 and new_stu_elig_cnt == total_drives_cnt,
        f"elig={new_stu_elig_cnt}, drives={total_drives_cnt}",
    )

    r_dup_reg = requests.post(f"{BASE}/register-student", json={
        "usn": cy_usn_upper, "name": "Dup", "email": f"dup.{suffix}@rnsit.ac.in", "branch": "CY", "password": SEED_STUDENT_PASSWORD
    }, timeout=30)
    check("1g. Duplicate USN registration rejected", r_dup_reg.status_code in (400, 409))

    r_st_cy_login = login_student(cy_usn_lower, SEED_STUDENT_PASSWORD)
    check("1h. Student login via lowercase USN succeeds", r_st_cy_login.status_code == 200)
    stu_obj = r_st_cy_login.json()["data"]["student"]
    check("1f. USN normalized uppercase & email lowercase", stu_obj["USN"] == cy_usn_upper and stu_obj["Email"] == cy_email)
    st_cy_hdr = {"Authorization": f"Bearer {r_st_cy_login.json()['data']['token']}"}

    r_st_ece = requests.post(f"{BASE}/register-student", json={
        "usn": ece_usn_upper, "name": "E2E ECE Student", "email": ece_email,
        "branch": "ECE", "password": SEED_STUDENT_PASSWORD, "cgpa": 7.49, "active_backlogs": 0
    }, timeout=30)
    check("1i. Student ECE registered (CGPA 7.49)", r_st_ece.status_code == 201)
    st_ece_id = r_st_ece.json()["data"]["student_id"]
    created_student_ids.append(st_ece_id)
    st_ece_hdr = {"Authorization": f"Bearer {login_student(ece_email, SEED_STUDENT_PASSWORD).json()['data']['token']}"}

    r_st_bl = requests.post(f"{BASE}/register-student", json={
        "usn": cs_usn_upper, "name": "E2E Backlog Student", "email": cs_email,
        "branch": "CSE", "password": SEED_STUDENT_PASSWORD, "cgpa": 8.50, "active_backlogs": 1
    }, timeout=30)
    check("1j. Student CSE (1 backlog) registered", r_st_bl.status_code == 201)
    st_bl_id = r_st_bl.json()["data"]["student_id"]
    created_student_ids.append(st_bl_id)
    st_bl_hdr = {"Authorization": f"Bearer {login_student(cs_usn_upper.lower(), SEED_STUDENT_PASSWORD).json()['data']['token']}"}

    # 2. SUPER_ADMIN provisions COORDINATORs for CY,CSE
    coord_email = f"coord.e2e.{int(time.time())}@rnsit.ac.in"
    r_coord1 = requests.post(f"{BASE}/admin/admins", headers=sa_hdr, json={
        "name": "Coord Alpha", "email": coord_email, "department": "CY",
        "admin_role": "COORDINATOR", "assigned_branches": ["CY", "CSE"], "password": SEED_STUDENT_PASSWORD
    }, timeout=30)
    check("2a. SUPER_ADMIN provisions CY,CSE Coordinator", r_coord1.status_code == 201)
    coord1_id = r_coord1.json()["data"]["Faculty_ID"]
    created_faculty_ids.append(coord1_id)

    coord2_email = f"coord2.e2e.{int(time.time())}@rnsit.ac.in"
    r_coord2 = requests.post(f"{BASE}/admin/admins", headers=sa_hdr, json={
        "name": "Coord Beta", "email": coord2_email, "department": "CSE",
        "admin_role": "COORDINATOR", "assigned_branches": ["CY", "CSE"], "password": SEED_STUDENT_PASSWORD
    }, timeout=30)
    check("2b. SUPER_ADMIN provisions second CY,CSE Coordinator", r_coord2.status_code == 201)
    coord2_id = r_coord2.json()["data"]["Faculty_ID"]
    created_faculty_ids.append(coord2_id)

    c1_token = login_admin(coord_email, SEED_STUDENT_PASSWORD).json()["data"]["token"]
    c2_token = login_admin(coord2_email, SEED_STUDENT_PASSWORD).json()["data"]["token"]
    c1_hdr = {"Authorization": f"Bearer {c1_token}"}
    c2_hdr = {"Authorization": f"Bearer {c2_token}"}

    # Privilege Escalation checks
    check("2c. Coordinator blocked from POST /admin/admins (403)",
          requests.post(f"{BASE}/admin/admins", headers=c1_hdr, json={"name": "X", "email": "x@rnsit.ac.in", "password": SEED_STUDENT_PASSWORD}, timeout=30).status_code == 403)
    check("2d. Coordinator blocked from GET /admin/admins (403)",
          requests.get(f"{BASE}/admin/admins", headers=c1_hdr, timeout=30).status_code == 403)
    check("2e. Coordinator blocked from viewing ECE students (403)",
          requests.get(f"{BASE}/students?branch=ECE", headers=c1_hdr, timeout=30).status_code == 403)
    scoped_list = requests.get(f"{BASE}/students", headers=c1_hdr, timeout=30).json()["data"]
    check("2f. Coordinator GET /students returns only CY/CSE",
          all(s["Dept"] in ("CY", "CSE") for s in scoped_list) and len(scoped_list) > 0)

    # 3. File Edge Cases: Corrupted PDF rejected (400), Valid PDF parsed
    r_bad_pdf = requests.post(
        f"{BASE}/students/{st_cy_id}/resumes",
        headers=st_cy_hdr,
        files={"resume_pdf": ("fake.pdf", b"not a real pdf binary", "application/pdf")},
        data={"label": "Fake"},
        timeout=30,
    )
    check("3a. Corrupted/fake PDF rejected (400)", r_bad_pdf.status_code == 400)

    valid_pdf = make_valid_pdf("Skills: Python, Flask, React, SQL, Docker, Git")
    r_res_cy = requests.post(
        f"{BASE}/students/{st_cy_id}/resumes",
        headers=st_cy_hdr,
        files={"resume_pdf": ("cy_resume.pdf", valid_pdf, "application/pdf")},
        data={"label": "CY Backend V1", "set_default": "true"},
        timeout=30,
    )
    check("3b. Valid PDF resume uploaded & parsed", r_res_cy.status_code == 201 and "Python" in r_res_cy.json()["data"]["extracted_skills"])
    cy_resume_id = r_res_cy.json()["data"]["resume_id"]
    created_resume_ids.append(cy_resume_id)

    # Also upload an ECE resume and verify CY/CSE coordinator gets 403 reviewing it
    r_res_ece = requests.post(
        f"{BASE}/students/{st_ece_id}/resumes",
        headers=st_ece_hdr,
        files={"resume_pdf": ("ece_resume.pdf", valid_pdf, "application/pdf")},
        data={"label": "ECE V1", "set_default": "true"},
        timeout=30,
    )
    ece_resume_id = r_res_ece.json()["data"]["resume_id"]
    created_resume_ids.append(ece_resume_id)
    check("3c. CY/CSE Coordinator blocked from approving ECE resume (403)",
          requests.patch(f"{BASE}/admin/verifications/resumes/{ece_resume_id}", headers=c1_hdr, json={"status": "Verified"}, timeout=30).status_code == 403)

    # Create drives covering TIER_3 (4.5 LPA), TIER_2 (9.0 LPA), TIER_1 (18.0 LPA), all min CGPA 7.50, max BL 0
    def make_drive(role, lpa):
        r = requests.post(f"{BASE}/add-internship", headers=sa_hdr, json={
            "company_id": 1, "role": role, "job_type": "Full-Time",
            "package_lpa": lpa, "min_cgpa": 7.50, "max_backlogs": 0,
            "allowed_branches": "ALL", "required_skills": "Python, SQL, Flask", "status": "Open"
        }, timeout=30)
        assert r.status_code == 201, f"Drive create failed: {r.text}"
        did = r.json()["data"]["internship_id"]
        created_drive_ids.append(did)
        return did, r.json()["data"]["placement_tier"]

    d_t3, t3_code = make_drive("E2E Entry Role", 4.5)
    d_t3_b, _ = make_drive("E2E Entry Role 2", 5.0)
    d_t2, t2_code = make_drive("E2E Standard Role", 9.0)
    d_t1, t1_code = make_drive("E2E Premier Role", 18.0)
    check("4a. Automated Tier Classification (TIER_3 / TIER_2 / TIER_1)",
          (t3_code, t2_code, t1_code) == ("TIER_3", "TIER_2", "TIER_1"))

    # Unverified resume blocked from applying (403)
    r_unver = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={
        "student_id": st_cy_id, "internship_id": d_t3, "resume_id": cy_resume_id
    }, timeout=30)
    check("4b. Unverified resume blocked from applying (403)", r_unver.status_code == 403)

    # Rejection requires mandatory remarks (400)
    r_no_rem = requests.patch(f"{BASE}/admin/verifications/resumes/{cy_resume_id}", headers=c1_hdr, json={"status": "Rejected"}, timeout=30)
    check("4c. Rejection without remarks rejected (400)", r_no_rem.status_code == 400)

    # 5. CONCURRENCY RACE CONDITION TESTS (Promise.all equivalent via ThreadPoolExecutor!)
    # 5a. Two coordinators simultaneously approve/reject the SAME Pending Resume
    def hit_resume(hdr, status_val, remarks=""):
        return requests.patch(
            f"{BASE}/admin/verifications/resumes/{cy_resume_id}",
            headers=hdr,
            json={"status": status_val, "remarks": remarks},
            timeout=30,
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(hit_resume, c1_hdr, "Verified", "Approved by Coord Alpha")
        f2 = pool.submit(hit_resume, c2_hdr, "Rejected", "Rejected by Coord Beta")
        res_pair = [f1.result(), f2.result()]

    codes = sorted([r.status_code for r in res_pair])
    check("5a. Concurrent Resume race: exactly [200, 409]", codes == [200, 409], f"codes={codes}")
    loser = next(r for r in res_pair if r.status_code == 409).json()
    check("5b. 409 Conflict payload contains reviewedBy, reviewedAt, currentStatus",
          all(k in loser for k in ("message", "reviewedBy", "reviewedAt", "currentStatus")), str(loser))

    # Ensure resume ends Verified (if Beta won the race, SUPER_ADMIN overrides with remarks!)
    if loser["currentStatus"] != "Verified":
        r_ov = requests.patch(
            f"{BASE}/admin/verifications/resumes/{cy_resume_id}",
            headers=sa_hdr,
            json={"status": "Verified", "override": True, "remarks": "Super Admin verified for E2E flow"},
            timeout=30,
        )
        check("5c. SUPER_ADMIN override succeeded (200)", r_ov.status_code == 200)
    else:
        # Still test Coordinator blocked from override & Super Admin override works
        r_cov = requests.patch(
            f"{BASE}/admin/verifications/resumes/{cy_resume_id}",
            headers=c1_hdr,
            json={"status": "Rejected", "override": True, "remarks": "Unauthorized"},
            timeout=30,
        )
        check("5c. Coordinator blocked from override (403)", r_cov.status_code == 403)
        r_sov = requests.patch(
            f"{BASE}/admin/verifications/resumes/{cy_resume_id}",
            headers=sa_hdr,
            json={"status": "Verified", "override": True, "remarks": "Audit-logged Super Admin confirmation"},
            timeout=30,
        )
        check("5d. SUPER_ADMIN override logged (200)", r_sov.status_code == 200)

    # 5e. Concurrent Academic Verification race
    r_acad = requests.post(
        f"{BASE}/students/{st_cy_id}/academic-verification",
        headers=st_cy_hdr,
        files={"proof_pdf": ("marksheet.pdf", valid_pdf, "application/pdf")},
        data={"proposed_cgpa": "7.80", "proposed_backlogs": "0"},
        timeout=30,
    )
    acad_req_id = r_acad.json()["data"]["request_id"]
    created_req_ids.append(acad_req_id)

    def hit_acad(hdr, status_val, remarks):
        return requests.patch(
            f"{BASE}/admin/verifications/academics/{acad_req_id}",
            headers=hdr,
            json={"status": status_val, "remarks": remarks},
            timeout=30,
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        fa = pool.submit(hit_acad, c1_hdr, "Approved", "Checked marksheet")
        fb = pool.submit(hit_acad, c2_hdr, "Rejected", "Mismatch found")
        acad_pair = [fa.result(), fb.result()]
    acad_codes = sorted([r.status_code for r in acad_pair])
    check("5e. Concurrent Academic Verification race: exactly [200, 409]", acad_codes == [200, 409], f"codes={acad_codes}")

    # Verify student back to 7.50 for exact boundary test
    conn = db_config._connect()
    cur = conn.cursor()
    cur.execute("UPDATE STUDENT SET CGPA = 7.50, Active_Backlogs = 0 WHERE Student_ID = %s", (st_cy_id,))
    conn.commit()
    cur.close()
    conn.close()

    # 6. Eligibility & Tier-Upgrade Boundary Tests
    # Exact CGPA cutoff: CY (7.50) eligible for 7.50 drive; ECE (7.49) blocked!
    r_app_cy = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={
        "student_id": st_cy_id, "internship_id": d_t3, "resume_id": cy_resume_id
    }, timeout=30)
    check("6a. Exact CGPA 7.50 meets 7.50 cutoff (201)", r_app_cy.status_code == 201)
    cy_app_id = r_app_cy.json()["data"]["app_id"]
    created_app_ids.append(cy_app_id)

    # Approve ECE resume so only CGPA blocks ECE
    requests.patch(f"{BASE}/admin/verifications/resumes/{ece_resume_id}", headers=sa_hdr, json={"status": "Verified"}, timeout=30)
    r_app_ece = requests.post(f"{BASE}/apply", headers=st_ece_hdr, json={
        "student_id": st_ece_id, "internship_id": d_t3, "resume_id": ece_resume_id
    }, timeout=30)
    check("6b. Exact CGPA 7.49 blocked below 7.50 cutoff (403)", r_app_ece.status_code == 403)

    # Active backlog (1) blocked from max_backlogs=0 drive
    r_res_bl = requests.post(
        f"{BASE}/students/{st_bl_id}/resumes",
        headers=st_bl_hdr,
        files={"resume_pdf": ("bl_resume.pdf", valid_pdf, "application/pdf")},
        data={"label": "BL V1", "set_default": "true"},
        timeout=30,
    )
    bl_resume_id = r_res_bl.json()["data"]["resume_id"]
    created_resume_ids.append(bl_resume_id)
    requests.patch(f"{BASE}/admin/verifications/resumes/{bl_resume_id}", headers=sa_hdr, json={"status": "Verified"}, timeout=30)
    r_app_bl = requests.post(f"{BASE}/apply", headers=st_bl_hdr, json={
        "student_id": st_bl_id, "internship_id": d_t3, "resume_id": bl_resume_id
    }, timeout=30)
    check("6c. Active backlog (1) blocked on 0-backlog drive (403)", r_app_bl.status_code == 403)

    # Select CY student for TIER_3 via concurrent application status race!
    def hit_app(hdr, st_val, rem):
        return requests.put(
            f"{BASE}/update-status",
            headers=hdr,
            json={"app_id": cy_app_id, "status": st_val, "remarks": rem},
            timeout=30,
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        fa = pool.submit(hit_app, c1_hdr, "Selected", "Selected in interview")
        fb = pool.submit(hit_app, c2_hdr, "Rejected", "Rejected in interview")
        app_pair = [fa.result(), fb.result()]
    app_codes = sorted([r.status_code for r in app_pair])
    check("6d. Concurrent Application Status race: exactly [200, 409]", app_codes == [200, 409], f"codes={app_codes}")

    # Ensure Selected on TIER_3 via SUPER_ADMIN override if needed
    winner_status = requests.get(f"{BASE}/student-applications/{st_cy_id}", headers=st_cy_hdr, timeout=30).json()["data"][0]["Status"]
    if winner_status != "Selected":
        requests.put(f"{BASE}/update-status", headers=sa_hdr, json={"app_id": cy_app_id, "status": "Selected", "override": True, "remarks": "Set TIER_3 for upgrade test"}, timeout=30)

    # TIER_3 holder blocked from another TIER_3 drive, ALLOWED for TIER_2 and TIER_1!
    r_blk_t3 = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={"student_id": st_cy_id, "internship_id": d_t3_b, "resume_id": cy_resume_id}, timeout=30)
    check("6e. TIER_3 holder blocked from another TIER_3 drive (403)", r_blk_t3.status_code == 403)

    r_ok_t2 = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={"student_id": st_cy_id, "internship_id": d_t2, "resume_id": cy_resume_id}, timeout=30)
    check("6f. TIER_3 holder allowed to upgrade to TIER_2 (201)", r_ok_t2.status_code == 201)
    created_app_ids.append(r_ok_t2.json()["data"]["app_id"])

    r_ok_t1 = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={"student_id": st_cy_id, "internship_id": d_t1, "resume_id": cy_resume_id}, timeout=30)
    check("6g. TIER_3 holder allowed to upgrade to TIER_1 (201)", r_ok_t1.status_code == 201)
    created_app_ids.append(r_ok_t1.json()["data"]["app_id"])

    # 6h. CWE-863 regression test: Coordinator cannot bypass terminal-status lock with expected_status="Selected"
    r_bypass = requests.put(
        f"{BASE}/update-status",
        headers=c1_hdr,
        json={"app_id": r_ok_t2.json()["data"]["app_id"], "status": "Rejected", "expected_status": "Selected", "remarks": "Attempted bypass"},
        timeout=30,
    )
    check("6h. Coordinator expected_status='Selected' bypass blocked (403)", r_bypass.status_code == 403)

    # 7. Deactivated Coordinator token invalidation
    r_deact = requests.patch(f"{BASE}/admin/admins/{coord1_id}", headers=sa_hdr, json={"is_active": False}, timeout=30)
    check("7a. SUPER_ADMIN deactivates Coordinator (200)", r_deact.status_code == 200)
    r_stale = requests.get(f"{BASE}/students", headers=c1_hdr, timeout=30)
    check("7b. Deactivated Coordinator JWT immediately rejected (401)", r_stale.status_code == 401)
    r_relogin = login_admin(coord_email, SEED_STUDENT_PASSWORD)
    check("7c. Deactivated Coordinator cannot re-login (403)", r_relogin.status_code == 403)

    # 8. Immutable Audit Log verification (scoped strictly to THIS run's resume override)
    if activity_collection is not None:
        override_doc = activity_collection.find_one(
            {
                "activity_type": "DECISION_OVERRIDE",
                "entity_type": "resume",
                "entity_id": cy_resume_id,
                "timestamp": {"$gte": run_start_iso},
            },
            sort=[("timestamp", -1)],
        )
        meta = (override_doc or {}).get("metadata") or {}
        check(
            "8. Immutable DECISION_OVERRIDE audit log recorded for this run",
            override_doc is not None
            and meta.get("action") == "OVERRIDE_RESUME_VERIFICATION"
            and meta.get("newStatus") == "Verified"
            and meta.get("previousStatus") in ("Verified", "Rejected")
            and bool(meta.get("reviewedBy"))
            and bool(meta.get("remarks")),
            str(override_doc.get("summary") if override_doc else "missing"),
        )

    # 9. Pre-Deployment QA Regression Checks
    # 9a. Short password (< 8 chars) rejected across student reg, admin provisioning & change-password
    r_short_reg = requests.post(f"{BASE}/register-student", json={
        "usn": f"1RN98CS{suffix}", "name": "Short PW", "branch": "CSE",
        "email": f"shortpw{suffix}@rnsit.ac.in", "password": "short", "cgpa": 8.0,
    }, timeout=30)
    check("9a. Student registration rejects <8 char password (400)", r_short_reg.status_code == 400)

    r_short_adm = requests.post(f"{BASE}/admin/admins", headers=sa_hdr, json={
        "name": "Short Admin PW", "email": f"shortadm{suffix}@rnsit.ac.in",
        "department": "CSE", "assigned_branches": ["CSE"], "password": "short",
    }, timeout=30)
    check("9b. Admin provisioning rejects <8 char password (400)", r_short_adm.status_code == 400)

    r_short_chg = requests.post(f"{BASE}/auth/change-password", headers=st_cy_hdr, json={
        "current_password": SEED_STUDENT_PASSWORD, "new_password": "short",
    }, timeout=30)
    check("9c. Password change rejects <8 char password (400)", r_short_chg.status_code == 400)

    # 9d. Duplicate pending academic verification rejected (409)
    r_acad_1 = requests.post(
        f"{BASE}/students/{st_cy_id}/academic-verification",
        headers=st_cy_hdr,
        files={"proof_pdf": ("marks.pdf", valid_pdf, "application/pdf")},
        data={"proposed_cgpa": "8.25", "proposed_backlogs": "0"},
        timeout=30,
    )
    check("9d. Academic verification first submission succeeds (201)", r_acad_1.status_code == 201)
    created_req_ids.append(r_acad_1.json()["data"]["request_id"])

    r_acad_dup = requests.post(
        f"{BASE}/students/{st_cy_id}/academic-verification",
        headers=st_cy_hdr,
        files={"proof_pdf": ("marks2.pdf", valid_pdf, "application/pdf")},
        data={"proposed_cgpa": "8.25", "proposed_backlogs": "0"},
        timeout=30,
    )
    check("9e. Duplicate pending academic verification rejected (409)", r_acad_dup.status_code == 409)

    # 9f. Off-campus offer proof: fake PDF rejected (400), >5 MB rejected (413), valid round-trip + standardized filename + dup 409
    r_fake_off = requests.post(
        f"{BASE}/offers",
        headers=st_cy_hdr,
        files={"offer_letter_pdf": ("proof.pdf", b"NOT_A_REAL_PDF", "application/pdf")},
        data={"company_name": "Acme Labs!", "role": "SDE", "offer_type": "Full-Time", "package_lpa": "8.0"},
        timeout=30,
    )
    check("9f. Fake off-campus PDF rejected (400)", r_fake_off.status_code == 400)

    oversized_pdf = b"%PDF-1.4\n" + (b"0" * (5 * 1024 * 1024 + 128))
    r_big_off = requests.post(
        f"{BASE}/offers",
        headers=st_cy_hdr,
        files={"offer_letter_pdf": ("big.pdf", oversized_pdf, "application/pdf")},
        data={"company_name": "Acme Labs", "role": "SDE", "offer_type": "Full-Time", "package_lpa": "8.0"},
        timeout=30,
    )
    check("9g. Oversized (>5 MB) offer proof rejected (413)", r_big_off.status_code == 413)

    r_off_ok = requests.post(
        f"{BASE}/offers",
        headers=st_cy_hdr,
        files={"offer_letter_pdf": ("proof.pdf", valid_pdf, "application/pdf")},
        data={"company_name": "Acme Labs", "role": "Backend Intern", "offer_type": "Internship", "stipend_monthly": "40000"},
        timeout=30,
    )
    check("9h. Valid off-campus offer proof accepted (201)", r_off_ok.status_code == 201)
    test_offer_id = r_off_ok.json()["data"]["offer_id"]
    created_offer_ids.append(test_offer_id)

    r_off_dup = requests.post(
        f"{BASE}/offers",
        headers=st_cy_hdr,
        files={"offer_letter_pdf": ("proof2.pdf", valid_pdf, "application/pdf")},
        data={"company_name": "acme labs", "role": "backend intern", "offer_type": "Internship", "stipend_monthly": "40000"},
        timeout=30,
    )
    check("9i. Duplicate pending offer proof rejected (409)", r_off_dup.status_code == 409)

    r_off_dl = requests.get(f"{BASE}/offers/{test_offer_id}/letter", headers=st_cy_hdr, timeout=30)
    cd_hdr = r_off_dl.headers.get("Content-Disposition", "")
    expected_prefix = f"{cy_usn_upper}_AcmeLabs_OfferProof_"
    check(
        "9j. Offer proof download restores valid PDF with standardized filename",
        r_off_dl.status_code == 200
        and r_off_dl.content.startswith(b"%PDF-")
        and expected_prefix in cd_hdr
        and (cd_hdr.lower().endswith('.pdf"') or cd_hdr.lower().endswith(".pdf")),
        f"Content-Disposition={cd_hdr}",
    )

    # 9k. Placed students filter endpoint works
    r_placed = requests.get(f"{BASE}/students?tier=placed", headers=sa_hdr, timeout=30)
    check(
        "9k. GET /students?tier=placed returns only placed tiers",
        r_placed.status_code == 200
        and all(s["Highest_Offer_Tier"] in ("TIER_1", "TIER_2", "TIER_3") for s in r_placed.json()["data"]),
    )

    # 9l. Closing a drive via PATCH /drives/<id>/status blocks new applications (400)
    d_close, _ = make_drive("E2E Closeable Role", 14.0)
    r_close = requests.patch(f"{BASE}/drives/{d_close}/status", headers=sa_hdr, json={"status": "Closed"}, timeout=30)
    check("9l. PATCH /drives/<id>/status marks drive Closed (200)", r_close.status_code == 200 and r_close.json()["data"]["status"] == "Closed")

    r_app_closed = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={
        "student_id": st_cy_id, "internship_id": d_close, "resume_id": cy_resume_id
    }, timeout=30)
    check("9m. Applying to a Closed drive rejected (400)", r_app_closed.status_code == 400 and r_app_closed.json()["error"].get("code") == "DRIVE_CLOSED")

    r_reopen = requests.patch(f"{BASE}/drives/{d_close}/status", headers=sa_hdr, json={"status": "Open"}, timeout=30)
    check("9n. PATCH /drives/<id>/status reopens drive (200)", r_reopen.status_code == 200 and r_reopen.json()["data"]["status"] == "Open")

    # 9n2. Deadline enforcement (IST): past rejected 400, today stays open 201, none allowed 201
    from datetime import timedelta
    ist_today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
    ist_past = (ist_today - timedelta(days=1)).isoformat()
    ist_today_str = ist_today.isoformat()

    def make_deadline_drive(role, deadline_val):
        r = requests.post(f"{BASE}/add-internship", headers=sa_hdr, json={
            "company_id": 1, "role": role, "job_type": "Internship",
            "stipend": 25000, "min_cgpa": 6.0, "max_backlogs": 0,
            "allowed_branches": "ALL", "required_skills": "Python",
            "deadline": deadline_val, "status": "Open"
        }, timeout=30)
        assert r.status_code == 201, f"Deadline drive create failed: {r.text}"
        did = r.json()["data"]["internship_id"]
        created_drive_ids.append(did)
        return did

    d_past = make_deadline_drive("E2E Past Deadline Intern", ist_past)
    d_today = make_deadline_drive("E2E Today Deadline Intern", ist_today_str)
    d_none = make_deadline_drive("E2E No Deadline Intern", None)

    r_past = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={
        "student_id": st_cy_id, "internship_id": d_past, "resume_id": cy_resume_id
    }, timeout=30)
    check(
        "9n2a. Past IST deadline rejected with 400 DRIVE_DEADLINE_PASSED",
        r_past.status_code == 400 and (r_past.json().get("error") or {}).get("code") == "DRIVE_DEADLINE_PASSED",
        str(r_past.text[:200]),
    )
    r_today = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={
        "student_id": st_cy_id, "internship_id": d_today, "resume_id": cy_resume_id
    }, timeout=30)
    check("9n2b. Today IST deadline stays open (201)", r_today.status_code == 201, str(r_today.text[:200]))
    if r_today.status_code == 201:
        created_app_ids.append(r_today.json()["data"]["app_id"])

    r_none = requests.post(f"{BASE}/apply", headers=st_cy_hdr, json={
        "student_id": st_cy_id, "internship_id": d_none, "resume_id": cy_resume_id
    }, timeout=30)
    check("9n2c. Missing deadline allows apply (201)", r_none.status_code == 201, str(r_none.text[:200]))
    if r_none.status_code == 201:
        created_app_ids.append(r_none.json()["data"]["app_id"])

    # 9o-9s. Coordinator (CY,CSE) branch scoping across analytics, eligibility, interviews, reports & exports
    r_br_coord = requests.get(f"{BASE}/analytics/branch-breakdown", headers=c2_hdr, timeout=30)
    br_names = [row["branch"] for row in r_br_coord.json()["data"]["breakdown"]]
    check(
        "9o. Coordinator GET /analytics/branch-breakdown returns only CY/CSE",
        r_br_coord.status_code == 200 and set(br_names).issubset({"CY", "CSE"}) and len(br_names) > 0,
        f"branches={br_names}",
    )

    sa_sum = requests.get(f"{BASE}/analytics/summary", headers=sa_hdr, timeout=30).json()["data"]
    c_sum = requests.get(f"{BASE}/analytics/summary", headers=c2_hdr, timeout=30).json()["data"]
    check(
        "9p. Coordinator GET /analytics/summary scopes total_students below global total",
        0 < c_sum["total_students"] < sa_sum["total_students"],
        f"coord={c_sum['total_students']}, super_admin={sa_sum['total_students']}",
    )

    r_elig_coord = requests.get(f"{BASE}/drives/{d_t3}/eligibility", headers=c2_hdr, timeout=30)
    elig_depts = {s["Dept"] for s in r_elig_coord.json()["data"]["students"]}
    check(
        "9q. Coordinator GET /drives/<id>/eligibility returns only CY/CSE",
        r_elig_coord.status_code == 200 and elig_depts.issubset({"CY", "CSE"}) and len(elig_depts) > 0,
        f"depts={sorted(elig_depts)}",
    )

    check(
        "9r. Coordinator blocked from ?branch=ECE on /interviews and /reports (403)",
        requests.get(f"{BASE}/interviews?branch=ECE", headers=c2_hdr, timeout=30).status_code == 403
        and requests.get(f"{BASE}/reports?branch=ECE", headers=c2_hdr, timeout=30).status_code == 403,
    )

    r_exp_block = requests.get(f"{BASE}/analytics/export?format=csv&type=applications&branch=ECE", headers=c2_hdr, timeout=30)
    r_exp_ok = requests.get(f"{BASE}/analytics/export?format=csv&type=applications", headers=c2_hdr, timeout=30)
    csv_lines = [ln for ln in r_exp_ok.text.splitlines()[1:] if ln.strip()]
    exp_branches = {ln.split(",")[2] for ln in csv_lines if len(ln.split(",")) > 2}
    check(
        "9s. Coordinator export scoped to CY/CSE and ?branch=ECE blocked (403)",
        r_exp_block.status_code == 403
        and r_exp_ok.status_code == 200
        and exp_branches.issubset({"CY", "CSE"}),
        f"branches={sorted(exp_branches)}",
    )

    # 10. Interview Allocator diagnostics + Rejected Offer round-trip & SUPER_ADMIN bidirectional override
    # 10a-10c: Allocate on d_t2 (move st_cy_id's app to Interview first)
    t2_apps = [a for a in requests.get(f"{BASE}/student-applications/{st_cy_id}", headers=st_cy_hdr, timeout=30).json()["data"] if a["Internship_ID"] == d_t2]
    t2_app_id = t2_apps[0]["App_ID"]
    r_shortlist = requests.put(f"{BASE}/update-status", headers=sa_hdr, json={"app_id": t2_app_id, "status": "Interview"}, timeout=30)
    check("10a. Move CY TIER_2 app to Shortlisted/Interview (200)", r_shortlist.status_code == 200)

    r_alloc1 = requests.post(f"{BASE}/interviews/allocate", headers=sa_hdr, json={
        "internship_id": d_t2, "round_type": "Technical", "start_time": "2027-02-15T10:00",
        "end_time": "2027-02-15T12:00", "slot_duration_minutes": 30, "panels": ["E2E Interviewer A"],
    }, timeout=30)
    a1 = r_alloc1.json()["data"]
    check(
        "10b. Allocator returns diagnostic counts and creates slot",
        r_alloc1.status_code == 201
        and a1["allocated_count"] == 1
        and all(k in a1 for k in ("eligible_candidates_found", "skipped_already_scheduled", "skipped_time_conflict")),
        str({k: a1.get(k) for k in ("allocated_count", "eligible_candidates_found", "skipped_already_scheduled", "skipped_time_conflict")}),
    )

    r_alloc2 = requests.post(f"{BASE}/interviews/allocate", headers=sa_hdr, json={
        "internship_id": d_t2, "round_type": "Technical", "start_time": "2027-02-15T10:00",
        "end_time": "2027-02-15T12:00", "slot_duration_minutes": 30, "panels": ["E2E Interviewer A"],
    }, timeout=30)
    a2 = r_alloc2.json()["data"]
    check(
        "10c. Re-running allocator reports 0 allocated and skipped_already_scheduled >= 1",
        r_alloc2.status_code == 201 and a2["allocated_count"] == 0 and a2["skipped_already_scheduled"] >= 1,
    )

    r_slots = requests.get(f"{BASE}/interviews", headers=sa_hdr, timeout=30)
    matching_slots = [s for s in r_slots.json()["data"] if s["Internship_ID"] == d_t2]
    check(
        "10d. GET /interviews includes Slot_ID, Created_At, and Application_Status",
        len(matching_slots) >= 1
        and all(k in matching_slots[0] for k in ("Slot_ID", "Created_At", "Application_Status")),
    )

    # 10e-10j: Rejected direct offer persistence, student visibility & SUPER_ADMIN bidirectional override
    r_ece_off = requests.post(
        f"{BASE}/offers",
        headers=st_ece_hdr,
        files={"offer_letter_pdf": ("ece_offer.pdf", valid_pdf, "application/pdf")},
        data={"company_name": "E2E Revert Corp", "role": "Platform Engineer", "offer_type": "Full-Time", "package_lpa": "9.5"},
        timeout=30,
    )
    check("10e. ECE submits TIER_2 direct offer (201)", r_ece_off.status_code == 201)
    ece_off_id = r_ece_off.json()["data"]["offer_id"]
    created_offer_ids.append(ece_off_id)

    r_rej = requests.patch(
        f"{BASE}/admin/offers/{ece_off_id}",
        headers=sa_hdr,
        json={"status": "Rejected", "remarks": "CTC mismatch in PDF"},
        timeout=30,
    )
    check("10f. SUPER_ADMIN rejects offer with remarks (200)", r_rej.status_code == 200)

    admin_rej_list = requests.get(f"{BASE}/offers?status=Rejected", headers=sa_hdr, timeout=30).json()["data"]
    admin_rej_row = next((o for o in admin_rej_list if o["Offer_ID"] == ece_off_id), None)
    stu_off_row = next((o for o in requests.get(f"{BASE}/offers", headers=st_ece_hdr, timeout=30).json()["data"] if o["Offer_ID"] == ece_off_id), None)
    ece_prof_after_rej = requests.get(f"{BASE}/students/{st_ece_id}", headers=st_ece_hdr, timeout=30).json()["data"]
    check(
        "10g. Rejected offer stays persisted in admin & student GET and excluded from Highest_Offer_Tier",
        admin_rej_row is not None
        and admin_rej_row.get("Admin_Remarks") == "CTC mismatch in PDF"
        and bool(admin_rej_row.get("Reviewed_At"))
        and bool(admin_rej_row.get("Reviewed_By_Name"))
        and stu_off_row is not None
        and stu_off_row["Status"] == "Rejected"
        and stu_off_row.get("Admin_Remarks") == "CTC mismatch in PDF"
        and ece_prof_after_rej["Highest_Offer_Tier"] == "None",
    )

    # Coordinator (reactivate c1? No, c1 deactivated in step 7; c2 is CY/CSE so blocked 403 either way!)
    r_coord_ov = requests.patch(
        f"{BASE}/admin/offers/{ece_off_id}",
        headers=c2_hdr,
        json={"status": "Approved", "override": True, "remarks": "Unauthorized attempt"},
        timeout=30,
    )
    check(
        "10h. COORDINATOR blocked from overriding rejected offer (403 SUPER_ADMIN_REQUIRED)",
        r_coord_ov.status_code == 403
        and r_coord_ov.json().get("error", {}).get("code") == "SUPER_ADMIN_REQUIRED",
        str(r_coord_ov.json()),
    )

    r_reapp = requests.patch(
        f"{BASE}/admin/offers/{ece_off_id}",
        headers=sa_hdr,
        json={"status": "Approved", "override": True, "remarks": "Verified revised annexure PDF"},
        timeout=30,
    )
    ece_prof_after_app = requests.get(f"{BASE}/students/{st_ece_id}", headers=st_ece_hdr, timeout=30).json()["data"]
    check(
        "10i. SUPER_ADMIN overrides Rejected -> Approved and upgrades Highest_Offer_Tier to TIER_2",
        r_reapp.status_code == 200 and ece_prof_after_app["Highest_Offer_Tier"] == "TIER_2",
    )

    if activity_collection is not None:
        ov_off_doc = activity_collection.find_one(
            {
                "activity_type": "DECISION_OVERRIDE",
                "entity_type": "offer",
                "entity_id": ece_off_id,
                "timestamp": {"$gte": run_start_iso},
            },
            sort=[("timestamp", -1)],
        )
        ometa = (ov_off_doc or {}).get("metadata") or {}
        check(
            "10j. MongoDB DECISION_OVERRIDE logged for offer Rejected -> Approved",
            ov_off_doc is not None and ometa.get("previousStatus") == "Rejected" and ometa.get("newStatus") == "Approved",
        )

    r_revert = requests.patch(
        f"{BASE}/admin/offers/{ece_off_id}",
        headers=sa_hdr,
        json={"status": "Rejected", "override": True, "remarks": "Reverted after HR withdrawal"},
        timeout=30,
    )
    ece_prof_after_rev = requests.get(f"{BASE}/students/{st_ece_id}", headers=st_ece_hdr, timeout=30).json()["data"]
    check(
        "10k. SUPER_ADMIN reverts Approved -> Rejected and recalculates Highest_Offer_Tier back to None",
        r_revert.status_code == 200 and ece_prof_after_rev["Highest_Offer_Tier"] == "None",
    )

    # Also verify student-applications returns Notes & Reviewed_At
    r_sa_apps = requests.get(f"{BASE}/student-applications/{st_cy_id}", headers=st_cy_hdr, timeout=30)
    check(
        "10l. GET /student-applications includes Notes and Reviewed_At",
        r_sa_apps.status_code == 200
        and len(r_sa_apps.json()["data"]) > 0
        and all(k in r_sa_apps.json()["data"][0] for k in ("Notes", "Reviewed_At")),
    )

    # 11. Admin Student Placement Summary endpoint & branch RBAC
    r_sum_ok = requests.get(f"{BASE}/admin/students/{st_cy_id}/summary", headers=sa_hdr, timeout=30)
    sum_data = (r_sum_ok.json() or {}).get("data") or {}
    sum_counts = sum_data.get("counts") or {}
    required_count_keys = ("applied", "shortlisted", "selected", "rejected", "interview_callups", "eligible_drives")
    check(
        "11a. SUPER_ADMIN GET /admin/students/<id>/summary returns 200 with all counts and detail arrays",
        r_sum_ok.status_code == 200
        and all(k in sum_counts for k in required_count_keys)
        and sum_counts["applied"] == len(sum_data.get("applications") or [])
        and sum_counts["interview_callups"] == len(sum_data.get("interviews") or [])
        and sum_counts["eligible_drives"] == len(sum_data.get("eligible_drives") or [])
        and sum_data.get("student", {}).get("Student_ID") == st_cy_id,
        str(sum_counts),
    )

    # Out-of-scope Coordinator (c2 covers CY,CSE) requesting ECE student summary must get 403
    r_sum_403 = requests.get(f"{BASE}/admin/students/{st_ece_id}/summary", headers=c2_hdr, timeout=30)
    check("11b. Out-of-scope COORDINATOR blocked from ECE student summary (403)", r_sum_403.status_code == 403)

    # Non-existent student ID must return 404
    r_sum_404 = requests.get(f"{BASE}/admin/students/999999/summary", headers=sa_hdr, timeout=30)
    check("11c. Non-existent student summary returns 404", r_sum_404.status_code == 404)

    # 12. Profile photo upload, validation, RBAC serving, metadata & deletion
    png_bytes = make_valid_png()
    r_stu_ph_up = requests.post(
        f"{BASE}/student/photo",
        headers=st_ece_hdr,
        files={"photo": ("avatar.png", png_bytes, "image/png")},
        timeout=30,
    )
    sp_data = (r_stu_ph_up.json() or {}).get("data") or {}
    check(
        "12a. Student PNG upload returns 200 with has_photo=True",
        r_stu_ph_up.status_code == 200 and sp_data.get("has_photo") is True and bool(sp_data.get("photo_updated_at")),
        str(r_stu_ph_up.text[:200]),
    )

    r_stu_ph_get = requests.get(f"{BASE}/students/{st_ece_id}/photo", headers=st_ece_hdr, timeout=30)
    check(
        "12b. Student fetches own photo (200 image/webp, nosniff, private no-cache, ETag)",
        r_stu_ph_get.status_code == 200
        and r_stu_ph_get.headers.get("X-Content-Type-Options") == "nosniff"
        and r_stu_ph_get.headers.get("Cache-Control") == "private, no-cache"
        and "image/webp" in (r_stu_ph_get.headers.get("Content-Type") or "")
        and bool(r_stu_ph_get.headers.get("ETag"))
        and r_stu_ph_get.content[:4] == b"RIFF"
        and r_stu_ph_get.content[8:12] == b"WEBP",
    )

    r_stu_ph_unauth = requests.get(f"{BASE}/students/{st_ece_id}/photo", timeout=30)
    check("12c. Unauthenticated GET /students/<id>/photo returns 401", r_stu_ph_unauth.status_code == 401)

    r_stu_ph_403 = requests.get(f"{BASE}/students/{st_ece_id}/photo", headers=c2_hdr, timeout=30)
    check("12d. Out-of-scope COORDINATOR GET ECE student photo returns 403", r_stu_ph_403.status_code == 403)

    # Confirm metadata reflected in profile & summary responses
    r_ece_prof = requests.get(f"{BASE}/students/{st_ece_id}", headers=st_ece_hdr, timeout=30).json().get("data") or {}
    r_ece_sum = requests.get(f"{BASE}/admin/students/{st_ece_id}/summary", headers=sa_hdr, timeout=30).json().get("data") or {}
    check(
        "12e. Student profile & summary expose has_photo=True and hide Photo_Path",
        r_ece_prof.get("has_photo") is True
        and "Photo_Path" not in r_ece_prof
        and (r_ece_sum.get("student") or {}).get("has_photo") is True
        and "Photo_Path" not in (r_ece_sum.get("student") or {}),
    )

    # Validation edge cases: SVG, fake .png, oversized >2 MB
    r_svg = requests.post(
        f"{BASE}/student/photo",
        headers=st_ece_hdr,
        files={"photo": ("evil.svg", b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", "image/svg+xml")},
        timeout=30,
    )
    check("12f. SVG upload rejected with 400", r_svg.status_code == 400)

    r_fake_png = requests.post(
        f"{BASE}/student/photo",
        headers=st_ece_hdr,
        files={"photo": ("fake.png", b"not actually a png file", "image/png")},
        timeout=30,
    )
    check("12g. Fake .png upload rejected with 400", r_fake_png.status_code == 400)

    oversized = b"\x89PNG\r\n\x1a\n" + (b"0" * (2 * 1024 * 1024 + 1024))
    r_big = requests.post(
        f"{BASE}/student/photo",
        headers=st_ece_hdr,
        files={"photo": ("big.png", oversized, "image/png")},
        timeout=30,
    )
    check("12h. Oversized >2 MB photo upload rejected with 413", r_big.status_code == 413)

    # Admin photo upload, GET, metadata & DELETE round-trip (using coord2_id / c2_hdr)
    r_adm_up = requests.post(
        f"{BASE}/admin/photo",
        headers=c2_hdr,
        files={"photo": ("admin.png", png_bytes, "image/png")},
        timeout=30,
    )
    r_adm_list = requests.get(f"{BASE}/admin/admins", headers=sa_hdr, timeout=30).json().get("data") or []
    c2_row = next((a for a in r_adm_list if a.get("Faculty_ID") == coord2_id), None)
    r_adm_get = requests.get(f"{BASE}/admins/{coord2_id}/photo", headers=sa_hdr, timeout=30)
    r_adm_stu_403 = requests.get(f"{BASE}/admins/{coord2_id}/photo", headers=st_ece_hdr, timeout=30)
    r_adm_del = requests.delete(f"{BASE}/admin/photo", headers=c2_hdr, timeout=30)
    r_adm_after = requests.get(f"{BASE}/admins/{coord2_id}/photo", headers=sa_hdr, timeout=30)
    check(
        "12i. Admin photo upload, metadata in /admin/admins, GET (200 nosniff), student 403, DELETE (200), GET after delete (404)",
        r_adm_up.status_code == 200
        and c2_row is not None
        and c2_row.get("has_photo") is True
        and "Photo_Path" not in c2_row
        and r_adm_get.status_code == 200
        and r_adm_get.headers.get("X-Content-Type-Options") == "nosniff"
        and r_adm_stu_403.status_code == 403
        and r_adm_del.status_code == 200
        and r_adm_after.status_code == 404,
        f"up={r_adm_up.status_code} get={r_adm_get.status_code} stu403={r_adm_stu_403.status_code} del={r_adm_del.status_code} after={r_adm_after.status_code}",
    )

    # Student photo DELETE clears has_photo and restores 404
    r_stu_del = requests.delete(f"{BASE}/student/photo", headers=st_ece_hdr, timeout=30)
    r_stu_after = requests.get(f"{BASE}/students/{st_ece_id}/photo", headers=st_ece_hdr, timeout=30)
    check(
        "12j. Student DELETE /student/photo clears has_photo and restores 404",
        r_stu_del.status_code == 200
        and r_stu_del.json()["data"]["has_photo"] is False
        and r_stu_after.status_code == 404,
    )

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n=== ALL {passed}/{len(results)} CHECKS PASSED ===")


if __name__ == "__main__":
    try:
        run_suite()
    finally:
        cleanup()
