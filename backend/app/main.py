import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.exceptions import AppHTTPException
from app.core.migrate import upgrade_database
from app.services.default_feedback_form import ensure_default_forms_for_all_orgs

settings = get_settings()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.app_env != "test":
        # Deploy only updates code. Apply schema changes here so Render does not
        # need a manual alembic command after every push.
        await asyncio.to_thread(upgrade_database)
        async with AsyncSessionLocal() as db:
            await ensure_default_forms_for_all_orgs(db)
            await db.commit()
        logger.info("Database is up to date and the default feedback form is ready.")
    yield


app = FastAPI(
    title="HR Attendance API",
    description="AI-Powered Smart Attendance & Workforce Management",
    version="1.0.0",
    lifespan=lifespan,
)

origins = ["*"] if settings.cors_origins == "*" else settings.cors_origins.split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.exception_handler(AppHTTPException)
async def app_exception_handler(_: Request, exc: AppHTTPException):
    return JSONResponse(status_code=exc.status_code, content=exc.detail)


@app.get("/health")
async def health():
    return {"status": "ok", "env": settings.app_env}


app.include_router(api_router, prefix="/api/v1")
