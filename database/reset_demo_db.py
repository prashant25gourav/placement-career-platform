"""Destructive Reset Script for Local / Demo Placement Platform Databases.

Drops and recreates `DB_NAME`, reapplies `schema.sql` and `sample_data.sql`,
sets hashed seed passwords from `SEED_ADMIN_PASSWORD` and `SEED_STUDENT_PASSWORD`,
recomputes `DRIVE_ELIGIBILITY` for every drive, and optionally clears MongoDB
audit logs and GridFS files.

Reuses `azure_setup_db.connect_server()` so `DB_SSL_MODE` / `DB_SSL_CA` TLS
enforcement applies identically.

Usage:
    python database/reset_demo_db.py --yes
    python database/reset_demo_db.py --yes --clear-mongo
"""

import argparse
import os
import re
import sys

from dotenv import load_dotenv
from pymongo import MongoClient

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

load_dotenv(os.path.join(REPO_ROOT, ".env"))
load_dotenv(os.path.join(REPO_ROOT, "backend", ".env"))

from azure_setup_db import (  # noqa: E402
    apply_seed_passwords,
    connect_server,
    execute_script,
    get_db_credentials,
    recompute_all_drive_eligibility,
    validate_seed_passwords,
    verify_database,
)

SAFE_DB_NAME_RE = re.compile(r"^[A-Za-z0-9_]+$")


def clear_mongo_collections():
    """Empty the activity collection, fs.files, and fs.chunks in MONGO_DB_NAME."""
    mongo_uri = os.getenv("MONGO_URI", "mongodb://localhost:27017/")
    mongo_db_name = os.getenv("MONGO_DB_NAME", "placement_platform")
    activity_coll = os.getenv("MONGO_ACTIVITY_COLLECTION", "activity_logs")
    target_collections = (activity_coll, "fs.files", "fs.chunks")

    print(f"[*] Clearing MongoDB database `{mongo_db_name}` collections: {', '.join(target_collections)}")
    client = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
    try:
        client.admin.command("ping")
        mdb = client[mongo_db_name]
        existing = set(mdb.list_collection_names())
        for cname in target_collections:
            if cname in existing:
                res = mdb[cname].delete_many({})
                print(f"  [OK] Cleared `{cname}` ({res.deleted_count} documents removed)")
            else:
                print(f"  [SKIP] `{cname}` (collection does not exist)")
    finally:
        client.close()


def main():
    parser = argparse.ArgumentParser(
        description="Drop, recreate, and re-seed the Placement Platform MySQL database."
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Required confirmation flag to execute DROP DATABASE.",
    )
    parser.add_argument(
        "--clear-mongo",
        action="store_true",
        help="Also empty activity_logs (MONGO_ACTIVITY_COLLECTION), fs.files, and fs.chunks in MONGO_DB_NAME.",
    )
    args = parser.parse_args()

    host, user, password, port, db_name = get_db_credentials()
    if not SAFE_DB_NAME_RE.match(db_name):
        print(f"[ERROR] Unsafe DB_NAME '{db_name}'. Only letters, numbers, and underscores are allowed.")
        sys.exit(1)

    mongo_db_name = os.getenv("MONGO_DB_NAME", "placement_platform")
    print(f"Target MySQL Host: {host}:{port}")
    print(f"Target MySQL Database: {db_name}")
    if args.clear_mongo:
        print(f"Target MongoDB Database: {mongo_db_name} (--clear-mongo enabled)")

    if not args.yes:
        print("[ABORTED] Refusing to drop and recreate database without --yes flag.")
        print("Re-run with: python database/reset_demo_db.py --yes" + (" --clear-mongo" if args.clear_mongo else ""))
        sys.exit(1)

    try:
        admin_pw, student_pw = validate_seed_passwords()
    except ValueError as err:
        print(f"[ERROR] {err}")
        sys.exit(1)

    conn = None
    cursor = None
    try:
        conn = connect_server(host, user, password, port)
        cursor = conn.cursor()
        print("[+] Connected to MySQL server.")

        cursor.execute(f"DROP DATABASE IF EXISTS `{db_name}`;")
        print(f"[+] Dropped database `{db_name}`.")
        cursor.execute(
            f"CREATE DATABASE `{db_name}` "
            "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
        )
        cursor.execute(f"USE `{db_name}`;")
        print(f"[+] Recreated and selected database `{db_name}`.")

        f1 = execute_script(cursor, os.path.join(SCRIPT_DIR, "schema.sql"))
        f2 = execute_script(cursor, os.path.join(SCRIPT_DIR, "sample_data.sql"))
        conn.commit()
        if f1 + f2 > 0:
            print(f"[ERROR] Reset finished with {f1 + f2} SQL warning(s)/error(s).")
            sys.exit(1)

        apply_seed_passwords(cursor, conn, admin_pw, student_pw)
        recompute_all_drive_eligibility(conn)
        verify_database(cursor)

        if args.clear_mongo:
            clear_mongo_collections()

        print("\n[SUCCESS] Demo database reset completed cleanly.")
    except Exception as exc:
        print(f"\n[ERROR] Reset failed: {exc}")
        sys.exit(1)
    finally:
        if cursor is not None:
            cursor.close()
        if conn is not None:
            conn.close()


if __name__ == "__main__":
    main()
