import os
import unittest
from datetime import datetime, timezone
from io import BytesIO
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.schemas.schemas import (
    ArtistEvaluation,
    EvaluationResponse,
    EvaluationWeights,
    ModelMetadata,
    ScoreValue,
)


class FakeJudge:
    def evaluate(self, request, artwork_contents):
        return EvaluationResponse(
            battle_id=request.battle_id,
            topic=request.topic,
            status="SUCCEEDED",
            artists=[
                ArtistEvaluation(
                    artist_id=artist.artist_id,
                    topic_relevance=ScoreValue(raw=0.25, score_0_to_100=62.5),
                    aesthetic=ScoreValue(raw=5.5, score_0_to_100=50.0),
                    combined_score_0_to_100=56.25,
                )
                for artist in request.artists
            ],
            weights=EvaluationWeights(topic_relevance=0.5, aesthetic=0.5),
            normalization={
                "topic_relevance": "mapped",
                "aesthetic": "mapped",
                "combined_score": "weighted",
            },
            models={
                "clip": ModelMetadata(
                    name="ViT-B-32-quickgelu",
                    checkpoint="openai",
                    implementation="open_clip_torch",
                ),
                "aesthetic": ModelMetadata(
                    name="LAION Aesthetic Predictor v0.4",
                    checkpoint="sa_0_4_vit_b_32_linear.pth",
                    implementation="linear",
                ),
            },
            evaluated_at=datetime.now(timezone.utc),
            inference_time_ms=12,
        )


class EvaluationApiTests(unittest.TestCase):
    def setUp(self) -> None:
        app.state.judge = FakeJudge()
        contents = BytesIO()
        Image.new("RGB", (4, 4), (20, 80, 120)).save(contents, format="PNG")
        self.png_bytes = contents.getvalue()
        self.battle_id = str(uuid4())
        self.artist_ids = [str(uuid4()), str(uuid4())]
        self.payload = {
            "battle_id": self.battle_id,
            "topic": "a colorful landscape",
            "artists": [
                {
                    "artist_id": artist_id,
                    "private_url": (
                        "https://project.supabase.co/storage/v1/object/sign/"
                        f"live-arena-submissions/{artist_id}.png?token=temporary"
                    ),
                }
                for artist_id in self.artist_ids
            ],
        }

    def test_evaluate_requires_the_shared_api_key(self) -> None:
        with patch.dict(os.environ, {"AI_JUDGE_API_KEY": "expected"}):
            with patch("app.main.download_private_png", new=AsyncMock()) as fetch:
                response = TestClient(app).post(
                    "/evaluate",
                    json=self.payload,
                    headers={"x-ai-judge-api-key": "wrong"},
                )

        self.assertEqual(response.status_code, 401)
        fetch.assert_not_awaited()

    def test_evaluate_returns_structured_scores_for_two_private_references(
        self,
    ) -> None:
        with patch.dict(
            os.environ,
            {
                "AI_JUDGE_API_KEY": "expected",
                "SUPABASE_URL": "https://project.supabase.co",
            },
        ):
            with patch(
                "app.main.download_private_png",
                new=AsyncMock(return_value=self.png_bytes),
            ) as download:
                response = TestClient(app).post(
                    "/evaluate",
                    json=self.payload,
                    headers={"x-ai-judge-api-key": "expected"},
                )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["battle_id"], self.battle_id)
        self.assertEqual(
            [artist["artist_id"] for artist in body["artists"]],
            self.artist_ids,
        )
        self.assertEqual(body["artists"][0]["combined_score_0_to_100"], 56.25)
        self.assertEqual(download.await_count, 2)


if __name__ == "__main__":
    unittest.main()
