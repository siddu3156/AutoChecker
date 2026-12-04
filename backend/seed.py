"""
Seed script: Creates database tables and an admin account.
Run once: python seed.py
"""
import os
from dotenv import load_dotenv
load_dotenv()

from database import init_db, SessionLocal
from models import User, UserRole
from auth import hash_password

def main():
    print("[Seed] Creating database tables...")
    init_db()
    print("[Seed] Tables created successfully.")

    db = SessionLocal()
    try:
        admin_email = os.getenv("ADMIN_EMAIL", "admin@autoeval.in")
        admin_password = os.getenv("ADMIN_PASSWORD", "admin@3156")

        existing = db.query(User).filter(User.email == admin_email).first()
        if existing:
            print(f"[Seed] Admin account already exists: {admin_email}")
        else:
            admin = User(
                email=admin_email,
                hashed_password=hash_password(admin_password),
                role=UserRole.admin,
                is_active=True,
            )
            db.add(admin)
            db.commit()
            print(f"[Seed] Admin account created: {admin_email}")
        print("[Seed] Done.")
    finally:
        db.close()

if __name__ == "__main__":
    main()
