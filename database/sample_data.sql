-- =========================================================
-- Seed Data for Student Placement & Career Intelligence Platform
-- Demo credentials:
--   Students: e.g. rahul.sharma@rnsit.ac.in / password123
--   Faculty/Admin: e.g. ramesh.kumar@rnsit.ac.in / admin123
-- =========================================================

USE placement_platform;

-- =========================================================
-- STUDENTS (includes varied CGPA, branches, and active backlogs
-- so automated eligibility demos show both Eligible & Ineligible)
-- =========================================================
INSERT INTO STUDENT (USN, Name, Dept, Semester, Email, Phone, Skills, CGPA, Active_Backlogs, Password)
VALUES
('1RN22CS001', 'Rahul Sharma', 'CSE', 7, 'rahul.sharma@rnsit.ac.in', '9876543210', 'Python, React, Flask, SQL, Git', 8.50, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22IS002', 'Ananya Singh', 'ISE', 7, 'ananya.singh@rnsit.ac.in', '9876543211', 'Java, SQL, Spring Boot, REST API', 8.90, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22EC003', 'Arjun Verma', 'ECE', 7, 'arjun.verma@rnsit.ac.in', '9876543212', 'C++, Embedded Systems, IoT, C', 6.80, 1, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS004', 'Priya Nair', 'CSE', 7, 'priya.nair@rnsit.ac.in', '9876543213', 'Flask, MySQL, REST API, Python, Docker', 9.00, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22AI005', 'Karan Mehta', 'AIML', 7, 'karan.mehta@rnsit.ac.in', '9876543214', 'Machine Learning, Python, TensorFlow, Pandas', 8.70, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22AI006', 'Sneha Reddy', 'AIML', 7, 'sneha.reddy@rnsit.ac.in', '9876543215', 'Deep Learning, NLP, Python, PyTorch', 8.80, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22DS007', 'Vikram Joshi', 'DS', 7, 'vikram.joshi@rnsit.ac.in', '9876543216', 'Power BI, SQL, Data Analytics, Python', 7.20, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22IS008', 'Neha Kapoor', 'ISE', 7, 'neha.kapoor@rnsit.ac.in', '9876543217', 'React, Node.js, MongoDB, JavaScript', 8.60, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS009', 'Rohit Menon', 'CSE', 7, 'rohit.menon@rnsit.ac.in', '9876543218', 'Docker, AWS, DevOps, Linux, CI/CD', 7.40, 2, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22EC010', 'Ishita Rao', 'ECE', 7, 'ishita.rao@rnsit.ac.in', '9876543219', 'VLSI, Embedded C, Verilog, Python', 8.00, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS011', 'Aditya Kulkarni', 'CSE', 7, 'aditya.k@rnsit.ac.in', '9876543220', 'React, Node.js, MongoDB, Express, TypeScript', 8.90, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22DS012', 'Pooja Iyer', 'DS', 7, 'pooja.iyer@rnsit.ac.in', '9876543221', 'Python, Pandas, SQL, Machine Learning', 8.50, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22IS013', 'Manoj Kumar', 'ISE', 7, 'manoj.k@rnsit.ac.in', '9876543222', 'Java, Microservices, Spring Boot, Kubernetes', 6.40, 1, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22CS014', 'Aarav Shetty', 'CSE', 7, 'aarav.s@rnsit.ac.in', '9876543223', 'Flask, React, PostgreSQL, Python, Docker', 9.10, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df'),
('1RN22AI015', 'Diya Patel', 'AIML', 7, 'diya.p@rnsit.ac.in', '9876543224', 'Computer Vision, TensorFlow, Python, OpenCV', 8.75, 0, 'pbkdf2:sha256:1000000$HEGEDxlbnT6dTwlS$d279e9f7b505404ee4127eb0ec22f37cfcd79c41036e6c9ec9e07322a72a16df');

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
-- FACULTY / PLACEMENT COORDINATORS
-- =========================================================
INSERT INTO FACULTY (Name, Dept, Email, Password)
VALUES
('Dr. Ramesh Kumar', 'CSE', 'ramesh.kumar@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09'),
('Dr. Kavitha Rao', 'ISE', 'kavitha.rao@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09'),
('Dr. Srinivas Murthy', 'ECE', 'srinivas.murthy@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09'),
('Dr. Meena Iyer', 'AIML', 'meena.iyer@rnsit.ac.in', 'pbkdf2:sha256:1000000$ulMVHxfrnMOn1TBV$7cc25e501cede20300b5448af7f7dd883f9bb2f869263b28ca89809ddde3cf09');

-- =========================================================
-- RECRUITMENT DRIVES & INTERNSHIPS (table: INTERNSHIP)
-- =========================================================
INSERT INTO INTERNSHIP (
    Company_ID, Role, Job_Type, Description, Required_Skills,
    Duration, Stipend, Min_CGPA, Max_Backlogs, Allowed_Branches,
    Drive_Date, Deadline, Status
)
VALUES
(1, 'Backend Developer Intern', 'Both', 'Build scalable APIs and backend services with Python and SQL.', 'Python, Flask, SQL, REST API, Docker', '6 Months', 45000, 8.00, 0, 'CSE,ISE,AIML', '2026-06-10', '2026-06-05', 'Open'),
(1, 'Frontend Developer Intern', 'Internship', 'Develop accessible modern React user interfaces.', 'React, JavaScript, HTML, CSS, TypeScript', '3 Months', 30000, 7.50, 0, 'CSE,ISE', '2026-06-12', '2026-06-08', 'Open'),
(2, 'Cloud Engineer Intern', 'Both', 'Assist cloud infrastructure automation and CI/CD pipelines.', 'Docker, AWS, Azure, Linux, Python, CI/CD', '6 Months', 50000, 8.00, 0, 'CSE,ISE,AIML,ECE', '2026-06-15', '2026-06-10', 'Open'),
(2, 'Data Analyst Intern', 'Internship', 'Analyze product metrics and build executive dashboards.', 'SQL, Python, Pandas, Power BI', '4 Months', 35000, 7.00, 0, 'CSE,ISE,DS,AIML', '2026-06-18', '2026-06-14', 'Open'),
(3, 'Software Engineer Intern', 'Full-Time', 'Design distributed microservices and core backend features.', 'Java, Python, SQL, Data Structures, Algorithms, Git', '6 Months', 40000, 7.50, 0, 'ALL', '2026-06-20', '2026-06-16', 'Open'),
(3, 'DevOps Intern', 'Internship', 'Maintain containerized services and deployment pipelines.', 'Docker, Kubernetes, AWS, Linux, CI/CD', '5 Months', 42000, 7.00, 1, 'CSE,ISE,ECE', '2026-06-22', '2026-06-18', 'Open'),
(4, 'Full Stack Developer Intern', 'Both', 'Ship end-to-end payment dashboard features in React and Flask.', 'React, Node.js, Python, SQL, MongoDB, REST API', '6 Months', 38000, 7.50, 0, 'CSE,ISE,AIML,DS', '2026-06-25', '2026-06-20', 'Open'),
(4, 'AI/ML Intern', 'Both', 'Train and evaluate fraud detection and NLP models.', 'Python, Machine Learning, TensorFlow, PyTorch, Pandas, SQL', '4 Months', 45000, 8.00, 0, 'AIML,DS,CSE', '2026-06-28', '2026-06-24', 'Open'),
(5, 'Frontend Engineer Intern', 'Internship', 'Optimize responsive web experiences for high traffic.', 'React, JavaScript, TypeScript, CSS', '3 Months', 28000, 7.00, 1, 'CSE,ISE,AIML,DS', '2026-07-02', '2026-06-27', 'Open'),
(5, 'Backend Engineer Intern', 'Full-Time', 'Build low-latency order routing and dispatch APIs.', 'Java, Spring Boot, SQL, Microservices, Docker', '6 Months', 36000, 7.50, 0, 'CSE,ISE', '2026-07-05', '2026-06-30', 'Open'),
(6, 'Java Developer Intern', 'Full-Time', 'Develop enterprise SaaS modules using Java and SQL.', 'Java, Spring Boot, SQL, REST API, Git', '5 Months', 32000, 6.50, 1, 'ALL', '2026-07-08', '2026-07-04', 'Open'),
(6, 'UI/UX Developer Intern', 'Internship', 'Translate product prototypes into clean frontend code.', 'HTML, CSS, JavaScript, React', '3 Months', 25000, 6.50, 1, 'ALL', '2026-07-10', '2026-07-06', 'Open'),
(7, 'Data Science Intern', 'Both', 'Build predictive analytics notebooks and reporting pipelines.', 'Python, Machine Learning, Pandas, SQL, Power BI', '6 Months', 30000, 6.50, 1, 'ALL', '2026-07-12', '2026-07-08', 'Open'),
(8, 'Software Testing Intern', 'Internship', 'Automate regression test suites for enterprise web apps.', 'Python, SQL, Selenium, Git, REST API', '4 Months', 22000, 6.00, 2, 'ALL', '2026-07-15', '2026-07-10', 'Open');

-- =========================================================
-- APPLICATIONS
-- =========================================================
INSERT INTO APPLICATION (Student_ID, Internship_ID, Status, Apply_Date)
VALUES
(1, 1, 'Applied', '2026-05-01'),
(1, 7, 'Interview', '2026-05-03'),
(2, 11, 'Selected', '2026-05-02'),
(2, 4, 'Interview', '2026-05-05'),
(3, 5, 'Rejected', '2026-05-04'),
(3, 14, 'Applied', '2026-05-07'),
(4, 1, 'Selected', '2026-05-02'),
(4, 10, 'Interview', '2026-05-08'),
(5, 8, 'Applied', '2026-05-06'),
(5, 13, 'Interview', '2026-05-09'),
(6, 8, 'Selected', '2026-05-04'),
(6, 3, 'Interview', '2026-05-10'),
(7, 4, 'Applied', '2026-05-11'),
(7, 13, 'Selected', '2026-05-12'),
(8, 2, 'Applied', '2026-05-01'),
(8, 7, 'Interview', '2026-05-06'),
(9, 6, 'Rejected', '2026-05-03'),
(9, 3, 'Applied', '2026-05-13'),
(10, 14, 'Applied', '2026-05-02'),
(11, 7, 'Selected', '2026-05-05'),
(11, 1, 'Interview', '2026-05-14'),
(12, 13, 'Applied', '2026-05-07'),
(12, 4, 'Interview', '2026-05-15'),
(13, 11, 'Rejected', '2026-05-08'),
(13, 5, 'Applied', '2026-05-16'),
(14, 1, 'Selected', '2026-05-10'),
(14, 2, 'Interview', '2026-05-17'),
(15, 8, 'Applied', '2026-05-11'),
(15, 3, 'Interview', '2026-05-18'),
(5, 5, 'Rejected', '2026-05-19');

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
