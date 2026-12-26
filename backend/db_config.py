"""Thread-safe pooled MySQL connection helper for the Placement & Career Intelligence Platform.

Uses `mysql.connector.pooling.MySQLConnectionPool` (`pool_size=16`,
`pool_reset_session=True`, `autocommit=False`) combined with `threading.local()`
so each Flask request thread checks out one dedicated pooled connection on first
use and returns it cleanly via `conn.close()` on request teardown without
tearing down the underlying TCP socket.
"""

import os
import threading
import mysql.connector
from mysql.connector import pooling
from dotenv import load_dotenv

load_dotenv()

DEFAULT_DB_NAME = "placement_platform"
DEFAULT_POOL_NAME = "placement_pool"
DEFAULT_POOL_SIZE = 16

_thread_state = threading.local()
_pool_lock = threading.Lock()
_pool = None


def _build_conn_kwargs():
    """Build MySQL connection kwargs from environment variables."""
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

    return kwargs


def _get_pool():
    """Lazily initialize and return the process-wide MySQLConnectionPool."""
    global _pool
    if _pool is not None:
        return _pool
    with _pool_lock:
        if _pool is None:
            pool_size = int(os.getenv("DB_POOL_SIZE", str(DEFAULT_POOL_SIZE)))
            pool_size = max(1, min(32, pool_size))
            _pool = pooling.MySQLConnectionPool(
                pool_name=DEFAULT_POOL_NAME,
                pool_size=pool_size,
                pool_reset_session=True,
                **_build_conn_kwargs(),
            )
    return _pool


def _connect():
    """Create a standalone MySQL connection (used by maintenance/CLI scripts)."""
    return mysql.connector.connect(**_build_conn_kwargs())


def get_db():
    """Return a live thread-local pooled MySQL connection.

    Never silently swaps out a connection that is already mid-transaction
    (which would discard uncommitted writes and still let the route report 200).
    """
    conn = getattr(_thread_state, "conn", None)
    need_checkout = False
    if conn is None:
        need_checkout = True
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
            need_checkout = True

    if need_checkout:
        # Close any stale dead handle before checking out a fresh pooled connection
        prev_cur = getattr(_thread_state, "cursor", None)
        _thread_state.cursor = None
        _thread_state.conn = None
        try:
            if prev_cur is not None:
                prev_cur.close()
        except Exception:
            pass
        try:
            if conn is not None:
                conn.close()
        except Exception:
            pass

        conn = _get_pool().get_connection()
        conn.autocommit = False
        _thread_state.conn = conn
        _thread_state.cursor = conn.cursor(dictionary=True, buffered=True)
    elif getattr(_thread_state, "cursor", None) is None:
        _thread_state.cursor = conn.cursor(dictionary=True, buffered=True)
    return conn


def get_cursor():
    """Return a buffered dictionary cursor on the current thread's pooled connection."""
    conn = get_db()
    cur = getattr(_thread_state, "cursor", None)
    if cur is None:
        cur = conn.cursor(dictionary=True, buffered=True)
        _thread_state.cursor = cur
    return cur


def close_thread_connection():
    """Rollback any open transaction, close cursor, and return connection to pool."""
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
            try:
                if bool(getattr(conn, "in_transaction", False)):
                    conn.rollback()
            except Exception:
                pass
            conn.close()
    except Exception:
        pass


# Connections are checked out lazily per request thread and returned on teardown.
db = None
cursor = None
