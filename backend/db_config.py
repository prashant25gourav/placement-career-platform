"""MySQL connection helper for the Placement & Career Intelligence Platform.

Reads credentials from environment variables (defaults database name to
`placement_platform`). Supports both local MySQL and remote cloud MySQL
instances (e.g., Azure Database for MySQL) with TLS negotiation.
"""

import os
import mysql.connector
from dotenv import load_dotenv

load_dotenv()

DEFAULT_DB_NAME = "placement_platform"


def _connect():
    """Create and return a new MySQL connection using env vars."""
    host = os.getenv("DB_HOST", "localhost")
    user = os.getenv("DB_USER", "root")
    password = os.getenv("DB_PASSWORD")
    database = os.getenv("DB_NAME", DEFAULT_DB_NAME)
    raw_port = os.getenv("DB_PORT")
    port = int(raw_port.strip()) if raw_port and raw_port.strip().isdigit() else 3306

    kwargs = dict(
        host=host,
        user=user,
        password=password,
        database=database,
        port=port,
        connection_timeout=10,
        use_pure=True,
    )

    # Enable SSL for remote/cloud MySQL servers without strict CA chain checks
    is_remote = host and host.strip() not in ("localhost", "127.0.0.1")
    if is_remote:
        kwargs["ssl_disabled"] = False
        kwargs["ssl_verify_cert"] = False
        kwargs["ssl_verify_identity"] = False

    return mysql.connector.connect(**kwargs)


def get_db():
    """Return the active module-level MySQL connection, reconnecting if dropped."""
    global db, cursor
    need_reconnect = False
    if db is None:
        need_reconnect = True
    else:
        try:
            db.ping(reconnect=False)
        except Exception:
            need_reconnect = True

    if need_reconnect:
        db = _connect()
        cursor = db.cursor(dictionary=True, buffered=True)
    elif cursor is None and db is not None:
        cursor = db.cursor(dictionary=True, buffered=True)
    return db


def get_cursor():
    """Return a buffered dictionary cursor on a live MySQL connection."""
    global db, cursor
    get_db()
    if cursor is None and db is not None:
        cursor = db.cursor(dictionary=True, buffered=True)
    return cursor


# Initial connection is non-fatal so the API starts even if MySQL is warming up.
try:
    db = _connect()
    cursor = db.cursor(dictionary=True, buffered=True)
except Exception as e:
    print(f"[db_config] Initial MySQL connection failed: {e}")
    db = None
    cursor = None
