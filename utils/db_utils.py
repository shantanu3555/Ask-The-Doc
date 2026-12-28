import sqlite3
from collections import defaultdict
from datetime import datetime, timedelta
import os

DB_PATH = os.path.join(os.getcwd(), 'users.db')

def get_connection():
    return sqlite3.connect(DB_PATH)


# ================================
# User Role & Management
# ================================

def promote_user_to_admin(user_id):
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE users SET is_admin = 1 WHERE id = ?", (user_id,))
        conn.commit()

def demote_user_from_admin(user_id):
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE users SET is_admin = 0 WHERE id = ?", (user_id,))
        conn.commit()

def delete_user_by_id(user_id):
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM users WHERE id = ?", (user_id,))
        cursor.execute("DELETE FROM summaries WHERE user_id = ?", (user_id,))
        conn.commit()

def get_all_users():
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, email, is_admin, created_at FROM users")
        users = cursor.fetchall()
        return users


# ================================
# Analytics Stats
# ================================

def get_total_users():
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM users")
        return cursor.fetchone()[0]

def get_total_admins():
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM users WHERE is_admin = 1")
        return cursor.fetchone()[0]

def get_total_summaries():
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM summaries")
        return cursor.fetchone()[0]

def get_summary_count_by_date(days=7):
    conn = get_connection()
    cursor = conn.cursor()

    end_date = datetime.now().date()
    start_date = end_date - timedelta(days=days - 1)

    cursor.execute("""
        SELECT DATE(created_at), COUNT(*) 
        FROM summaries 
        WHERE DATE(created_at) BETWEEN ? AND ?
        GROUP BY DATE(created_at)
        ORDER BY DATE(created_at)
    """, (start_date.isoformat(), end_date.isoformat()))

    raw_data = cursor.fetchall()
    conn.close()

    # Fill in missing dates
    date_counts = defaultdict(int, {row[0]: row[1] for row in raw_data})
    full_data = {}
    for i in range(days):
        date = (start_date + timedelta(days=i)).isoformat()
        full_data[date] = date_counts[date]

    return full_data


# ================================
# Insights
# ================================

def get_user_registration_trends(days=7):
    conn = get_connection()
    cursor = conn.cursor()
    query = '''
        SELECT DATE(created_at) as reg_date, COUNT(*) as count
        FROM users
        WHERE DATE(created_at) >= DATE('now', ?)
        GROUP BY reg_date
        ORDER BY reg_date ASC
    '''
    cursor.execute(query, (f'-{days} days',))
    results = cursor.fetchall()
    conn.close()
    return results

def get_active_user_stats():
    conn = get_connection()
    cursor = conn.cursor()
    query = '''
        SELECT COUNT(DISTINCT user_id) FROM summaries
        WHERE DATE(created_at) >= DATE('now', '-7 days')
    '''
    cursor.execute(query)
    active_users = cursor.fetchone()[0]

    query_total = 'SELECT COUNT(*) FROM users'
    cursor.execute(query_total)
    total_users = cursor.fetchone()[0]

    conn.close()
    return {"active": active_users, "total": total_users}

def get_format_usage_stats():
    conn = get_connection()
    cursor = conn.cursor()
    query = '''
        SELECT format, COUNT(*) as count
        FROM summaries
        GROUP BY format
    '''
    cursor.execute(query)
    results = cursor.fetchall()
    conn.close()
    return results

def get_top_active_users(limit=5):
    conn = get_connection()
    cursor = conn.cursor()
    query = '''
        SELECT users.email, COUNT(summaries.id) as summary_count
        FROM users
        JOIN summaries ON users.id = summaries.user_id
        GROUP BY users.id
        ORDER BY summary_count DESC
        LIMIT ?
    '''
    cursor.execute(query, (limit,))
    results = cursor.fetchall()
    conn.close()
    return results
