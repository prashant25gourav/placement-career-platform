"""MySQL Database Setup and Migration Script (Local or Azure).

Connects to MySQL, ensures the `placement_platform` database exists,
creates all schema tables, views, triggers, and populates sample data.

Usage:
    python database/azure_setup_db.py
"""

import os
import sys
import getpass
from dotenv import load_dotenv
import mysql.connector
from werkzeug.security import generate_password_hash

# Load .env if present
load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), '..', 'backend', '.env'))

MIN_SEED_PASSWORD_LEN = 12


def validate_seed_passwords():
    """Require SEED_ADMIN_PASSWORD and SEED_STUDENT_PASSWORD (12+ chars each)."""
    admin_pw = os.getenv("SEED_ADMIN_PASSWORD") or ""
    student_pw = os.getenv("SEED_STUDENT_PASSWORD") or ""
    errors = []
    if len(admin_pw) < MIN_SEED_PASSWORD_LEN:
        errors.append(
            f"SEED_ADMIN_PASSWORD must be set and at least {MIN_SEED_PASSWORD_LEN} characters long."
        )
    if len(student_pw) < MIN_SEED_PASSWORD_LEN:
        errors.append(
            f"SEED_STUDENT_PASSWORD must be set and at least {MIN_SEED_PASSWORD_LEN} characters long."
        )
    if errors:
        raise ValueError(" ".join(errors))
    return admin_pw, student_pw


def apply_seed_passwords(cursor, conn, admin_password, student_password):
    """Replace placeholder hashes on seeded FACULTY and STUDENT rows."""
    admin_hash = generate_password_hash(admin_password, method="pbkdf2:sha256")
    student_hash = generate_password_hash(student_password, method="pbkdf2:sha256")
    cursor.execute("UPDATE FACULTY SET Password = %s", (admin_hash,))
    fac_count = cursor.rowcount
    cursor.execute("UPDATE STUDENT SET Password = %s", (student_hash,))
    stu_count = cursor.rowcount
    conn.commit()
    print(f"[+] Applied PBKDF2 password hashes to {fac_count} FACULTY and {stu_count} STUDENT rows.")


def get_db_credentials():
    host = os.getenv("DB_HOST") or "localhost"
    user = os.getenv("DB_USER") or "root"
    raw_port = os.getenv("DB_PORT") or "3306"
    port = int(raw_port.strip()) if raw_port and raw_port.strip().isdigit() else 3306
    db_name = os.getenv("DB_NAME") or "placement_platform"

    password = os.getenv("DB_PASSWORD")
    if not password:
        password = getpass.getpass(f"Enter MySQL password for {user}@{host}: ")

    return host, user, password, port, db_name


def connect_server(host, user, password, port):
    print(f"[*] Connecting to MySQL server at {host}:{port}...")
    kwargs = {
        "host": host,
        "user": user,
        "password": password,
        "port": port,
        "connection_timeout": 15,
        "use_pure": True,
    }
    ssl_mode = (os.getenv("DB_SSL_MODE") or "").strip().upper()
    ssl_ca = (os.getenv("DB_SSL_CA") or "").strip()
    is_remote = host.strip() not in ("localhost", "127.0.0.1")

    if ssl_mode:
        if ssl_mode == "DISABLED":
            kwargs["ssl_disabled"] = True
        elif ssl_mode == "REQUIRED":
            kwargs["ssl_disabled"] = False
            kwargs["ssl_verify_cert"] = False
            kwargs["ssl_verify_identity"] = False
        elif ssl_mode == "VERIFY_CA":
            kwargs["ssl_disabled"] = False
            kwargs["ssl_verify_cert"] = True
            kwargs["ssl_verify_identity"] = False
        elif ssl_mode == "VERIFY_IDENTITY":
            kwargs["ssl_disabled"] = False
            kwargs["ssl_verify_cert"] = True
            kwargs["ssl_verify_identity"] = True
        else:
            raise ValueError(
                f"Unsupported DB_SSL_MODE '{ssl_mode}'. Expected DISABLED, REQUIRED, VERIFY_CA, or VERIFY_IDENTITY."
            )
        if ssl_ca and ssl_mode != "DISABLED":
            kwargs["ssl_ca"] = ssl_ca
    elif is_remote:
        kwargs["ssl_disabled"] = False
        if ssl_ca:
            kwargs["ssl_ca"] = ssl_ca
            kwargs["ssl_verify_cert"] = True
            kwargs["ssl_verify_identity"] = True
        else:
            kwargs["ssl_verify_cert"] = False
            kwargs["ssl_verify_identity"] = False

    requires_tls = (
        ssl_mode in ("REQUIRED", "VERIFY_CA", "VERIFY_IDENTITY")
        if ssl_mode
        else is_remote
    )
    conn = mysql.connector.connect(**kwargs)
    if requires_tls:
        check_cur = None
        try:
            check_cur = conn.cursor(buffered=True)
            check_cur.execute("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
            row = check_cur.fetchone()
            cipher = row[1] if row and len(row) > 1 else ""
        except Exception as exc:
            conn.close()
            raise RuntimeError(f"Failed to verify MySQL TLS session: {exc}") from exc
        finally:
            if check_cur is not None:
                check_cur.close()
        if not cipher:
            conn.close()
            raise RuntimeError(
                "TLS encryption is required (DB_SSL_MODE=REQUIRED) but the MySQL server did not negotiate SSL."
            )
    return conn


def _split_sql_statements(sql_text):
    """Split SQL text on semicolons OUTSIDE single/double quoted strings."""
    stmts = []
    buf = []
    in_single = False
    in_double = False
    escape = False
    for ch in sql_text:
        if escape:
            buf.append(ch)
            escape = False
            continue
        if ch == "\\":
            buf.append(ch)
            escape = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == ";" and not in_single and not in_double:
            stmts.append("".join(buf))
            buf = []
            continue
        buf.append(ch)
    if "".join(buf).strip():
        stmts.append("".join(buf))
    return stmts


def execute_script(cursor, filepath):
    print(f"\n[*] Applying {os.path.basename(filepath)}...")
    with open(filepath, "r", encoding="utf-8") as f:
        content = f.read()

    # Handle delimiter blocks for triggers
    parts = content.split("DELIMITER $$")
    standard_part = parts[0]
    trigger_stmts = []
    if len(parts) > 1:
        trigger_block = parts[1].split("DELIMITER ;")[0]
        for t in trigger_block.split("END$$"):
            cleaned_t = t.strip()
            if cleaned_t:
                trigger_stmts.append(cleaned_t + "\nEND")

    failures = 0
    # Execute standard SQL statements (quote-aware split)
    for stmt in _split_sql_statements(standard_part):
        cleaned = stmt.strip()
        if not cleaned:
            continue
        non_comment_lines = [ln for ln in cleaned.splitlines() if not ln.strip().startswith("--")]
        first_active = "\n".join(non_comment_lines).strip()
        if not first_active:
            continue
        upper = first_active.upper()
        if upper.startswith("CREATE DATABASE") or upper.startswith("USE "):
            continue
        try:
            cursor.execute(first_active)
            summary = first_active.split("\n")[0][:60]
            print(f"  [OK] {summary}...")
        except Exception as e:
            failures += 1
            summary = first_active.split("\n")[0][:60]
            print(f"  [WARN] {summary}... => {e}")

    # Execute triggers
    for trig in trigger_stmts:
        try:
            cursor.execute(trig)
            summary = trig.split("\n")[0][:60]
            print(f"  [OK] {summary}...")
        except Exception as e:
            failures += 1
            print(f"  [WARN] Trigger creation: {e}")

    return failures


def verify_database(cursor):
    print("\n" + "=" * 55)
    print("[*] Verifying Database Schema and Tables:")
    print("=" * 55)
    tables = [
        "STUDENT",
        "COMPANY",
        "FACULTY",
        "INTERNSHIP",
        "STUDENT_RESUME",
        "APPLICATION",
        "REPORT",
        "DRIVE_ELIGIBILITY",
        "INTERVIEW_SLOT",
        "ACADEMIC_VERIFICATION_REQUEST",
        "DIRECT_OFFER",
        "NOTIFICATION",
    ]
    for table in tables:
        try:
            cursor.execute(f"SELECT COUNT(*) FROM {table}")
            count = cursor.fetchone()[0]
            print(f"  Table `{table}`: {count} rows")
        except Exception as e:
            print(f"  Table `{table}`: Error - {e}")

    try:
        cursor.execute("SELECT COUNT(*) FROM student_application_view")
        count = cursor.fetchone()[0]
        print(f"  View `student_application_view`: {count} rows")
    except Exception as e:
        print(f"  View `student_application_view`: Error - {e}")

    try:
        cursor.execute("SHOW TRIGGERS")
        triggers = cursor.fetchall()
        print(f"  Triggers found: {[t[0] for t in triggers]}")
    except Exception as e:
        print(f"  Triggers check: Error - {e}")
    print("=" * 55)


def recompute_all_drive_eligibility(conn):
    """Call services.eligibility.recompute_drive_eligibility for every drive."""
    backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)
    from services.eligibility import recompute_drive_eligibility  # type: ignore[import-not-found]

    dict_cur = conn.cursor(dictionary=True, buffered=True)
    try:
        dict_cur.execute("SELECT Internship_ID FROM INTERNSHIP ORDER BY Internship_ID ASC")
        drive_ids = [row["Internship_ID"] for row in dict_cur.fetchall()]
        for drive_id in drive_ids:
            recompute_drive_eligibility(dict_cur, conn, drive_id, actor_role="system", actor_id=0)
        print(f"[+] Recomputed DRIVE_ELIGIBILITY for {len(drive_ids)} drive(s).")
    finally:
        dict_cur.close()


def main():
    try:
        admin_pw, student_pw = validate_seed_passwords()
    except ValueError as err:
        print(f"[ERROR] {err}")
        sys.exit(1)

    host, user, password, port, db_name = get_db_credentials()
    try:
        conn = connect_server(host, user, password, port)
        cursor = conn.cursor()
        print("[+] Connection to MySQL established successfully!")

        cursor.execute(
            f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
            "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
        )
        cursor.execute(f"USE `{db_name}`;")
        print(f"[+] Using database `{db_name}`.")

        base_dir = os.path.dirname(__file__)
        f1 = execute_script(cursor, os.path.join(base_dir, "schema.sql"))
        f2 = execute_script(cursor, os.path.join(base_dir, "sample_data.sql"))
        conn.commit()
        apply_seed_passwords(cursor, conn, admin_pw, student_pw)
        recompute_all_drive_eligibility(conn)

        verify_database(cursor)

        cursor.close()
        conn.close()
        if f1 + f2 > 0:
            print(f"\n[ERROR] MySQL setup finished with {f1 + f2} warning(s)/error(s).")
            sys.exit(1)
        print("\n[SUCCESS] MySQL setup completed successfully!")

    except mysql.connector.Error as err:
        print(f"\n[ERROR] MySQL Error: {err}")
        sys.exit(1)
    except Exception as ex:
        print(f"\n[ERROR] Unexpected Exception: {ex}")
        sys.exit(1)


if __name__ == "__main__":
    main()
