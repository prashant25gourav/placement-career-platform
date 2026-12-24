"""Standardized RNSIT PDF Resume Generator (services/resume_generator.py).

Generates a clean, institutional, ATS-friendly single-page PDF resume using
`reportlab` strictly from a student's verified profile and skills.
"""

import io
from datetime import datetime
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


NAVY = colors.HexColor("#1B365D")
SLATE = colors.HexColor("#475569")
TEXT = colors.HexColor("#111827")
BORDER = colors.HexColor("#DDE2E9")
SUBTLE = colors.HexColor("#EEF2F6")


def _safe_text(val, fallback="—"):
    cleaned = str(val).strip() if val is not None else ""
    return cleaned if cleaned else fallback


def generate_standardized_resume_pdf(student, skills_list=None, offers=None):
    """Build a standardized RNSIT PDF resume and return the raw PDF bytes.

    Args:
        student (dict): Row from `STUDENT` table with verified CGPA/backlogs.
        skills_list (list[str] | None): Optional pre-merged skill list.
        offers (list[dict] | None): Optional approved offers/internships to list.
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Resume - {_safe_text(student.get('Name'))}",
    )

    base = getSampleStyleSheet()
    name_style = ParagraphStyle(
        "ResumeName",
        parent=base["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=19,
        textColor=NAVY,
        spaceAfter=2,
    )
    meta_style = ParagraphStyle(
        "ResumeMeta",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        textColor=SLATE,
        spaceAfter=2,
    )
    section_style = ParagraphStyle(
        "ResumeSection",
        parent=base["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=11,
        textColor=NAVY,
        spaceBefore=12,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        "ResumeBody",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=10,
        leading=14,
        textColor=TEXT,
    )
    footer_style = ParagraphStyle(
        "ResumeFooter",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=8,
        textColor=SLATE,
        spaceBefore=18,
    )

    story = []

    # Header Block
    story.append(Paragraph(_safe_text(student.get("Name")), name_style))
    story.append(
        Paragraph(
            f"RNS Institute of Technology (RNSIT) &nbsp;|&nbsp; USN: <b>{_safe_text(student.get('USN'))}</b> &nbsp;|&nbsp; "
            f"Branch: {_safe_text(student.get('Dept'))} &nbsp;|&nbsp; Batch: {_safe_text(student.get('Batch_Year'), '2026')}",
            meta_style,
        )
    )

    contact_parts = [_safe_text(student.get("Email"))]
    if student.get("Phone"):
        contact_parts.append(str(student["Phone"]))
    if student.get("GitHub_URL"):
        contact_parts.append(str(student["GitHub_URL"]))
    if student.get("LinkedIn_URL"):
        contact_parts.append(str(student["LinkedIn_URL"]))
    story.append(Paragraph(" &nbsp;|&nbsp; ".join(contact_parts), meta_style))
    story.append(Spacer(1, 6))
    story.append(HRFlowable(width="100%", thickness=1.2, color=NAVY, spaceAfter=8))

    # Profile Summary
    if student.get("Bio"):
        story.append(Paragraph("PROFILE SUMMARY", section_style))
        story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER, spaceAfter=5))
        story.append(Paragraph(_safe_text(student.get("Bio")), body_style))

    # Verified Academic Record
    story.append(Paragraph("VERIFIED ACADEMIC RECORD", section_style))
    story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER, spaceAfter=5))
    cgpa_str = f"{float(student['CGPA']):.2f} / 10.00" if student.get("CGPA") is not None else "Not Recorded"
    backlogs_str = str(int(student.get("Active_Backlogs") or 0))
    sem_str = str(student.get("Semester")) if student.get("Semester") else "—"

    acad_table = Table(
        [
            ["Institution", "Degree / Branch", "Semester", "Verified CGPA", "Active Backlogs"],
            ["RNSIT, Bengaluru", f"B.E. — {_safe_text(student.get('Dept'))}", sem_str, cgpa_str, backlogs_str],
        ],
        colWidths=[42 * mm, 42 * mm, 24 * mm, 33 * mm, 33 * mm],
    )
    acad_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), SUBTLE),
        ("TEXTCOLOR", (0, 0), (-1, 0), NAVY),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 8.5),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica"),
        ("FONTSIZE", (0, 1), (-1, 1), 9.5),
        ("TEXTCOLOR", (0, 1), (-1, 1), TEXT),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(acad_table)

    # Technical Skills
    story.append(Paragraph("TECHNICAL SKILLS", section_style))
    story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER, spaceAfter=5))
    final_skills = skills_list
    if final_skills is None:
        raw_skills = str(student.get("Skills") or "").split(",")
        final_skills = [s.strip() for s in raw_skills if s.strip()]
    if final_skills:
        story.append(Paragraph(", &nbsp;".join(final_skills), body_style))
    else:
        story.append(Paragraph("No skills listed yet.", body_style))

    # Verified Internships / Offers (if provided)
    if offers:
        story.append(Paragraph("VERIFIED INTERNSHIPS & OFFERS", section_style))
        story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER, spaceAfter=5))
        for off in offers:
            comp = _safe_text(off.get("Company_Name"))
            role = _safe_text(off.get("Role"))
            otype = _safe_text(off.get("Offer_Type"), "Placement")
            tier = _safe_text(off.get("Placement_Tier"), "")
            story.append(Paragraph(f"<b>{comp}</b> — {role} ({otype}, {tier})", body_style))

    # Verification Footer
    generated_at = datetime.now().strftime("%Y-%m-%d %H:%M")
    story.append(
        Paragraph(
            f"Generated by RNSIT Placement &amp; Career Intelligence Platform on {generated_at}. "
            f"Academic figures reflect TPO-verified records at generation time.",
            footer_style,
        )
    )

    doc.build(story)
    return buf.getvalue()
