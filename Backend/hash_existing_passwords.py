"""
Idempotent migration script: hashes any plaintext password_hash values in
public.portal_users using Argon2id (argon2-cffi).

Usage (from repo root):
    python Backend/hash_existing_passwords.py
"""
import sys
from pathlib import Path
from argon2 import PasswordHasher

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from Backend.app.db import get_conn  # noqa: E402

ph = PasswordHasher()


def main():
    hashed = 0
    skipped = 0
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, password_hash FROM public.portal_users")
            rows = cur.fetchall()
            for row in rows:
                current = row["password_hash"] or "123456"
                if isinstance(current, str) and current.startswith("$argon2"):
                    skipped += 1
                    continue
                new_hash = ph.hash(current)
                cur.execute(
                    "UPDATE public.portal_users SET password_hash = %s, updated_at = NOW() WHERE id = %s",
                    (new_hash, row["id"]),
                )
                hashed += 1
        conn.commit()
    print(f"Done. Hashed: {hashed} | Already Argon2: {skipped} | Total: {hashed + skipped}")


if __name__ == "__main__":
    main()
