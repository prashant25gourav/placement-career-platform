"""Notification helper (services/notifications.py).

Centralizes inserts into the MySQL `NOTIFICATION` table for automated
placement events (drives, verification decisions, interviews, offers,
and admin broadcasts).
"""


def create_notification(
    cursor,
    db,
    category,
    title,
    message,
    target_student_id=None,
    target_branch=None,
    commit=True,
):
    """Insert a targeted, branch-level, or global notification row.

    Args:
        category: One of `'Drive'`, `'Verification'`, `'Interview'`, `'Offer'`, `'Broadcast'`.
        target_student_id: Specific student ID, or `None` for branch/global broadcast.
        target_branch: Branch code (e.g. `'CSE'`), or `None` for all branches.
    """
    valid_categories = ("Drive", "Verification", "Interview", "Offer", "Broadcast")
    if category not in valid_categories:
        raise ValueError(f"Invalid notification category '{category}'. Must be one of {valid_categories}.")

    cursor.execute(
        """
        INSERT INTO NOTIFICATION (Target_Student_ID, Target_Branch, Category, Title, Message, Is_Read)
        VALUES (%s, %s, %s, %s, %s, FALSE)
        """,
        (target_student_id, target_branch, category, str(title)[:150], str(message)),
    )
    if commit:
        db.commit()
    return cursor.lastrowid
