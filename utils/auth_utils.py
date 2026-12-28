import sqlite3
import hashlib
import hmac
import os

from werkzeug.security import check_password_hash, generate_password_hash

DB_PATH = os.path.join(os.getcwd(), 'users.db')

# Initialize database and tables

def init_db():
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        # Create users table with admin flag and timestamp
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                is_admin INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # Create summaries table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS summaries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                original_text TEXT,
                summary TEXT,
                format TEXT,
                length TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        ''')
        conn.commit()


def hash_password(password):
    """Hashes a password with a per-user salt."""
    return generate_password_hash(password)


def is_legacy_hash(stored):
    """True for the unsalted SHA-256 hex digests used by older accounts."""
    return len(stored) == 64 and '$' not in stored


def verify_password(stored, password):
    if is_legacy_hash(stored):
        digest = hashlib.sha256(password.encode()).hexdigest()
        return hmac.compare_digest(stored, digest)
    return check_password_hash(stored, password)


def register_user(email, password):
    """Registers a new user with hashed password."""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT 1 FROM users WHERE email = ?", (email,))
    if cursor.fetchone():
        conn.close()
        return False

    hashed_pw = hash_password(password)
    cursor.execute(
        "INSERT INTO users (email, password) VALUES (?, ?)",
        (email, hashed_pw)
    )
    conn.commit()
    conn.close()
    return True


def ensure_account(email, password, admin=False):
    """Creates the account if both values are set and it does not exist yet."""
    email, password = (email or "").strip(), password or ""
    if not email or not password:
        return
    register_user(email, password)
    if admin:
        with sqlite3.connect(DB_PATH) as conn:
            conn.execute("UPDATE users SET is_admin = 1 WHERE email = ?", (email,))


def validate_user(email, password):
    """Validates credentials and returns user row or None.

    Accounts still on the old SHA-256 hash are upgraded on successful login.
    """
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, password FROM users WHERE email = ?", (email,))
        row = cursor.fetchone()
        if not row or not verify_password(row[1], password):
            return None

        if is_legacy_hash(row[1]):
            cursor.execute(
                "UPDATE users SET password = ? WHERE id = ?",
                (hash_password(password), row[0])
            )
            conn.commit()

        cursor.execute("SELECT * FROM users WHERE id = ?", (row[0],))
        return cursor.fetchone()


def get_user_by_email(email):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
        return cursor.fetchone()


def get_user_id(email):
    user = get_user_by_email(email)
    return user[0] if user else None


def is_admin(email):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT is_admin FROM users WHERE email = ?", (email,))
        result = cursor.fetchone()
        return result[0] == 1 if result else False


def save_summary(user_id, original_text, summary_text, fmt, length):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO summaries (user_id, original_text, summary, format, length) VALUES (?, ?, ?, ?, ?)",
            (user_id, original_text, summary_text, fmt, length)
        )
        conn.commit()


def get_user_summaries(user_id):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT original_text, summary, format, length, created_at FROM summaries WHERE user_id = ? ORDER BY created_at DESC",
            (user_id,)
        )
        return cursor.fetchall()
