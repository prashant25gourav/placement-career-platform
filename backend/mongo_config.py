"""MongoDB Atlas helpers for automation audit logs and GridFS PDF storage.

Defaults to database `placement_platform` and collection `activity_logs`.
All automation events follow the canonical flat JSON contract:
  {
    "activity_type": "ELIGIBILITY_RECOMPUTED | DUPLICATE_BLOCKED | TIER_POLICY_BLOCKED |
                      RESUME_PARSED | RESUME_VERIFIED | ACADEMIC_VERIFIED |
                      SLOTS_ALLOCATED | OFFER_APPROVED | BROADCAST_SENT",
    "actor_role": "student | admin | system",
    "actor_id": int | str,
    "entity_type": "drive | student | resume | application | interview | offer",
    "entity_id": int | str,
    "summary": "Human-readable single-line summary",
    "metadata": {},
    "timestamp": "ISO-8601 UTC"
  }

When MongoDB is unreachable, audit logging helpers degrade gracefully, while
GridFS file uploads require a reachable MongoDB server and return HTTP 503.
"""

import os
from datetime import datetime, timezone
import gridfs
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/")
MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "placement_platform")
MONGO_ACTIVITY_COLLECTION = os.getenv("MONGO_ACTIVITY_COLLECTION", "activity_logs")

try:
    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
    mongo_db = client[MONGO_DB_NAME]
    activity_collection = mongo_db[MONGO_ACTIVITY_COLLECTION]
    fs = gridfs.GridFS(mongo_db)
    try:
        activity_collection.create_index([("timestamp", -1)])
        activity_collection.create_index([("activity_type", 1)])
    except Exception:
        pass
except Exception:
    client = None
    mongo_db = None
    activity_collection = None
    fs = None


def is_mongo_connected():
    """Return True if a MongoDB client and collection handle were initialized."""
    return activity_collection is not None


def save_file_to_mongo(file_obj, filename, content_type=None):
    """Store a file-like object in MongoDB GridFS and return its string ObjectId."""
    if fs is None:
        raise RuntimeError("MongoDB GridFS is not connected.")
    kwargs = {"filename": filename}
    if content_type:
        kwargs["content_type"] = content_type
    file_id = fs.put(file_obj, **kwargs)
    return str(file_id)


def get_file_from_mongo(file_id):
    """Fetch a GridFS file by string ObjectId and return the GridOut stream."""
    if fs is None:
        raise RuntimeError("MongoDB GridFS is not connected.")
    from bson.objectid import ObjectId
    return fs.get(ObjectId(file_id))


def delete_file_from_mongo(file_id):
    """Delete a GridFS file by string ObjectId (best-effort helper)."""
    if fs is None:
        return False
    from bson.objectid import ObjectId
    fs.delete(ObjectId(file_id))
    return True


def log_automation_event(
    activity_type,
    actor_role="system",
    actor_id=0,
    entity_type="drive",
    entity_id=None,
    summary="",
    metadata=None,
):
    """Insert a structured audit event matching Section 3 of ARCHITECTURE_AND_API.md."""
    if activity_collection is None:
        return None

    document = {
        "activity_type": str(activity_type),
        "actor_role": str(actor_role),
        "actor_id": actor_id,
        "entity_type": str(entity_type),
        "entity_id": entity_id,
        "summary": str(summary),
        "metadata": metadata or {},
        "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }

    try:
        return activity_collection.insert_one(document)
    except Exception:
        return None


def log_activity(
    student_id,
    activity_type,
    description,
    module,
    api,
    method,
    extra_data=None,
    role="student",
    entity_type="student",
    entity_id=None,
):
    """Backward-compatible wrapper that writes using the canonical event schema."""
    return log_automation_event(
        activity_type=activity_type,
        actor_role=role,
        actor_id=student_id,
        entity_type=entity_type,
        entity_id=entity_id if entity_id is not None else student_id,
        summary=description,
        metadata={
            **(extra_data or {}),
            "module": module,
            "api": api,
            "method": method,
        },
    )


def get_recent_activities(limit=50, activity_type=None):
    """Return newest-first audit events, optionally filtered by `activity_type`."""
    if activity_collection is None:
        return []
    try:
        query = {}
        if activity_type:
            query["$or"] = [
                {"activity_type": activity_type},
                {"activity.type": activity_type},
            ]
        docs = list(activity_collection.find(query).sort("timestamp", -1).limit(int(limit)))
        normalized = []
        for d in docs:
            doc_id = str(d.pop("_id", ""))
            ts = d.get("timestamp")
            if isinstance(ts, datetime):
                ts = ts.isoformat().replace("+00:00", "Z")
            # Support both canonical flat schema and any legacy nested documents
            if "activity_type" in d:
                normalized.append({
                    "id": doc_id,
                    "activity_type": d.get("activity_type"),
                    "actor_role": d.get("actor_role", "system"),
                    "actor_id": d.get("actor_id"),
                    "entity_type": d.get("entity_type"),
                    "entity_id": d.get("entity_id"),
                    "summary": d.get("summary", ""),
                    "metadata": d.get("metadata") or {},
                    "timestamp": ts,
                })
            else:
                legacy_act = d.get("activity") or {}
                legacy_stu = d.get("student") or {}
                legacy_sys = d.get("system") or {}
                normalized.append({
                    "id": doc_id,
                    "activity_type": legacy_act.get("type", "EVENT"),
                    "actor_role": legacy_stu.get("role", "system"),
                    "actor_id": legacy_stu.get("id"),
                    "entity_type": legacy_sys.get("module", "system"),
                    "entity_id": None,
                    "summary": legacy_act.get("description", ""),
                    "metadata": d.get("metadata") or {},
                    "timestamp": ts,
                })
        return normalized
    except Exception:
        return []


def get_activity_count(activity_type=None):
    """Return total document count (optionally filtered by activity_type)."""
    if activity_collection is None:
        return 0
    try:
        if not activity_type:
            return int(activity_collection.count_documents({}))
        return int(activity_collection.count_documents({
            "$or": [
                {"activity_type": activity_type},
                {"activity.type": activity_type},
            ]
        }))
    except Exception:
        return 0
