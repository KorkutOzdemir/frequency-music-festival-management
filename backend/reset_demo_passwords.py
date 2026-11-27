import os

from pwdlib import PasswordHash
from app.database import get_connection

password_hasher = PasswordHash.recommended()

if os.getenv("ALLOW_DEMO_PASSWORD_RESET", "").lower() != "yes":
    raise SystemExit(
        "Set ALLOW_DEMO_PASSWORD_RESET=yes to explicitly enable this demo-only operation."
    )

accounts = {
    "admin@musicfest.com": os.getenv("DEMO_ADMIN_PASSWORD"),
    "alice@example.com": os.getenv("DEMO_ALICE_PASSWORD"),
    "john@example.com": os.getenv("DEMO_JOHN_PASSWORD"),
    "staff@musicfest.com": os.getenv("DEMO_STAFF_PASSWORD"),
}

missing_passwords = [email for email, password in accounts.items() if not password]
if missing_passwords:
    raise SystemExit(
        "Set a non-empty password for every demo account in the local environment."
    )

connection = get_connection()
cursor = connection.cursor()

try:
    for email, password in accounts.items():
        hashed_password = password_hasher.hash(password)

        cursor.execute("""
            UPDATE UserAccounts
            SET PasswordHash = ?
            WHERE Email = ?
        """, hashed_password, email)

        if cursor.rowcount != 1:
            raise Exception(f"Account not found or duplicated: {email}")

    connection.commit()
    print("All four accounts updated successfully!")

except Exception:
    connection.rollback()
    raise

finally:
    cursor.close()
    connection.close()
