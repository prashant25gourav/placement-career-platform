"""Thread-safe MySQL connection helper for the Placement & Career Intelligence Platform.

Uses `threading.local()` so concurrent Flask requests (e.g., simultaneous admin
approve/reject races) each operate on their own dedicated MySQL connection and
buffered dictionary cursor instead of corrupting a shared global socket.
"""

import os
import threading
import mysql.connector
from dotenv import load_dotenv

load_dotenv()

DEFAULT_DB_NAME = "placement_platform"

_thread_state = threading.local()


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
        autocommit=False,
    )

    is_remote = host and host.strip() not in ("localhost", "127.0.0.1")
    if is_remote:
        kwargs["ssl_disabled"] = False
        kwargs["ssl_verify_cert"] = False
        kwargs["ssl_verify_identity"] = False

    return mysql.connector.connect(**kwargs)


def get_db():
    """Return a live thread-local MySQL connection.

    Never silently swaps out a connection that is already mid-transaction
    (which would discard uncommitted writes and still let the route report 200).
    """
    conn = getattr(_thread_state, "conn", None)
    need_reconnect = False
    if conn is None:
        need_reconnect = True
    else:
        try:
            in_tx = bool(getattr(conn, "in_transaction", False))
        except Exception:
            in_tx = False
        try:
            conn.ping(reconnect=False)
        except Exception:
            if in_tx:
                raise RuntimeError("MySQL connection lost during an active transaction")
            need_reconnect = True

    if need_reconnect:
        try:
            if conn is not None:
                conn.close()
        except Exception:
            pass
        conn = _connect()
        _thread_state.conn = conn
        _thread_state.cursor = conn.cursor(dictionary=True, buffered=True)
    elif getattr(_thread_state, "cursor", None) is None:
        _thread_state.cursor = conn.cursor(dictionary=True, buffered=True)
    return conn


def get_cursor():
    """Return a buffered dictionary cursor on the current thread's MySQL connection."""
    conn = get_db()
    cur = getattr(_thread_state, "cursor", None)
    if cur is None:
        cur = conn.cursor(dictionary=True, buffered=True)
        _thread_state.cursor = cur
    return cur


def close_thread_connection():
    """Close and clear the current thread's MySQL connection (safe for teardowns)."""
    cur = getattr(_thread_state, "cursor", None)
    conn = getattr(_thread_state, "conn", None)
    _thread_state.cursor = None
    _thread_state.conn = None
    try:
        if cur is not None:
            cur.close()
    except Exception:
        pass
    try:
        if conn is not None:
            conn.close()
    except Exception:
        pass


# No lingering idle connection at import time; connections are opened per request thread
# and closed cleanly on Flask teardown.
db = None
cursor = None
