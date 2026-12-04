"""
AutoEval FastAPI Application
Entry point: uvicorn server:app --host 0.0.0.0 --port 8000 --reload
"""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

_ENV_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
load_dotenv(_ENV_FILE, override=True)

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------
app = FastAPI(
    title="AutoEval API",
    description=(
        "AI-assisted handwritten answer-sheet evaluation platform. "
        "Integrates PaddleOCR-VL, SBERT, and OpenCLIP for automated marking."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ---------------------------------------------------------------------------
# CORS — restrict to frontend origin in production
# ---------------------------------------------------------------------------
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN, "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Serve uploaded files statically (protected paths require auth in production)
# ---------------------------------------------------------------------------
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

app.mount("/files", StaticFiles(directory=UPLOAD_DIR), name="files")

# ---------------------------------------------------------------------------
# Custom Exception Handlers
# ---------------------------------------------------------------------------
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    clean_errors = []
    for err in exc.errors():
        clean_err = {k: (str(v) if k == "input" and isinstance(v, bytes) else v) for k, v in err.items()}
        clean_errors.append(clean_err)
    print(f"[Validation Error] {clean_errors}")
    return JSONResponse(status_code=422, content={"detail": clean_errors})


# ---------------------------------------------------------------------------
# Include routers
# ---------------------------------------------------------------------------
from routers.auth_router import router as auth_router
from routers.exam_router import router as exam_router
from routers.submission_router import router as submission_router
from routers.evaluation_router import router as evaluation_router
from routers.history_router import router as history_router
from routers.folders_router import router as folders_router
from routers.admin_router import router as admin_router
from routers.report_router import router as report_router
from routers.share_router import router as share_router
from routers.contact_router import router as contact_router

app.include_router(auth_router)
app.include_router(exam_router)
app.include_router(submission_router)
app.include_router(evaluation_router)
app.include_router(history_router)
app.include_router(folders_router)
app.include_router(admin_router)
app.include_router(report_router)
app.include_router(share_router)
app.include_router(contact_router)

# ---------------------------------------------------------------------------
# Startup: initialise database tables
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def on_startup():
    try:
        from database import init_db
        init_db()
        print("[AutoEval] Database tables verified.")
    except Exception as e:
        print(f"[AutoEval] WARNING: Database initialisation failed: {e}")
        print("[AutoEval] Make sure MySQL is running and credentials in .env are correct.")
        print("[AutoEval] Run: python seed.py to create tables and admin account.")


# ---------------------------------------------------------------------------
# Health check
# ---------------------------------------------------------------------------
@app.get("/health", tags=["System"])
def health():
    return {"status": "ok", "version": "1.0.0"}