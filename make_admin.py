import sqlite3
import sys

if len(sys.argv) != 2:
    sys.exit("Usage: python make_admin.py <email>")

conn = sqlite3.connect("users.db")
cursor = conn.cursor()

email = sys.argv[1]
cursor.execute("UPDATE users SET is_admin = 1 WHERE email = ?", (email,))
conn.commit()

if cursor.rowcount:
    print(f"{email} has been granted admin privileges.")
else:
    print(f"No account found for {email}. Register it first.")

conn.close()
