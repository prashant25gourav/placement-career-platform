"""Authentication & Two-Tier Admin RBAC helpers.

Centralizes JWT signing/verification, role checks (`student` / `admin`),
admin sub-role checks (`SUPER_ADMIN` / `COORDINATOR`), branch scoping,
and live account deactivation verification.
"""

import os
from functools import wraps
from datetime import datetime, timedelta, timezone
import jwt
from flask import request, jsonify
from dotenv import load_dotenv

load_dotenv()

_WEAK_SECRET_PLACEHOLDERS = {
    "",
    "dev-change-me",
    "change_me",
    "change_me_to_a_32_character_minimum_secret",
}
_is_dev_mode = (
    os.getenv("FLASK_DEBUG", "False").strip().lower() in ("1", "true", "yes")
    or os.getenv("FLASK_ENV", "").strip().lower() == "development"
)
_raw_auth_secret = (os.getenv("AUTH_SECRET") or "").strip()

if not _raw_auth_secret or _raw_auth_secret in _WEAK_SECRET_PLACEHOLDERS or len(_raw_auth_secret) < 32:
    if _is_dev_mode:
        AUTH_SECRET = _raw_auth_secret or "dev-change-me"
    else:
        raise RuntimeError(
            "AUTH_SECRET must be set to a strong random string (at least 32 characters) "
            "when running outside development mode (FLASK_DEBUG=False)."
        )
else:
    AUTH_SECRET = _raw_auth_secret

# Optional callback registered by app.py to check live DB status of admin accounts
# Signature: fn(user_id) -> dict | None with keys Admin_Role, Assigned_Branches, Is_Active, Name, Email
_admin_status_checker = None


def set_admin_status_checker(fn):
    """Register a live DB lookup callback used to invalidate deactivated admins."""
    global _admin_status_checker
    _admin_status_checker = fn


def parse_assigned_branches(raw):
    """Normalize comma-separated or list assigned branches into an uppercase list."""
    if not raw:
        return []
    if isinstance(raw, (list, tuple, set)):
        tokens = [str(b).strip().upper() for b in raw if str(b).strip()]
    else:
        tokens = [b.strip().upper() for b in str(raw).split(",") if b.strip()]
    if "ALL" in tokens:
        return ["ALL"]
    return list(dict.fromkeys(tokens))


def create_token(
    role: str,
    user_id=None,
    email: str = None,
    usn: str = None,
    admin_role: str = None,
    assigned_branches=None,
    expires_delta: timedelta = None,
):
    """Create a signed HS256 JWT containing role, identity, and RBAC claims."""
    if expires_delta is None:
        expires_delta = timedelta(hours=12)

    now = datetime.now(timezone.utc)
    payload = {
        "role": role,
        "exp": now + expires_delta,
        "iat": now,
    }
    if user_id is not None:
        payload["user_id"] = user_id
    if email:
        payload["email"] = str(email).strip().lower()
    if usn:
        payload["usn"] = str(usn).strip().upper()
    if role == "admin":
        normalized_admin_role = (admin_role or "COORDINATOR").strip().upper()
        payload["admin_role"] = normalized_admin_role
        if normalized_admin_role == "SUPER_ADMIN":
            payload["assigned_branches"] = ["ALL"]
        else:
            payload["assigned_branches"] = parse_assigned_branches(assigned_branches)

    token = jwt.encode(payload, AUTH_SECRET, algorithm="HS256")
    if isinstance(token, bytes):
        token = token.decode("utf-8")
    return token


def get_admin_context():
    """Return normalized admin RBAC context from the verified current JWT payload."""
    payload = getattr(request, "jwt_payload", {}) or {}
    admin_role = str(payload.get("admin_role") or "COORDINATOR").upper()
    branches = parse_assigned_branches(payload.get("assigned_branches"))
    is_super = admin_role == "SUPER_ADMIN"
    if is_super:
        branches = ["ALL"]
    return {
        "user_id": payload.get("user_id") or 0,
        "email": payload.get("email") or "",
        "name": payload.get("admin_name") or payload.get("email") or "Admin",
        "admin_role": admin_role,
        "assigned_branches": branches,
        "is_super_admin": is_super,
    }


def can_access_branch(branch: str) -> bool:
    """Return True if the authenticated admin has scope over `branch`."""
    payload = getattr(request, "jwt_payload", {}) or {}
    if payload.get("role") != "admin":
        return False
    ctx = get_admin_context()
    if ctx["is_super_admin"] or "ALL" in ctx["assigned_branches"]:
        return True
    target = str(branch or "").strip().upper()
    if not target:
        return False
    return target in ctx["assigned_branches"]


def jwt_required(role: str = None, admin_roles=None):
    """Protect an endpoint with `Authorization: Bearer <token>`.

    Usage:
      @jwt_required()                                  # any authenticated user
      @jwt_required('student')                         # student only
      @jwt_required('admin')                           # SUPER_ADMIN or COORDINATOR
      @jwt_required('admin', admin_roles=('SUPER_ADMIN',))  # SUPER_ADMIN only
    """
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            auth = request.headers.get("Authorization", "")
            if not auth.startswith("Bearer "):
                return jsonify({
                    "success": False,
                    "error": {"message": "Missing or invalid Authorization header"},
                }), 401

            token = auth.split(" ", 1)[1].strip()
            try:
                payload = jwt.decode(token, AUTH_SECRET, algorithms=["HS256"])
            except jwt.ExpiredSignatureError:
                return jsonify({
                    "success": False,
                    "error": {"message": "Token expired"},
                }), 401
            except Exception:
                return jsonify({
                    "success": False,
                    "error": {"message": "Invalid token"},
                }), 401

            if role and payload.get("role") != role:
                return jsonify({
                    "success": False,
                    "error": {"message": "Insufficient role permissions"},
                }), 403

            # Live DB check for admin accounts: immediately block deactivated coordinators
            # and keep admin_role / assigned_branches fresh.
            if payload.get("role") == "admin" and _admin_status_checker is not None:
                uid = payload.get("user_id")
                if uid:
                    live = _admin_status_checker(uid)
                    if not live:
                        return jsonify({
                            "success": False,
                            "error": {"message": "Admin account not found or deactivated"},
                        }), 401
                    if not live.get("Is_Active", True):
                        return jsonify({
                            "success": False,
                            "error": {
                                "code": "ACCOUNT_DEACTIVATED",
                                "message": "Your coordinator account has been deactivated. Contact the Placement Head.",
                            },
                        }), 401
                    live_role = str(live.get("Admin_Role") or "COORDINATOR").upper()
                    payload["admin_role"] = live_role
                    payload["admin_name"] = live.get("Name") or payload.get("email") or "Admin"
                    payload["assigned_branches"] = (
                        ["ALL"]
                        if live_role == "SUPER_ADMIN"
                        else parse_assigned_branches(live.get("Assigned_Branches"))
                    )

            if admin_roles:
                allowed_subroles = {r.upper() for r in admin_roles}
                current_subrole = str(payload.get("admin_role") or "").upper()
                if current_subrole not in allowed_subroles:
                    return jsonify({
                        "success": False,
                        "error": {
                            "code": "SUPER_ADMIN_REQUIRED",
                            "message": "This action requires Super Admin privileges",
                        },
                    }), 403

            request.jwt_payload = payload
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def admin_required(fn=None):
    """Convenience wrapper requiring any active admin JWT (`SUPER_ADMIN` or `COORDINATOR`)."""
    decorator = jwt_required("admin")
    return decorator(fn) if fn else decorator


def super_admin_required(fn=None):
    """Convenience wrapper requiring an active `SUPER_ADMIN` JWT."""
    decorator = jwt_required("admin", admin_roles=("SUPER_ADMIN",))
    return decorator(fn) if fn else decorator


def student_required(fn=None):
    """Convenience wrapper requiring a `student` JWT."""
    decorator = jwt_required("student")
    return decorator(fn) if fn else decorator
