"""Resume Parsing & Skill-Gap Analysis (services/resume_parser.py).

Extracts raw text from uploaded PDF resumes using `pypdf`, normalizes and
detects technical skills, and compares a candidate's skills against a
drive's `Required_Skills` to calculate:
  - match_score    : percentage (0.00 - 100.00)
  - matched_skills : required skills found on the resume/profile
  - missing_skills : required skills the candidate should build/highlight
"""

import io
import re
from pypdf import PdfReader
from mongo_config import log_automation_event

# Curated catalog mapping canonical skill names to regex-safe aliases.
# Easy to inspect and extend during interviews.
SKILL_ALIASES = {
    "Python": ["python"],
    "Java": ["java"],
    "JavaScript": ["javascript", "js"],
    "TypeScript": ["typescript", "ts"],
    "C": ["c language", "embedded c"],
    "C++": ["c++", "cpp"],
    "SQL": ["sql", "mysql", "postgresql", "sqlite", "oracle sql"],
    "MySQL": ["mysql"],
    "PostgreSQL": ["postgresql", "postgres"],
    "MongoDB": ["mongodb", "mongo"],
    "Flask": ["flask"],
    "Django": ["django"],
    "FastAPI": ["fastapi"],
    "Spring Boot": ["spring boot", "springboot"],
    "Node.js": ["node.js", "nodejs", "node js"],
    "Express": ["express.js", "expressjs", "express"],
    "React": ["react", "react.js", "reactjs"],
    "Angular": ["angular"],
    "HTML": ["html", "html5"],
    "CSS": ["css", "css3", "tailwind", "tailwindcss"],
    "REST API": ["rest api", "rest apis", "restful", "rest"],
    "Microservices": ["microservices", "microservice"],
    "Docker": ["docker", "containerization"],
    "Kubernetes": ["kubernetes", "k8s"],
    "AWS": ["aws", "amazon web services"],
    "Azure": ["azure", "microsoft azure"],
    "GCP": ["gcp", "google cloud"],
    "Linux": ["linux", "ubuntu", "unix"],
    "Git": ["git", "github", "gitlab"],
    "CI/CD": ["ci/cd", "cicd", "github actions", "jenkins"],
    "DevOps": ["devops"],
    "Machine Learning": ["machine learning", "ml", "scikit-learn", "sklearn"],
    "Deep Learning": ["deep learning", "dl", "neural network"],
    "NLP": ["nlp", "natural language processing"],
    "Computer Vision": ["computer vision", "opencv"],
    "TensorFlow": ["tensorflow"],
    "PyTorch": ["pytorch"],
    "Pandas": ["pandas"],
    "NumPy": ["numpy"],
    "Power BI": ["power bi", "powerbi"],
    "Tableau": ["tableau"],
    "Data Analytics": ["data analytics", "data analysis"],
    "Data Structures": ["data structures", "dsa"],
    "Algorithms": ["algorithms", "dsa"],
    "Selenium": ["selenium", "automation testing"],
    "IoT": ["iot", "internet of things"],
    "Embedded Systems": ["embedded systems", "embedded"],
    "VLSI": ["vlsi"],
    "Verilog": ["verilog"],
    "OpenCV": ["opencv"],
}


def _term_in_text(term, text_lower):
    """Word-boundary match that safely handles symbols like `C++`, `Node.js`, `CI/CD`."""
    pattern = r"(?<![a-zA-Z0-9])" + re.escape(term.lower()) + r"(?![a-zA-Z0-9])"
    return re.search(pattern, text_lower) is not None


def extract_text_from_pdf(file_bytes):
    """Extract concatenated text from all pages of a PDF byte buffer."""
    reader = PdfReader(io.BytesIO(file_bytes))
    chunks = []
    for page in reader.pages:
        page_text = page.extract_text() or ""
        if page_text.strip():
            chunks.append(page_text)
    return "\n".join(chunks)


def extract_skills_from_text(text, extra_skills=None):
    """Detect canonical skills present in raw text.

    `extra_skills` lets us also check custom skill tokens listed on a specific
    job description even if they aren't in SKILL_ALIASES yet.
    """
    if not text:
        return []

    text_lower = text.lower()
    found = set()

    for canonical, aliases in SKILL_ALIASES.items():
        if any(_term_in_text(alias, text_lower) for alias in aliases):
            found.add(canonical)

    # Also match standalone uppercase "C" only when formatted as a token (e.g. "C," or "C/")
    if re.search(r"(?<![a-zA-Z0-9+#])C(?![a-zA-Z0-9+#])", text):
        found.add("C")

    if extra_skills:
        for skill in extra_skills:
            cleaned = skill.strip()
            if cleaned and _term_in_text(cleaned, text_lower):
                found.add(cleaned)

    return sorted(found)


def parse_skill_list(skills_str):
    """Split a comma-separated skill string into a clean ordered list without duplicates."""
    if not skills_str:
        return []
    seen = set()
    result = []
    for token in str(skills_str).split(","):
        cleaned = token.strip()
        key = cleaned.lower()
        if cleaned and key not in seen:
            seen.add(key)
            result.append(cleaned)
    return result


def compute_skill_gap(candidate_skills, required_skills_str):
    """Compare candidate skills against a drive's required skills.

    Args:
        candidate_skills (list[str] | str): Extracted resume skills + profile skills.
        required_skills_str (str): Comma-separated JD `Required_Skills`.

    Returns:
        dict: {
            "match_score": float,
            "matched_skills": list[str],
            "missing_skills": list[str],
            "required_skills": list[str],
            "candidate_skills": list[str],
        }
    """
    if isinstance(candidate_skills, str):
        cand_list = parse_skill_list(candidate_skills)
    else:
        cand_list = parse_skill_list(",".join(candidate_skills or []))

    required_list = parse_skill_list(required_skills_str)
    if not required_list:
        return {
            "match_score": 100.0 if cand_list else 0.0,
            "matched_skills": [],
            "missing_skills": [],
            "required_skills": [],
            "candidate_skills": cand_list,
        }

    # Normalize candidate skills via lower-case set + alias expansion
    cand_lower = {s.lower() for s in cand_list}
    expanded_lower = set(cand_lower)
    for canonical, aliases in SKILL_ALIASES.items():
        if canonical.lower() in cand_lower or any(a.lower() in cand_lower for a in aliases):
            expanded_lower.add(canonical.lower())
            expanded_lower.update(a.lower() for a in aliases)

    matched = []
    missing = []
    for req in required_list:
        req_low = req.lower()
        aliases = SKILL_ALIASES.get(req, [req])
        is_match = (
            req_low in expanded_lower
            or any(a.lower() in expanded_lower for a in aliases)
        )
        if is_match:
            matched.append(req)
        else:
            missing.append(req)

    match_score = round((len(matched) / len(required_list)) * 100.0, 2)

    return {
        "match_score": match_score,
        "matched_skills": matched,
        "missing_skills": missing,
        "required_skills": required_list,
        "candidate_skills": cand_list,
    }


def parse_and_log_resume(student_id, filename, file_bytes, log_event=True):
    """Extract text & skills from a PDF resume and log the event to MongoDB Atlas."""
    text = extract_text_from_pdf(file_bytes)
    extracted_skills = extract_skills_from_text(text)

    result = {
        "filename": filename,
        "text_length": len(text),
        "extracted_skills": extracted_skills,
        "skills_csv": ", ".join(extracted_skills),
        "text_preview": text[:400].strip(),
    }

    if log_event:
        log_automation_event(
            activity_type="RESUME_PARSED",
            actor_role="student",
            actor_id=student_id,
            entity_type="resume",
            entity_id=student_id,
            summary=f"Parsed resume '{filename}' for student #{student_id} ({len(extracted_skills)} skills detected)",
            metadata={
                "student_id": student_id,
                "filename": filename,
                "text_length": len(text),
                "extracted_skills": extracted_skills,
            },
        )

    return result
