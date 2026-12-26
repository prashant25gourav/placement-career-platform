"""Authentication helpers: JWT creation and role-based route decorators.

Centralizes JWT signing/verification for the Flask API.
Set `AUTH_SECRET` in environment variables for production deployments.
"""

import os
from functools import wraps
from datetime import datetime, timedelta, timezone
import jwt
from flask import request, jsonify
from dotenv import load_dotenv

load_dotenv()

AUTH_SECRET = os.getenv('AUTH_SECRET', 'dev-change-me')


def create_token(role: str, user_id=None, email: str = None, usn: str = None, expires_delta: timedelta = None):
    """Create a signed HS256 JWT containing role and optional user identity claims."""
    if expires_delta is None:
        expires_delta = timedelta(hours=12)

    now = datetime.now(timezone.utc)
    payload = {
        'role': role,
        'exp': now + expires_delta,
        'iat': now,
    }
    if user_id is not None:
        payload['user_id'] = user_id
    if email:
        payload['email'] = str(email).strip().lower()
    if usn:
        payload['usn'] = str(usn).strip().upper()

    token = jwt.encode(payload, AUTH_SECRET, algorithm='HS256')
    if isinstance(token, bytes):
        token = token.decode('utf-8')
    return token


def jwt_required(role: str = None):
    """Protect an endpoint with `Authorization: Bearer <token>`.

    Usage:
      @jwt_required()           # any authenticated user (student or admin)
      @jwt_required('admin')    # admin/faculty only
      @jwt_required('student')  # student only
    """
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            auth = request.headers.get('Authorization', '')
            if not auth.startswith('Bearer '):
                return jsonify({
                    'success': False,
                    'error': {'message': 'Missing or invalid Authorization header'}
                }), 401

            token = auth.split(' ', 1)[1].strip()
            try:
                payload = jwt.decode(token, AUTH_SECRET, algorithms=['HS256'])
            except jwt.ExpiredSignatureError:
                return jsonify({
                    'success': False,
                    'error': {'message': 'Token expired'}
                }), 401
            except Exception:
                return jsonify({
                    'success': False,
                    'error': {'message': 'Invalid token'}
                }), 401

            if role and payload.get('role') != role:
                return jsonify({
                    'success': False,
                    'error': {'message': 'Insufficient role permissions'}
                }), 403

            request.jwt_payload = payload
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def admin_required(fn=None):
    """Convenience wrapper requiring an `admin` (faculty/coordinator) JWT."""
    decorator = jwt_required('admin')
    return decorator(fn) if fn else decorator


def student_required(fn=None):
    """Convenience wrapper requiring a `student` JWT."""
    decorator = jwt_required('student')
    return decorator(fn) if fn else decorator
