import logging
import os
import asyncio
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncGenerator

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.judge import (
    InvalidArtworkImage,
    Judge,
    UnsupportedArtworkFormat,
)
from app.private_storage import (
    InvalidArtworkReference,
    StorageAccessError,
    download_private_png,
)
from app.schemas.schemas import EvaluationRequest, EvaluationResponse

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
logger = logging.getLogger(__name__)
for http_logger_name in ("httpx", "httpx2", "httpcore", "httpcore2"):
    logging.getLogger(http_logger_name).setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncGenerator[None, None]:
    try:
        application.state.judge = Judge.load_from_environment()
    except Exception:
        logger.exception("Could not load the pretrained AI judge models")
        raise
    yield


app = FastAPI(
    title="Artist Arena Live — AI Judge Service",
    description="CPU inference service using local CLIP and LAION checkpoints.",
    version="0.2.0",
    lifespan=lifespan,
)

frontend_origins = [
    origin.strip()
    for origin in os.getenv("FRONTEND_URL", "http://localhost:3002").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=frontend_origins,
    allow_credentials=True,
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.exception_handler(Exception)
async def handle_unexpected_error(request: Request, error: Exception) -> JSONResponse:
    logger.exception("Unhandled request error for %s", request.url.path, exc_info=error)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
    )


@app.get("/health")
async def health_check() -> dict[str, str]:
    logger.debug("AI judge health check requested")
    return {
        "status": "healthy",
        "service": "artist-arena-live-ai-judge",
    }


@app.post("/evaluate", response_model=EvaluationResponse)
async def evaluate_battle(
    payload: EvaluationRequest,
    request: Request,
    api_key: str | None = Header(default=None, alias="x-ai-judge-api-key"),
) -> EvaluationResponse:
    expected_key = os.getenv("AI_JUDGE_API_KEY")
    if not expected_key:
        raise HTTPException(
            status_code=503,
            detail="AI Judge authentication is not configured",
        )
    if not api_key or not secrets.compare_digest(api_key, expected_key):
        raise HTTPException(status_code=401, detail="Invalid AI Judge API key")

    try:
        downloaded = await asyncio.gather(
            *(
                download_private_png(str(artist.private_url))
                for artist in payload.artists
            )
        )
    except InvalidArtworkReference as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except StorageAccessError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error

    artwork_contents = {
        str(artist.artist_id): image_bytes
        for artist, image_bytes in zip(payload.artists, downloaded, strict=True)
    }
    try:
        return await asyncio.to_thread(
            request.app.state.judge.evaluate,
            payload,
            artwork_contents,
        )
    except UnsupportedArtworkFormat as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    except InvalidArtworkImage as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except Exception as error:
        logger.exception(
            "Model inference failed for battle %s",
            payload.battle_id,
            exc_info=error,
        )
        raise HTTPException(
            status_code=503,
            detail="AI model inference failed",
        ) from error
