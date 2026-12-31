from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.exceptions import AppHTTPException
from app.services.default_feedback_form import ensure_default_forms_for_all_orgs

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.app_env != "test":
        try:
            async with AsyncSessionLocal() as db:
                await ensure_default_forms_for_all_orgs(db)
                await db.commit()
        except Exception:
            # Local databases created before the latest migration still start;
            # the next request that needs the default form will retry.
            pass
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
