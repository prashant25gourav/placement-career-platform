"""MongoDB Atlas helpers for audit/automation event logs and GridFS file storage.

Defaults to database `placement_platform` and collection `activity_logs`.
When MongoDB is unreachable, helpers degrade gracefully (returning None / [] / 0)
so core relational API routes keep operating smoothly.
"""

import os
from datetime import datetime, timezone
import gridfs
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv('MONGO_URI', 'mongodb://localhost:27017/')
MONGO_DB_NAME = os.getenv('MONGO_DB_NAME', 'placement_platform')
MONGO_ACTIVITY_COLLECTION = os.getenv('MONGO_ACTIVITY_COLLECTION', 'activity_logs')

try:
    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
    mongo_db = client[MONGO_DB_NAME]
    activity_collection = mongo_db[MONGO_ACTIVITY_COLLECTION]
    fs = gridfs.GridFS(mongo_db)
    try:
        activity_collection.create_index([('timestamp', -1)])
        activity_collection.create_index([('activity.type', 1)])
    except Exception:
        # Indexing is optional; ignore permission or startup errors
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


def log_activity(
    student_id,
    activity_type,
    description,
    module,
    api,
    method,
    extra_data=None,
    role="student",
):
    """Insert a structured activity/audit document into MongoDB Atlas."""
    if activity_collection is None:
        return None

    document = {
        "student": {"id": student_id, "role": role},
        "activity": {"type": activity_type, "description": description},
        "system": {"module": module, "api": api, "method": method},
        "metadata": extra_data or {},
        "timestamp": datetime.now(timezone.utc),
    }

    try:
        return activity_collection.insert_one(document)
    except Exception:
        return None


def log_automation_event(event_type, service_name, description, metadata=None, actor_id="system", actor_role="automation"):
    """Log an event emitted by one of the `services/*.py` automation modules.

    Used by eligibility, duplicate_check, resume_parser, and slot_allocator
    so all automated decisions are auditable in MongoDB Atlas.
    """
    return log_activity(
        student_id=actor_id,
        activity_type=event_type,
        description=description,
        module=f"automation.{service_name}",
        api=f"service://{service_name}",
        method="INTERNAL",
        extra_data=metadata or {},
        role=actor_role,
    )


def get_recent_activities(limit=20, activity_type=None):
    """Return newest-first activity/automation logs, optionally filtered by type."""
    if activity_collection is None:
        return []
    try:
        query = {}
        if activity_type:
            query["activity.type"] = activity_type
        docs = list(activity_collection.find(query).sort("timestamp", -1).limit(int(limit)))
        for d in docs:
            d['id'] = str(d.pop('_id', ''))
            ts = d.get('timestamp')
            if isinstance(ts, datetime):
                d['timestamp'] = ts.isoformat().replace('+00:00', 'Z')
        return docs
    except Exception:
        return []


def get_activity_count(activity_type=None):
    """Return total document count (optionally filtered by activity type)."""
    if activity_collection is None:
        return 0
    try:
        query = {"activity.type": activity_type} if activity_type else {}
        return int(activity_collection.count_documents(query))
    except Exception:
        return 0
