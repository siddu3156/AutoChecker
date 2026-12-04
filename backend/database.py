from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, DeclarativeBase
import os

# ---------------------------------------------------------------------------
# Database configuration
# ---------------------------------------------------------------------------
# Uses SQLite by default (no MySQL needed).
# To use MySQL, set DATABASE_URL in .env:
#   DATABASE_URL=mysql+pymysql://user:pass@localhost:3306/autoeval
# ---------------------------------------------------------------------------

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./autoeval.db")

if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
        echo=False,
    )

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.close()
else:
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_recycle=3600,
        echo=False,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    """Dependency injector that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _run_safe_migrations():
    """
    Idempotent schema migrations for existing SQLite/SQL databases.
    Preserves all existing rows and migrates legacy plaintext share tokens
    into SHA-256 hashes.
    """
    import hashlib
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "shared_evaluations" in inspector.get_table_names():
        existing_cols = {col["name"] for col in inspector.get_columns("shared_evaluations")}
        alter_statements = []
        if "token_hash" not in existing_cols:
            alter_statements.append("ALTER TABLE shared_evaluations ADD COLUMN token_hash VARCHAR(128)")
        if "email_delivery_status" not in existing_cols:
            alter_statements.append("ALTER TABLE shared_evaluations ADD COLUMN email_delivery_status VARCHAR(50) DEFAULT 'pending'")
        if "email_error" not in existing_cols:
            alter_statements.append("ALTER TABLE shared_evaluations ADD COLUMN email_error TEXT")
        if "last_sent_at" not in existing_cols:
            alter_statements.append("ALTER TABLE shared_evaluations ADD COLUMN last_sent_at DATETIME")
        if "revoked_at" not in existing_cols:
            alter_statements.append("ALTER TABLE shared_evaluations ADD COLUMN revoked_at DATETIME")
        if "encrypted_token" not in existing_cols:
            alter_statements.append("ALTER TABLE shared_evaluations ADD COLUMN encrypted_token TEXT")

        with engine.begin() as conn:
            for stmt in alter_statements:
                conn.execute(text(stmt))

            # Ensure unique index on token_hash if supported
            if "token_hash" not in existing_cols:
                conn.execute(
                    text("CREATE UNIQUE INDEX IF NOT EXISTS ix_shared_evaluations_token_hash ON shared_evaluations (token_hash)")
                )

            # Migrate any existing plaintext share_token values to SHA-256 hashes
            rows = conn.execute(
                text("SELECT id, share_token, token_hash FROM shared_evaluations")
            ).fetchall()
            for row_id, old_token, cur_hash in rows:
                if not cur_hash and old_token:
                    hashed = hashlib.sha256(old_token.encode("utf-8")).hexdigest()
                    conn.execute(
                        text("UPDATE shared_evaluations SET token_hash = :h, share_token = :h WHERE id = :rid"),
                        {"h": hashed, "rid": row_id},
                    )


def init_db():
    """Create all tables and apply safe column migrations. Called on application startup."""
    # Import models here so SQLAlchemy discovers them
    import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    _run_safe_migrations()
