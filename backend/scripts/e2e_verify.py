"""End-to-End API & Workflow Verification Suite (8 Critical Flows).

Runs against a live Flask server backed by real MySQL (`placement_platform`)
and MongoDB Atlas / local MongoDB.

Usage:
    python backend/scripts/e2e_verify.py
    # Optional custom target URL:
    E2E_BASE_URL=http://127.0.0.1:5000 python backend/scripts/e2e_verify.py
"""

import io
import os
import sys
import time
import urllib.error
import urllib.request
import json
from datetime import datetime, timedelta
from reportlab.pdfgen import canvas

BASE_URL = os.getenv("E2E_BASE_URL", "http://127.0.0.1:5000").rstrip("/")


def make_pdf_bytes(text_line):
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    c.drawString(72, 720, text_line)
    c.drawString(72, 700, "Skills: Python, Flask, SQL, Docker, REST API, React")
    c.save()
    return buf.getvalue()


def req_json(method, path, body=None, token=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{BASE_URL}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read()
            ctype = resp.headers.get("Content-Type", "")
            return resp.status, (json.loads(raw.decode("utf-8")) if "json" in ctype else raw), ctype
    except urllib.error.HTTPError as e:
        raw = e.read()
        ctype = e.headers.get("Content-Type", "")
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            payload = raw.decode("utf-8", errors="replace")
        return e.code, payload, ctype


def req_multipart(method, path, fields, files, token=None):
    boundary = f"----E2EBoundary{int(time.time() * 1000)}"
    chunks = []
    for key, val in fields.items():
        chunks.append(f"--{boundary}\r\n".encode())
        chunks.append(f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode())
        chunks.append(f"{val}\r\n".encode())
    for key, (filename, content, content_type) in files.items():
        chunks.append(f"--{boundary}\r\n".encode())
        chunks.append(
            f'Content-Disposition: form-data; name="{key}"; filename="{filename}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n".encode()
        )
        chunks.append(content)
        chunks.append(b"\r\n")
    chunks.append(f"--{boundary}--\r\n".encode())
    body = b"".join(chunks)

    headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{BASE_URL}{path}", data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read()
            return resp.status, json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw.decode("utf-8"))
        except Exception:
            return e.code, raw.decode("utf-8", errors="replace")


def main():
    results = []
    stamp = str(int(time.time()))[-6:]

    def record(name, passed, detail):
        results.append((name, passed, detail))
        status_lbl = "PASS" if passed else "FAIL"
        print(f"[{status_lbl}] {name}: {detail}")

    # Quick health check
    st, health, _ = req_json("GET", "/health")
    if st != 200 or not isinstance(health, dict) or health.get("data", {}).get("db_status") != "connected":
        print(f"[ABORT] Backend health check failed ({st}): {health}")
        sys.exit(2)
    print(f"[INFO] Health OK | DB={health['data']['db_name']} | Mongo={health['data']['mongo_connected']}")

    # ------------------------------------------------------------------
    # FLOW 1: Auth & RBAC
    # ------------------------------------------------------------------
    try:
        s1, stu_login, _ = req_json("POST", "/login-student", {"email": "rahul.sharma@rnsit.ac.in", "password": "password123"})
        assert s1 == 200, stu_login
        stu_token = stu_login["data"]["token"]
        stu_id = stu_login["data"]["student"]["Student_ID"]

        s2, adm_login, _ = req_json("POST", "/login-faculty", {"email": "ramesh.kumar@rnsit.ac.in", "password": "admin123"})
        assert s2 == 200, adm_login
        adm_token = adm_login["data"]["token"]

        s_block1, _, _ = req_json("GET", "/admin/verifications/academics", token=stu_token)
        s_block2, _, _ = req_json("GET", "/admin/audit-feed", token=stu_token)
        s_block3, _, _ = req_json("GET", "/analytics/summary", token=stu_token)
        assert (s_block1, s_block2, s_block3) == (403, 403, 403), (s_block1, s_block2, s_block3)

        # Password change + restore
        sc1, _, _ = req_json("POST", "/auth/change-password", {"current_password": "password123", "new_password": "password456"}, token=stu_token)
        assert sc1 == 200
        sc2, _, _ = req_json("POST", "/auth/change-password", {"current_password": "password456", "new_password": "password123"}, token=stu_token)
        assert sc2 == 200

        record("1. Auth & RBAC", True, "Student/Admin logins OK, student blocked 403 on /admin/*, password changed & restored")
    except Exception as ex:
        record("1. Auth & RBAC", False, str(ex))
        sys.exit(1)

    # Create a dedicated clean test student for destructive flows (Flows 2-5)
    test_email = f"e2e_{stamp}@rnsit.ac.in"
    test_usn = f"1RN24CS{stamp[-3:]}"
    sr, reg_res, _ = req_json("POST", "/register-student", {
        "usn": test_usn, "name": f"E2E Student {stamp}", "dept": "CSE",
        "semester": 6, "batch_year": 2026, "email": test_email, "phone": "9000000001",
        "cgpa": 8.40, "active_backlogs": 0, "skills": "Python, SQL", "password": "password123",
    })
    assert sr == 201, reg_res
    e2e_id = reg_res["data"]["student_id"]
    _, e2e_login, _ = req_json("POST", "/login-student", {"email": test_email, "password": "password123"})
    e2e_token = e2e_login["data"]["token"]

    # ------------------------------------------------------------------
    # FLOW 2: Anti-Fraud Academic Verification Gate
    # ------------------------------------------------------------------
    try:
        # First upload & verify a resume so we can confirm approval flags it outdated!
        pdf1 = make_pdf_bytes(f"Initial Resume for {test_usn}")
        su, up_r1 = req_multipart(
            "POST", f"/students/{e2e_id}/resumes",
            {"label": f"E2E V1 {stamp}", "set_default": "true"},
            {"resume_pdf": ("resume_v1.pdf", pdf1, "application/pdf")},
            token=e2e_token,
        )
        assert su == 201, up_r1
        r1_id = up_r1["data"]["resume_id"]
        req_json("PATCH", f"/admin/verifications/resumes/{r1_id}", {"status": "Verified", "remarks": "OK"}, token=adm_token)

        # Attempt direct CGPA edit -> MUST return 403
        s_tamper, tamper_body, _ = req_json("PUT", f"/students/{e2e_id}", {"cgpa": 9.95}, token=e2e_token)
        assert s_tamper == 403, tamper_body

        # Submit academic verification request
        proof_pdf = make_pdf_bytes(f"Official Sem 6 Marksheet {test_usn} CGPA 8.95")
        sa, acad_sub = req_multipart(
            "POST", f"/students/{e2e_id}/academic-verification",
            {"proposed_cgpa": "8.95", "proposed_backlogs": "0"},
            {"proof_pdf": ("marksheet.pdf", proof_pdf, "application/pdf")},
            token=e2e_token,
        )
        assert sa == 201, acad_sub
        req_id = acad_sub["data"]["request_id"]

        # Admin approves
        sp, acad_apr, _ = req_json(
            "PATCH", f"/admin/verifications/academics/{req_id}",
            {"status": "Approved", "remarks": "Verified marksheet"}, token=adm_token,
        )
        assert sp == 200, acad_apr

        # Verify STUDENT.CGPA updated, prior resume flagged outdated, notification created
        _, prof, _ = req_json("GET", f"/students/{e2e_id}", token=e2e_token)
        assert abs(float(prof["data"]["CGPA"]) - 8.95) < 0.01
        _, res_list, _ = req_json("GET", f"/students/{e2e_id}/resumes", token=e2e_token)
        r1_after = [x for x in res_list["data"] if x["Resume_ID"] == r1_id][0]
        assert r1_after["is_outdated"] is True, r1_after
        _, notifs, _ = req_json("GET", "/notifications", token=e2e_token)
        assert any(n["Category"] == "Verification" for n in notifs["data"]["notifications"])

        record("2. Anti-Fraud Academic Gate", True, "Direct edit 403, approval updated CGPA 8.40->8.95, old resume outdated=True, notification sent")
    except Exception as ex:
        record("2. Anti-Fraud Academic Gate", False, str(ex))

    # ------------------------------------------------------------------
    # FLOW 3: Multi-Resume Vault & Generator
    # ------------------------------------------------------------------
    try:
        # Pick an existing open drive for unverified resume test
        _, drives_res, _ = req_json("GET", "/internships")
        first_drive_id = drives_res["data"][0]["Internship_ID"]

        # Upload a pending resume
        pend_pdf = make_pdf_bytes(f"Pending Resume {test_usn}")
        sp_up, pend_res = req_multipart(
            "POST", f"/students/{e2e_id}/resumes",
            {"label": f"Pending V2 {stamp}", "set_default": "false"},
            {"resume_pdf": ("pending_v2.pdf", pend_pdf, "application/pdf")},
            token=e2e_token,
        )
        assert sp_up == 201 and pend_res["data"]["verification_status"] == "Pending"
        pend_id = pend_res["data"]["resume_id"]

        # Apply using pending resume -> MUST return 403
        s_unver, unver_body, _ = req_json(
            "POST", "/apply",
            {"student_id": e2e_id, "internship_id": first_drive_id, "resume_id": pend_id},
            token=e2e_token,
        )
        assert s_unver == 403, (s_unver, unver_body)

        # Admin verifies it
        sv, _, _ = req_json("PATCH", f"/admin/verifications/resumes/{pend_id}", {"status": "Verified", "remarks": "Checked"}, token=adm_token)
        assert sv == 200

        # 1-Click standardized PDF generator
        sg, gen_res, _ = req_json("POST", f"/students/{e2e_id}/resumes/generate", {"label": f"RNSIT Gen {stamp}", "set_default": True}, token=e2e_token)
        assert sg == 201 and gen_res["data"]["verification_status"] == "Verified", gen_res
        gen_id = gen_res["data"]["resume_id"]
        sd, raw_pdf, _ = req_json("GET", f"/students/{e2e_id}/resumes/{gen_id}/download", token=e2e_token)
        assert sd == 200 and isinstance(raw_pdf, bytes) and raw_pdf.startswith(b"%PDF")

        record("3. Multi-Resume Vault & Generator", True, f"Pending apply 403, admin verified, generated PDF {len(raw_pdf)} bytes")
    except Exception as ex:
        record("3. Multi-Resume Vault & Generator", False, str(ex))

    # ------------------------------------------------------------------
    # FLOW 4: Eligibility, Tier Policy & Duplicate Blocker
    # ------------------------------------------------------------------
    try:
        # Create dedicated drives: Standard (4.5 LPA), Dream (9.0 LPA), High-CGPA (9.9 CGPA)
        _, s_drv, _ = req_json("POST", "/add-internship", {
            "company_id": 7, "role": f"E2E Standard {stamp}", "job_type": "Full-Time",
            "package_lpa": 4.5, "min_cgpa": 6.0, "max_backlogs": 0, "allowed_branches": "ALL",
            "required_skills": "Python, SQL, Docker", "status": "Open",
        }, token=adm_token)
        std_drive_id = s_drv["data"]["internship_id"]

        _, d_drv, _ = req_json("POST", "/add-internship", {
            "company_id": 4, "role": f"E2E Dream {stamp}", "job_type": "Full-Time",
            "package_lpa": 9.0, "min_cgpa": 7.0, "max_backlogs": 0, "allowed_branches": "CSE,CY",
            "required_skills": "Python, Flask, SQL, Docker", "status": "Open",
        }, token=adm_token)
        dream_drive_id = d_drv["data"]["internship_id"]

        _, hi_drv, _ = req_json("POST", "/add-internship", {
            "company_id": 1, "role": f"E2E Ultra {stamp}", "job_type": "Full-Time",
            "package_lpa": 22.0, "min_cgpa": 9.9, "max_backlogs": 0, "allowed_branches": "CSE",
            "required_skills": "Python, Kubernetes", "status": "Open",
        }, token=adm_token)
        hi_drive_id = hi_drv["data"]["internship_id"]

        # Eligible apply -> 201
        sa1, ap1, _ = req_json("POST", "/apply", {"student_id": e2e_id, "internship_id": std_drive_id}, token=e2e_token)
        assert sa1 == 201, ap1
        app_std_id = ap1["data"]["app_id"]

        # Duplicate apply -> 409
        sa2, ap2, _ = req_json("POST", "/apply", {"student_id": e2e_id, "internship_id": std_drive_id}, token=e2e_token)
        assert sa2 == 409 and ap2["error"]["code"] == "DUPLICATE_BLOCKED", (sa2, ap2)

        # Below CGPA apply -> 403
        sa3, ap3, _ = req_json("POST", "/apply", {"student_id": e2e_id, "internship_id": hi_drive_id}, token=e2e_token)
        assert sa3 == 403, (sa3, ap3)

        # Ananya holds Standard tier -> blocked from Standard drive with TIER_POLICY_BLOCKED
        _, ana_login, _ = req_json("POST", "/login-student", {"email": "ananya.singh@rnsit.ac.in", "password": "password123"})
        ana_token = ana_login["data"]["token"]
        ana_id = ana_login["data"]["student"]["Student_ID"]
        sa4, ap4, _ = req_json("POST", "/apply", {"student_id": ana_id, "internship_id": std_drive_id}, token=ana_token)
        assert sa4 == 403 and ap4["error"]["code"] == "TIER_POLICY_BLOCKED", (sa4, ap4)

        record("4. Eligibility, Tier & Duplicate", True, "Apply 201, Duplicate 409, CGPA 403, Tier policy 403")
    except Exception as ex:
        record("4. Eligibility, Tier & Duplicate", False, str(ex))
        std_drive_id = None
        dream_drive_id = None
        app_std_id = None

    # ------------------------------------------------------------------
    # FLOW 5: Direct / Off-Campus Offer Upgrade
    # ------------------------------------------------------------------
    try:
        offer_pdf = make_pdf_bytes(f"Direct Dream Offer Letter for {test_usn}")
        so, off_sub = req_multipart(
            "POST", "/offers",
            {"company_name": "E2E Corp", "role": "SDE", "offer_type": "Full-Time", "package_lpa": "8.5"},
            {"offer_letter_pdf": ("offer.pdf", offer_pdf, "application/pdf")},
            token=e2e_token,
        )
        assert so == 201 and off_sub["data"]["placement_tier"] == "Dream", off_sub
        offer_id = off_sub["data"]["offer_id"]

        s_apr, _, _ = req_json("PATCH", f"/admin/offers/{offer_id}", {"status": "Approved", "remarks": "Verified"}, token=adm_token)
        assert s_apr == 200

        _, prof_after, _ = req_json("GET", f"/students/{e2e_id}", token=e2e_token)
        assert prof_after["data"]["Highest_Offer_Tier"] == "Dream", prof_after["data"]

        _, elig_after, _ = req_json("GET", f"/students/{e2e_id}/eligibility", token=e2e_token)
        if std_drive_id and dream_drive_id:
            std_row = [x for x in elig_after["data"] if x["Internship_ID"] == std_drive_id][0]
            drm_row = [x for x in elig_after["data"] if x["Internship_ID"] == dream_drive_id][0]
            assert std_row["Is_Eligible"] is False and drm_row["Is_Eligible"] is False

        record("5. Direct Offer Tier Upgrade", True, "Approved Dream offer upgraded Highest_Offer_Tier='Dream', Standard & Dream drives flipped ineligible")
    except Exception as ex:
        record("5. Direct Offer Tier Upgrade", False, str(ex))

    # ------------------------------------------------------------------
    # FLOW 6: Interview Slot Allocator (with end_time overflow guard)
    # ------------------------------------------------------------------
    try:
        # Use a dedicated drive with 3 shortlisted candidates and capacity for 2 (10:00-11:00, 30m, 1 panel)
        _, al_drv, _ = req_json("POST", "/add-internship", {
            "company_id": 6, "role": f"E2E Alloc {stamp}", "job_type": "Internship",
            "stipend": 30000, "min_cgpa": 6.0, "max_backlogs": 2, "allowed_branches": "ALL",
            "required_skills": "Python, SQL", "status": "Open",
        }, token=adm_token)
        alloc_drive_id = al_drv["data"]["internship_id"]

        alloc_students = []
        for idx, nm in enumerate(["A", "B", "C"], 1):
            em = f"e2e_al_{idx}_{stamp}@rnsit.ac.in"
            usn = f"1RN24CY{idx}{stamp[-2:]}"
            _, rr, _ = req_json("POST", "/register-student", {
                "usn": usn, "name": f"Alloc {nm} {stamp}", "dept": "CSE",
                "semester": 6, "batch_year": 2026, "email": em, "cgpa": 8.0 + idx * 0.2,
                "active_backlogs": 0, "skills": "Python, SQL", "password": "password123",
            })
            sid = rr["data"]["student_id"]
            _, lg, _ = req_json("POST", "/login-student", {"email": em, "password": "password123"})
            tok = lg["data"]["token"]
            _, gres, _ = req_json("POST", f"/students/{sid}/resumes/generate", {"set_default": True}, token=tok)
            assert gres.get("data", {}).get("resume_id"), gres
            _, apr, _ = req_json("POST", "/apply", {"student_id": sid, "internship_id": alloc_drive_id}, token=tok)
            aid = apr["data"]["app_id"]
            req_json("PUT", "/update-status", {"app_id": aid, "status": "Interview"}, token=adm_token)
            alloc_students.append((sid, tok))

        slot_date = (datetime.now() + timedelta(days=5)).strftime("%Y-%m-%d")
        panel_name = f"Panel E2E-{stamp}"
        s_alloc, alloc_res, _ = req_json("POST", "/interviews/allocate", {
            "internship_id": alloc_drive_id,
            "round_type": "Technical",
            "start_time": f"{slot_date}T10:00",
            "end_time": "11:00",
            "slot_duration_minutes": 30,
            "panels": [panel_name],
            "location_or_link": "Seminar Hall 1",
        }, token=adm_token)
        assert s_alloc == 201, alloc_res
        d_al = alloc_res["data"]
        assert d_al["allocated_count"] == 2 and d_al["unallocated_overflow_count"] == 1, d_al

        # Confirm slots appear for both admin and an allocated student
        _, adm_slots, _ = req_json("GET", f"/interviews?internship_id={alloc_drive_id}", token=adm_token)
        assert len(adm_slots["data"]) == 2
        first_alloc_sid = d_al["slots"][0]["student_id"]
        first_alloc_tok = [t for s, t in alloc_students if s == first_alloc_sid][0]
        _, stu_slots, _ = req_json("GET", "/interviews", token=first_alloc_tok)
        assert len(stu_slots["data"]) == 1

        record("6. Interview Slot Allocator", True, "2 slots allocated within 10:00-11:00, 1 overflow reported cleanly, visible to Admin & Student")
    except Exception as ex:
        record("6. Interview Slot Allocator", False, str(ex))
        alloc_drive_id = None

    # ------------------------------------------------------------------
    # FLOW 7: Analytics, Skill Radar, Funnel & Exports
    # ------------------------------------------------------------------
    try:
        s_b, b_res, _ = req_json("GET", "/analytics/branch-breakdown", token=adm_token)
        s_c, c_res, _ = req_json("GET", "/analytics/company-breakdown", token=adm_token)
        s_f, f_res, _ = req_json("GET", f"/analytics/funnel/{alloc_drive_id or 1}", token=adm_token)
        s_r, r_res, _ = req_json("GET", "/analytics/skill-radar", token=adm_token)
        s_csv, csv_raw, _ = req_json("GET", "/analytics/export?format=csv&type=applications", token=adm_token)
        s_pdf, pdf_raw, _ = req_json("GET", "/analytics/export?format=pdf&type=placements", token=adm_token)

        assert s_b == 200 and len(b_res["data"]["breakdown"]) > 0
        assert s_c == 200 and len(c_res["data"]["breakdown"]) > 0
        assert s_f == 200 and "eligible" in f_res["data"] and "selected" in f_res["data"]
        assert s_r == 200 and len(r_res["data"]) > 0
        assert s_csv == 200 and isinstance(csv_raw, bytes) and len(csv_raw) > 30
        assert s_pdf == 200 and isinstance(pdf_raw, bytes) and pdf_raw.startswith(b"%PDF")

        record("7. Analytics, Radar & Exports", True, f"All 6 endpoints 200 | CSV {len(csv_raw)}B | PDF {len(pdf_raw)}B | Radar {len(r_res['data'])} skills")
    except Exception as ex:
        record("7. Analytics, Radar & Exports", False, str(ex))

    # ------------------------------------------------------------------
    # FLOW 8: Audit Feed & Broadcasts
    # ------------------------------------------------------------------
    try:
        bc_title = f"E2E Broadcast {stamp}"
        sb, bc_res, _ = req_json("POST", "/admin/notifications/broadcast", {
            "title": bc_title, "message": "Automated E2E verification notice.", "target_branch": "ALL",
        }, token=adm_token)
        assert sb == 201, bc_res

        _, sn_res, _ = req_json("GET", "/notifications", token=e2e_token)
        assert any(n["Title"] == bc_title for n in sn_res["data"]["notifications"])

        sa, au_res, _ = req_json("GET", "/admin/audit-feed?limit=20", token=adm_token)
        assert sa == 200 and "events" in au_res["data"]
        ev_count = len(au_res["data"]["events"])
        if au_res["data"].get("mongo_connected"):
            assert ev_count > 0, "Mongo connected but audit feed is empty"
            sample = au_res["data"]["events"][0]
            assert all(k in sample for k in ("activity_type", "actor_role", "summary", "timestamp")), sample

        record("8. Audit Feed & Broadcasts", True, f"Broadcast delivered, audit feed 200 ({ev_count} events, mongo={au_res['data'].get('mongo_connected')})")
    except Exception as ex:
        record("8. Audit Feed & Broadcasts", False, str(ex))

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nSUMMARY: {passed}/{len(results)} flows passed.")
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
