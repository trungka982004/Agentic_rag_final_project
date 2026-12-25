import hashlib
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Query, Request, status
from fastapi.security import OAuth2PasswordBearer
try:
    import jwt as pyjwt
except ImportError:
    from jose import jwt as pyjwt
from passlib.context import CryptContext
from sqlalchemy import func
from sqlalchemy.orm import Session
from backend.database import get_db
from backend.models import User

# Load environment variables
_source_env = Path(__file__).resolve().parent.parent / ".env"
if _source_env.exists():
    load_dotenv(dotenv_path=_source_env)
load_dotenv()

SECRET_KEY = os.getenv("JWT_SECRET")
if not SECRET_KEY:
    raise RuntimeError(
        "CRITICAL SECURITY CONFIGURATION: 'JWT_SECRET' environment variable is missing. "
        "Please specify a secure JWT_SECRET in your .env configuration file."
    )
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

# Password hashing context
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Prefix used when pre-hashing passwords >72 UTF-8 bytes so bcrypt never silently truncates (M-02)
_SHA256_BCRYPT_PREFIX = "sha256$"
_BCRYPT_MAX_BYTES = 72

# OAuth2 scheme for extracting token
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not isinstance(plain_password, str) or not isinstance(hashed_password, str):
        return False
    pw_bytes = plain_password.encode("utf-8")
    if hashed_password.startswith(_SHA256_BCRYPT_PREFIX):
        digest = hashlib.sha256(pw_bytes).hexdigest()
        return pwd_context.verify(digest, hashed_password[len(_SHA256_BCRYPT_PREFIX):])
    # Reject >72-byte inputs against legacy raw bcrypt hashes to prevent suffix truncation bypass
    if len(pw_bytes) > _BCRYPT_MAX_BYTES:
        return False
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    pw_bytes = password.encode("utf-8")
    if len(pw_bytes) > _BCRYPT_MAX_BYTES:
        digest = hashlib.sha256(pw_bytes).hexdigest()
        return _SHA256_BCRYPT_PREFIX + pwd_context.hash(digest)
    return pwd_context.hash(password)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = pyjwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def verify_token(token: str) -> Optional[str]:
    """Decode JWT token and return normalized subject email, or None if invalid."""
    if not token:
        return None
    try:
        payload = pyjwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email = payload.get("sub")
        if not email or not isinstance(email, str):
            return None
        return email
    except Exception:
        return None


def _lookup_user_by_email(db: Session, email: str) -> Optional[User]:
    user = db.query(User).filter(User.email == email).first()
    if user is None:
        normalized = email.strip().lower()
        user = db.query(User).filter(func.lower(User.email) == normalized).first()
    return user


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    email = verify_token(token)
    if email is None:
        raise credentials_exception

    user = _lookup_user_by_email(db, email)
    if user is None:
        raise credentials_exception
    return user


def get_current_user_from_header_or_query(
    request: Request,
    token: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate via Authorization: Bearer <jwt> header OR ?token=<jwt> query param (for <img>/<embed> URLs)."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    raw_token: Optional[str] = None
    auth_header = request.headers.get("authorization") or request.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        raw_token = auth_header.split(" ", 1)[1].strip()
    elif token:
        raw_token = token.strip()

    if not raw_token:
        raise credentials_exception

    email = verify_token(raw_token)
    if email is None:
        raise credentials_exception

    user = _lookup_user_by_email(db, email)
    if user is None:
        raise credentials_exception
    return user
