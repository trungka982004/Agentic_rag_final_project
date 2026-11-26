import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# Load environment variables from source_code/Source/.env if present
_source_env = Path(__file__).resolve().parent.parent / ".env"
if _source_env.exists():
    load_dotenv(dotenv_path=_source_env)
load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError(
        "CRITICAL SECURITY CONFIGURATION: 'DATABASE_URL' environment variable is missing. "
        "Please specify DATABASE_URL in your .env file (see .env.example)."
    )

# Create database engine
engine = create_engine(DATABASE_URL)

# Session factory
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Declarative base class for models
Base = declarative_base()

# Dependency to get database session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
