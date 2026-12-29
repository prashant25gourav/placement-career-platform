-- =========================================================
-- Seed Data for RNSIT Placement & Career Intelligence Platform
-- Loads synthetic students, recruiters, drives, resumes,
-- applications, reports, verification requests, offers,
-- notifications, and Two-Tier faculty admin accounts.
-- =========================================================

USE placement_platform;

-- =========================================================
-- STUDENTS (varied CGPA, branches, backlogs & offer tiers)
-- =========================================================
INSERT INTO STUDENT (
    USN, Name, Dept, Semester, Batch_Year, Email, Phone,
    GitHub_URL, LinkedIn_URL, Bio, Skills, CGPA, Active_Backlogs, Highest_Offer_Tier, Password
)
VALUES
('1RN22CS001', 'Rahul Sharma', 'CSE', 7, 2026, 'rahul.sharma@rnsit.ac.in', '9876543210',
 'https://github.com/rahul-sharma-rnsit', 'https://linkedin.com/in/rahul-sharma-rnsit',
 'Backend-focused CS undergraduate building REST APIs with Flask and SQL.',
 'Python, React, Flask, SQL, Git', 8.50, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CY002', 'Ananya Singh', 'CY', 7, 2026, 'ananya.singh@rnsit.ac.in', '9876543211',
 'https://github.com/ananya-singh-rnsit', 'https://linkedin.com/in/ananya-singh-rnsit',
 'Java & Spring Boot developer interested in distributed SaaS platforms.',
 'Java, SQL, Spring Boot, REST API', 8.90, 0, 'TIER_3',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22EC003', 'Arjun Verma', 'ECE', 7, 2026, 'arjun.verma@rnsit.ac.in', '9876543212',
 NULL, NULL,
 'Embedded systems enthusiast exploring IoT firmware.',
 'C++, Embedded Systems, IoT, C', 6.80, 1, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS004', 'Priya Nair', 'CSE', 7, 2026, 'priya.nair@rnsit.ac.in', '9876543213',
 'https://github.com/priya-nair-rnsit', 'https://linkedin.com/in/priya-nair-rnsit',
 'Systems and backend engineer specializing in Python microservices and Docker.',
 'Flask, MySQL, REST API, Python, Docker', 9.00, 0, 'TIER_2',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22AI005', 'Karan Mehta', 'AIML', 7, 2026, 'karan.mehta@rnsit.ac.in', '9876543214',
 'https://github.com/karan-mehta-rnsit', 'https://linkedin.com/in/karan-mehta-rnsit',
 'Machine learning undergraduate building tabular and NLP pipelines.',
 'Machine Learning, Python, TensorFlow, Pandas', 8.70, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22AI006', 'Sneha Reddy', 'AIML', 7, 2026, 'sneha.reddy@rnsit.ac.in', '9876543215',
 'https://github.com/sneha-reddy-rnsit', 'https://linkedin.com/in/sneha-reddy-rnsit',
 'Deep learning and NLP researcher focused on inference optimization.',
 'Deep Learning, NLP, Python, PyTorch', 8.80, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22DS007', 'Vikram Joshi', 'DS', 7, 2026, 'vikram.joshi@rnsit.ac.in', '9876543216',
 NULL, 'https://linkedin.com/in/vikram-joshi-rnsit',
 'Data analytics undergraduate skilled in BI dashboards and SQL modeling.',
 'Power BI, SQL, Data Analytics, Python', 7.20, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22EE008', 'Neha Kapoor', 'EEE', 7, 2026, 'neha.kapoor@rnsit.ac.in', '9876543217',
 'https://github.com/neha-kapoor-rnsit', 'https://linkedin.com/in/neha-kapoor-rnsit',
 'Frontend engineer building accessible React and TypeScript applications.',
 'React, Node.js, MongoDB, JavaScript', 8.60, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS009', 'Rohit Menon', 'CSE', 7, 2026, 'rohit.menon@rnsit.ac.in', '9876543218',
 'https://github.com/rohit-menon-rnsit', NULL,
 'Cloud and DevOps focused engineer working with Docker and Linux.',
 'Docker, AWS, DevOps, Linux, CI/CD', 7.40, 2, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22EC010', 'Ishita Rao', 'ECE', 7, 2026, 'ishita.rao@rnsit.ac.in', '9876543219',
 NULL, 'https://linkedin.com/in/ishita-rao-rnsit',
 'Digital design and VLSI student exploring RTL verification.',
 'VLSI, Embedded C, Verilog, Python', 8.00, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS011', 'Aditya Kulkarni', 'CSE', 7, 2026, 'aditya.k@rnsit.ac.in', '9876543220',
 'https://github.com/aditya-k-rnsit', 'https://linkedin.com/in/aditya-k-rnsit',
 'Full-stack engineer building React and Node.js web apps.',
 'React, Node.js, MongoDB, Express, TypeScript', 8.90, 0, 'TIER_2',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22DS012', 'Pooja Iyer', 'DS', 7, 2026, 'pooja.iyer@rnsit.ac.in', '9876543221',
 NULL, NULL,
 'Data science undergraduate working on forecasting and SQL analytics.',
 'Python, Pandas, SQL, Machine Learning', 8.50, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22ME013', 'Manoj Kumar', 'MECH', 7, 2026, 'manoj.k@rnsit.ac.in', '9876543222',
 NULL, NULL,
 'Backend Java student learning Kubernetes and cloud deployments.',
 'Java, Microservices, Spring Boot, Kubernetes', 6.40, 1, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS014', 'Aarav Shetty', 'CSE', 7, 2026, 'aarav.s@rnsit.ac.in', '9876543223',
 'https://github.com/aarav-shetty-rnsit', 'https://linkedin.com/in/aarav-shetty-rnsit',
 'Systems programmer building scalable PostgreSQL and Flask applications.',
 'Flask, React, PostgreSQL, Python, Docker', 9.10, 0, 'TIER_1',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22AI015', 'Diya Patel', 'AIML', 7, 2026, 'diya.p@rnsit.ac.in', '9876543224',
 'https://github.com/diya-patel-rnsit', 'https://linkedin.com/in/diya-patel-rnsit',
 'Computer vision student focused on edge model deployment.',
 'Computer Vision, TensorFlow, Python, OpenCV', 8.75, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CV016', 'Siddharth Gowda', 'CIVIL', 7, 2026, 'siddharth.g@rnsit.ac.in', '9876543225',
 NULL, 'https://linkedin.com/in/siddharth-gowda-rnsit',
 'Civil engineering undergraduate applying Python and SQL to infrastructure analytics.',
 'Python, SQL, Data Analytics, Power BI', 7.80, 0, 'None',
 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df');

-- =========================================================
-- COMPANIES
-- =========================================================
INSERT INTO COMPANY (Company_Name, Industry, Location, Website, HR_Email)
VALUES
('Google', 'Software & Cloud', 'Bangalore', 'https://careers.google.com', 'careers@google.com'),
('Microsoft', 'Software & Cloud', 'Hyderabad', 'https://careers.microsoft.com', 'jobs@microsoft.com'),
('Amazon', 'E-Commerce & Cloud', 'Chennai', 'https://amazon.jobs', 'hiring@amazon.com'),
('Razorpay', 'FinTech', 'Bangalore', 'https://razorpay.com/jobs', 'careers@razorpay.com'),
('Swiggy', 'Consumer Tech', 'Bangalore', 'https://careers.swiggy.com', 'jobs@swiggy.com'),
('Zoho', 'SaaS', 'Chennai', 'https://www.zoho.com/careers', 'hr@zoho.com'),
('Infosys', 'IT Services', 'Mysore', 'https://www.infosys.com/careers', 'recruitment@infosys.com'),
('TCS', 'IT Services', 'Hyderabad', 'https://www.tcs.com/careers', 'careers@tcs.com');

-- =========================================================
-- FACULTY / TWO-TIER PLACEMENT ADMINISTRATORS
-- =========================================================
INSERT INTO FACULTY (Name, Dept, Email, Password, Admin_Role, Assigned_Branches, Is_Active)
VALUES
('Dr. Ramesh Kumar', 'TPO', 'ramesh.kumar@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09', 'SUPER_ADMIN', 'ALL', TRUE),
('Dr. Kavitha Rao', 'CY', 'kavitha.rao@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09', 'COORDINATOR', 'CY,CSE', TRUE),
('Dr. Srinivas Murthy', 'ECE', 'srinivas.murthy@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09', 'COORDINATOR', 'ECE,EEE', TRUE),
('Dr. Meena Iyer', 'AIML', 'meena.iyer@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09', 'COORDINATOR', 'AIML,DS', TRUE);

-- =========================================================
-- RECRUITMENT DRIVES (Internship + TIER_3 / TIER_2 / TIER_1)
-- =========================================================
INSERT INTO INTERNSHIP (
    Company_ID, Role, Job_Type, Description, Required_Skills,
    Duration, Stipend, Package_LPA, Placement_Tier,
    Min_CGPA, Max_Backlogs, Allowed_Branches,
    Drive_Date, Deadline, Status
)
VALUES
(1, 'Software Engineer - New Grad', 'Full-Time', 'Build scalable APIs and backend services with Python, SQL, and cloud infrastructure.', 'Python, Flask, SQL, REST API, Docker, Kubernetes', NULL, NULL, 18.50, 'TIER_1', 8.00, 0, 'CSE,CY,AIML', '2026-06-10', '2026-06-05', 'Open'),
(1, 'Frontend Developer Intern', 'Internship', 'Develop accessible modern React user interfaces.', 'React, JavaScript, HTML, CSS, TypeScript', '3 Months', 30000, NULL, 'Internship', 7.50, 0, 'CSE,CY', '2026-06-12', '2026-06-08', 'Open'),
(2, 'Cloud Platform Engineer', 'Full-Time', 'Automate cloud infrastructure, container orchestration, and CI/CD pipelines.', 'Docker, Kubernetes, AWS, Azure, Linux, Python, CI/CD', NULL, NULL, 16.00, 'TIER_1', 8.00, 0, 'CSE,CY,AIML,ECE', '2026-06-15', '2026-06-10', 'Open'),
(2, 'Data Analyst Intern', 'Internship', 'Analyze product metrics and build executive dashboards.', 'SQL, Python, Pandas, Power BI', '4 Months', 35000, NULL, 'Internship', 7.00, 0, 'CSE,CY,DS,AIML,CIVIL', '2026-06-18', '2026-06-14', 'Open'),
(3, 'Software Development Engineer I', 'Full-Time', 'Design distributed microservices and core backend features.', 'Java, Python, SQL, Data Structures, Algorithms, Git, AWS', NULL, NULL, 15.00, 'TIER_1', 7.50, 0, 'ALL', '2026-06-20', '2026-06-16', 'Open'),
(3, 'DevOps Intern', 'Internship', 'Maintain containerized services and deployment pipelines.', 'Docker, Kubernetes, AWS, Linux, CI/CD', '5 Months', 42000, NULL, 'Internship', 7.00, 1, 'CSE,CY,ECE,EEE,MECH', '2026-06-22', '2026-06-18', 'Open'),
(4, 'Full Stack Engineer', 'Full-Time', 'Ship end-to-end payment dashboard features in React, Python, and SQL.', 'React, Node.js, Python, SQL, MongoDB, REST API, Docker', NULL, NULL, 10.50, 'TIER_2', 7.50, 0, 'CSE,CY,AIML,DS', '2026-06-25', '2026-06-20', 'Open'),
(4, 'AI/ML Intern', 'Internship', 'Train and evaluate fraud detection and NLP models.', 'Python, Machine Learning, TensorFlow, PyTorch, Pandas, SQL', '4 Months', 45000, NULL, 'Internship', 8.00, 0, 'AIML,DS,CSE', '2026-06-28', '2026-06-24', 'Open'),
(5, 'Frontend Engineer Intern', 'Internship', 'Optimize responsive web experiences for high traffic.', 'React, JavaScript, TypeScript, CSS', '3 Months', 28000, NULL, 'Internship', 7.00, 1, 'CSE,CY,AIML,DS', '2026-07-02', '2026-06-27', 'Open'),
(5, 'Backend Engineer', 'Full-Time', 'Build low-latency order routing and dispatch APIs.', 'Java, Spring Boot, SQL, Microservices, Docker, AWS', NULL, NULL, 9.50, 'TIER_2', 7.50, 0, 'CSE,CY', '2026-07-05', '2026-06-30', 'Open'),
(6, 'Member Technical Staff', 'Full-Time', 'Develop enterprise SaaS modules using Java and SQL.', 'Java, Spring Boot, SQL, REST API, Git', NULL, NULL, 7.20, 'TIER_2', 6.50, 1, 'ALL', '2026-07-08', '2026-07-04', 'Open'),
(6, 'UI/UX Developer Intern', 'Internship', 'Translate product prototypes into clean frontend code.', 'HTML, CSS, JavaScript, React', '3 Months', 25000, NULL, 'Internship', 6.50, 1, 'ALL', '2026-07-10', '2026-07-06', 'Open'),
(7, 'Systems Engineer', 'Full-Time', 'Build enterprise automation workflows, APIs, and analytics pipelines.', 'Python, SQL, REST API, Git, Docker', NULL, NULL, 4.50, 'TIER_3', 6.50, 1, 'ALL', '2026-07-12', '2026-07-08', 'Open'),
(8, 'Associate Software Engineer', 'Full-Time', 'Develop and test enterprise web applications and SQL modules.', 'Python, SQL, Selenium, Git, REST API', NULL, NULL, 3.80, 'TIER_3', 6.00, 2, 'ALL', '2026-07-15', '2026-07-10', 'Open');

-- =========================================================
-- STUDENT RESUMES (mix of Verified & Pending for demo)
-- =========================================================
INSERT INTO STUDENT_RESUME (
    Student_ID, Label, File_Path, Parsed_Skills, Is_Default,
    Verification_Status, Admin_Remarks, Snapshot_CGPA, Snapshot_Backlogs, Verified_At
)
VALUES
(1, 'Backend SDE V1', 'uploads/seed_resume_rahul_v1.pdf', '["Python", "Flask", "React", "SQL", "Git", "REST API"]', TRUE, 'Verified', 'Verified by TPO', 8.50, 0, NOW()),
(1, 'Cloud Focused V2', 'uploads/seed_resume_rahul_v2.pdf', '["Python", "Flask", "SQL", "Docker", "Linux"]', FALSE, 'Pending', NULL, 8.50, 0, NULL),
(2, 'Java Enterprise V1', 'uploads/seed_resume_ananya_v1.pdf', '["Java", "Spring Boot", "SQL", "REST API", "Git"]', TRUE, 'Verified', 'Verified by TPO', 8.90, 0, NOW()),
(4, 'Systems Engineer V1', 'uploads/seed_resume_priya_v1.pdf', '["Python", "Flask", "MySQL", "SQL", "REST API", "Docker"]', TRUE, 'Verified', 'Verified by TPO', 9.00, 0, NOW()),
(5, 'ML Engineer V1', 'uploads/seed_resume_karan_v1.pdf', '["Python", "Machine Learning", "TensorFlow", "Pandas", "SQL"]', TRUE, 'Verified', 'Verified by TPO', 8.70, 0, NOW()),
(6, 'Deep Learning V1', 'uploads/seed_resume_sneha_v1.pdf', '["Python", "Deep Learning", "NLP", "PyTorch"]', TRUE, 'Pending', NULL, 8.80, 0, NULL),
(8, 'Frontend React V1', 'uploads/seed_resume_neha_v1.pdf', '["React", "JavaScript", "Node.js", "MongoDB", "CSS"]', TRUE, 'Verified', 'Verified by TPO', 8.60, 0, NOW()),
(11, 'Full Stack V1', 'uploads/seed_resume_aditya_v1.pdf', '["React", "Node.js", "MongoDB", "Express", "TypeScript", "SQL"]', TRUE, 'Verified', 'Verified by TPO', 8.90, 0, NOW()),
(14, 'Backend Cloud V1', 'uploads/seed_resume_aarav_v1.pdf', '["Python", "Flask", "React", "PostgreSQL", "SQL", "Docker"]', TRUE, 'Verified', 'Verified by TPO', 9.10, 0, NOW());

-- =========================================================
-- APPLICATIONS
-- =========================================================
INSERT INTO APPLICATION (Student_ID, Internship_ID, Resume_ID, Status, Apply_Date, Resume_Match_Score)
VALUES
(1, 1, 1, 'Applied', '2026-05-01', 66.67),
(1, 7, 1, 'Interview', '2026-05-03', 57.14),
(2, 11, 3, 'Selected', '2026-05-02', 100.00),
(2, 4, 3, 'Interview', '2026-05-05', 25.00),
(3, 5, NULL, 'Rejected', '2026-05-04', 0.00),
(3, 14, NULL, 'Applied', '2026-05-07', 0.00),
(4, 1, 4, 'Selected', '2026-05-02', 83.33),
(4, 10, 4, 'Interview', '2026-05-08', 33.33),
(5, 8, 5, 'Applied', '2026-05-06', 83.33),
(5, 13, 5, 'Interview', '2026-05-09', 40.00),
(6, 8, 6, 'Selected', '2026-05-04', 50.00),
(6, 3, 6, 'Interview', '2026-05-10', 14.29),
(7, 4, NULL, 'Applied', '2026-05-11', 75.00),
(7, 13, NULL, 'Selected', '2026-05-12', 40.00),
(8, 2, 7, 'Applied', '2026-05-01', 60.00),
(8, 7, 7, 'Interview', '2026-05-06', 42.86),
(9, 6, NULL, 'Rejected', '2026-05-03', 80.00),
(9, 3, NULL, 'Applied', '2026-05-13', 57.14),
(10, 14, NULL, 'Applied', '2026-05-02', 20.00),
(11, 7, 8, 'Selected', '2026-05-05', 57.14),
(11, 1, 8, 'Interview', '2026-05-14', 16.67),
(12, 13, NULL, 'Applied', '2026-05-07', 40.00),
(12, 4, NULL, 'Interview', '2026-05-15', 75.00),
(13, 11, NULL, 'Rejected', '2026-05-08', 40.00),
(13, 5, NULL, 'Applied', '2026-05-16', 14.29),
(14, 1, 9, 'Selected', '2026-05-10', 83.33),
(14, 2, 9, 'Interview', '2026-05-17', 20.00),
(15, 8, NULL, 'Applied', '2026-05-11', 33.33),
(15, 3, NULL, 'Interview', '2026-05-18', 14.29),
(5, 5, 5, 'Rejected', '2026-05-19', 28.57);

-- =========================================================
-- REPORTS
-- =========================================================
INSERT INTO REPORT (Student_ID, Faculty_ID, File_Path, Submission_Date)
VALUES
(1, 1, 'uploads/backend_report_rahul.pdf', '2026-05-20'),
(2, 2, 'uploads/java_project_ananya.pdf', '2026-05-21'),
(4, 1, 'uploads/flask_api_priya.pdf', '2026-05-22'),
(6, 4, 'uploads/nlp_model_sneha.pdf', '2026-05-23'),
(11, 1, 'uploads/fullstack_project_aditya.pdf', '2026-05-24'),
(14, 1, 'uploads/react_flask_aarav.pdf', '2026-05-25');

-- =========================================================
-- SAMPLE ACADEMIC VERIFICATION REQUEST
-- =========================================================
INSERT INTO ACADEMIC_VERIFICATION_REQUEST (
    Student_ID, Current_CGPA, Proposed_CGPA, Current_Backlogs, Proposed_Backlogs,
    Proof_File_Path, Status
)
VALUES
(1, 8.50, 8.85, 0, 0, 'uploads/seed_marksheet_rahul_sem7.pdf', 'Pending'),
(3, 6.80, 7.15, 1, 0, 'uploads/seed_marksheet_arjun_sem7.pdf', 'Pending');

-- =========================================================
-- SAMPLE DIRECT / OFF-CAMPUS OFFERS
-- =========================================================
INSERT INTO DIRECT_OFFER (
    Student_ID, Company_Name, Role, Offer_Type, Package_LPA, Stipend_Monthly,
    Placement_Tier, Offer_Letter_Path, Status, Admin_Remarks, Reviewed_By, Reviewed_At
)
VALUES
(2, 'Infosys', 'Systems Engineer', 'Full-Time', 4.50, NULL, 'TIER_3', 'uploads/seed_offer_ananya_infosys.pdf', 'Approved', 'Verified against offer letter PDF.', 1, NOW()),
(8, 'Atlassian', 'Frontend Engineering Intern', 'Internship', NULL, 60000, 'Internship', 'uploads/seed_offer_neha_atlassian.pdf', 'Pending', NULL, NULL, NULL);

-- =========================================================
-- SAMPLE NOTIFICATIONS
-- =========================================================
INSERT INTO NOTIFICATION (Target_Student_ID, Target_Branch, Category, Title, Message, Is_Read)
VALUES
(NULL, NULL, 'Drive', 'Tier 1 Drive Open: Google', 'Google Software Engineer (₹18.50 LPA) is open for CSE, CY, and AIML. Ensure a verified resume is uploaded before applying.', FALSE),
(NULL, 'CSE', 'Broadcast', 'Pre-Placement Briefing - CSE Batch', 'Placement orientation for Batch 2026 CSE students will be held on Friday at 10:00 AM in the Auditorium.', FALSE),
(1, NULL, 'Verification', 'Academic Request Submitted', 'Your proposed CGPA update (8.50 to 8.85) is queued for TPO review.', FALSE),
(2, NULL, 'Offer', 'Offer Approved: Tier 3 - Entry Offer', 'Your Tier 3 - Entry Offer from Infosys (₹4.50 LPA) is verified. You remain eligible for Tier 2 and Tier 1 drives.', TRUE),
(4, NULL, 'Interview', 'Interview Slot Pending', 'You are shortlisted for Swiggy Backend Engineer. Check the Interview Schedule once slots are published.', FALSE);
