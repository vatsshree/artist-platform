from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import (
    AnyHttpUrl,
    BaseModel,
    Field,
    field_validator,
    model_validator,
)


class HealthResponse(BaseModel):
    status: str
    service: str


class ArtworkReference(BaseModel):
    artist_id: UUID
    private_url: AnyHttpUrl


class EvaluationRequest(BaseModel):
    battle_id: UUID
    topic: Annotated[str, Field(min_length=1, max_length=500)]
    artists: tuple[ArtworkReference, ArtworkReference]

    @field_validator("topic")
    @classmethod
    def topic_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("topic must not be blank")
        return value.strip()

    @model_validator(mode="after")
    def artists_must_be_distinct(self) -> "EvaluationRequest":
        if self.artists[0].artist_id == self.artists[1].artist_id:
            raise ValueError("the two artist IDs must be different")
        return self


class ScoreValue(BaseModel):
    raw: float
    score_0_to_100: float


class ArtistEvaluation(BaseModel):
    artist_id: UUID
    topic_relevance: ScoreValue
    aesthetic: ScoreValue
    combined_score_0_to_100: float


class ModelMetadata(BaseModel):
    name: str
    checkpoint: str
    implementation: str


class EvaluationWeights(BaseModel):
    topic_relevance: float
    aesthetic: float


class EvaluationResponse(BaseModel):
    battle_id: UUID
    topic: str
    status: str
    artists: list[ArtistEvaluation]
    weights: EvaluationWeights
    normalization: dict[str, str]
    models: dict[str, ModelMetadata]
    evaluated_at: datetime
    inference_time_ms: int
