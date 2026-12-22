import math
import os
import threading
import time
from datetime import datetime, timezone
from io import BytesIO

from PIL import Image, UnidentifiedImageError
import torch

from app.aesthetic_model import (
    LAION_CHECKPOINT_NAME,
    LAION_CHECKPOINT_REVISION,
    AestheticModel,
)
from app.clip_model import CLIP_CHECKPOINT, CLIP_MODEL_NAME, ClipModel
from app.schemas.schemas import (
    ArtistEvaluation,
    EvaluationRequest,
    EvaluationResponse,
    EvaluationWeights,
    ModelMetadata,
    ScoreValue,
)


MAX_IMAGE_PIXELS = 40_000_000
LAION_RAW_SCORE_MIN = 1.0
LAION_RAW_SCORE_MAX = 10.0


class UnsupportedArtworkFormat(Exception):
    pass


class InvalidArtworkImage(Exception):
    pass


def normalize_clip_cosine(raw_score: float) -> float:
    if not math.isfinite(raw_score):
        raise ValueError("CLIP returned a non-finite similarity score")
    return round(min(100.0, max(0.0, (raw_score + 1.0) * 50.0)), 2)


def normalize_aesthetic_score(raw_score: float) -> float:
    if not math.isfinite(raw_score):
        raise ValueError("LAION returned a non-finite aesthetic score")
    clamped = min(LAION_RAW_SCORE_MAX, max(LAION_RAW_SCORE_MIN, raw_score))
    return round(
        (clamped - LAION_RAW_SCORE_MIN)
        / (LAION_RAW_SCORE_MAX - LAION_RAW_SCORE_MIN)
        * 100.0,
        2,
    )


def _load_png(contents: bytes) -> Image.Image:
    try:
        with Image.open(BytesIO(contents)) as image:
            if image.format != "PNG":
                raise UnsupportedArtworkFormat("Artwork must be a PNG image")
            width, height = image.size
            if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
                raise InvalidArtworkImage(
                    "Artwork dimensions exceed the 40-megapixel processing limit"
                )
            image.verify()
        with Image.open(BytesIO(contents)) as image:
            return image.convert("RGB")
    except UnsupportedArtworkFormat:
        raise
    except InvalidArtworkImage:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise InvalidArtworkImage("Artwork is not a valid, readable PNG image") from error


def _read_weight(name: str, default: float) -> float:
    raw_value = os.getenv(name)
    if raw_value is None:
        return default
    try:
        value = float(raw_value)
    except ValueError as error:
        raise RuntimeError(f"{name} must be a number") from error
    if not math.isfinite(value) or value < 0.0 or value > 1.0:
        raise RuntimeError(f"{name} must be between 0 and 1")
    return value


class Judge:
    def __init__(
        self,
        clip_model: ClipModel,
        aesthetic_model: AestheticModel,
        topic_weight: float,
        aesthetic_weight: float,
    ) -> None:
        if not math.isclose(topic_weight + aesthetic_weight, 1.0, abs_tol=1e-6):
            raise RuntimeError("AI judge score weights must sum to 1")
        self.clip_model = clip_model
        self.aesthetic_model = aesthetic_model
        self.topic_weight = topic_weight
        self.aesthetic_weight = aesthetic_weight
        self.inference_lock = threading.Lock()

    @classmethod
    def load_from_environment(cls) -> "Judge":
        topic_weight = _read_weight("TOPIC_RELEVANCE_WEIGHT", 0.5)
        aesthetic_weight = _read_weight("AESTHETIC_WEIGHT", 0.5)
        torch.set_num_threads(int(os.getenv("TORCH_NUM_THREADS", "2")))
        return cls(
            ClipModel(),
            AestheticModel(),
            topic_weight,
            aesthetic_weight,
        )

    def evaluate(
        self,
        request: EvaluationRequest,
        artwork_contents: dict[str, bytes],
    ) -> EvaluationResponse:
        images = [
            (artist, _load_png(artwork_contents[str(artist.artist_id)]))
            for artist in request.artists
        ]
        started_at = time.perf_counter()
        with self.inference_lock:
            text_embedding = self.clip_model.encode_text(request.topic)
            artist_scores: list[ArtistEvaluation] = []
            for artist, image in images:
                image_embedding = self.clip_model.encode_image(image)
                raw_clip_score = float(
                    (image_embedding @ text_embedding.transpose(0, 1)).item()
                )
                raw_aesthetic_score = self.aesthetic_model.predict(image_embedding)
                clip_score = normalize_clip_cosine(raw_clip_score)
                aesthetic_score = normalize_aesthetic_score(raw_aesthetic_score)
                combined_score = round(
                    clip_score * self.topic_weight
                    + aesthetic_score * self.aesthetic_weight,
                    2,
                )
                artist_scores.append(
                    ArtistEvaluation(
                        artist_id=artist.artist_id,
                        topic_relevance=ScoreValue(
                            raw=round(raw_clip_score, 6),
                            score_0_to_100=clip_score,
                        ),
                        aesthetic=ScoreValue(
                            raw=round(raw_aesthetic_score, 6),
                            score_0_to_100=aesthetic_score,
                        ),
                        combined_score_0_to_100=combined_score,
                    )
                )

        return EvaluationResponse(
            battle_id=request.battle_id,
            topic=request.topic,
            status="SUCCEEDED",
            artists=artist_scores,
            weights=EvaluationWeights(
                topic_relevance=self.topic_weight,
                aesthetic=self.aesthetic_weight,
            ),
            normalization={
                "topic_relevance": (
                    "CLIP normalized cosine is mapped from its theoretical [-1, 1] "
                    "range to [0, 100] and clamped."
                ),
                "aesthetic": (
                    "LAION raw 1-10 preference prediction is linearly mapped to "
                    "[0, 100] and clamped."
                ),
                "combined_score": (
                    "Weighted average of normalized topic relevance and aesthetic "
                    "scores; this is not a percentage of artistic quality."
                ),
            },
            models={
                "clip": ModelMetadata(
                    name=CLIP_MODEL_NAME,
                    checkpoint=CLIP_CHECKPOINT,
                    implementation="open_clip_torch",
                ),
                "aesthetic": ModelMetadata(
                    name="LAION Aesthetic Predictor v0.4 (ViT-B/32)",
                    checkpoint=(
                        f"{LAION_CHECKPOINT_NAME}@{LAION_CHECKPOINT_REVISION}"
                    ),
                    implementation="512-input linear predictor",
                ),
            },
            evaluated_at=datetime.now(timezone.utc),
            inference_time_ms=round((time.perf_counter() - started_at) * 1000),
        )
