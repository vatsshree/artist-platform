import os
import unittest
from io import BytesIO
from unittest.mock import patch
from uuid import uuid4

from PIL import Image
from pydantic import ValidationError

from app.judge import (
    Judge,
    InvalidArtworkImage,
    UnsupportedArtworkFormat,
    _load_png,
    normalize_aesthetic_score,
    normalize_clip_cosine,
)
from app.private_storage import InvalidArtworkReference, _validate_signed_url
from app.schemas.schemas import EvaluationRequest


class ScoreNormalizationTests(unittest.TestCase):
    def test_judge_defaults_to_equal_weights(self) -> None:
        with (
            patch.dict(os.environ, {}, clear=True),
            patch("app.judge.ClipModel"),
            patch("app.judge.AestheticModel"),
            patch("app.judge.torch.set_num_threads"),
        ):
            judge = Judge.load_from_environment()

        self.assertEqual(judge.topic_weight, 0.5)
        self.assertEqual(judge.aesthetic_weight, 0.5)

    def test_clip_cosine_is_mapped_from_its_full_range(self) -> None:
        self.assertEqual(normalize_clip_cosine(-1.0), 0.0)
        self.assertEqual(normalize_clip_cosine(0.0), 50.0)
        self.assertEqual(normalize_clip_cosine(1.0), 100.0)

    def test_aesthetic_score_is_mapped_from_the_predictor_scale(self) -> None:
        self.assertEqual(normalize_aesthetic_score(1.0), 0.0)
        self.assertEqual(normalize_aesthetic_score(5.5), 50.0)
        self.assertEqual(normalize_aesthetic_score(10.0), 100.0)
        self.assertEqual(normalize_aesthetic_score(11.0), 100.0)

    def test_non_finite_model_scores_are_rejected(self) -> None:
        with self.assertRaises(ValueError):
            normalize_clip_cosine(float("nan"))
        with self.assertRaises(ValueError):
            normalize_aesthetic_score(float("inf"))


class ArtworkValidationTests(unittest.TestCase):
    def test_valid_png_is_decoded_to_rgb(self) -> None:
        contents = BytesIO()
        Image.new("RGBA", (4, 3), (255, 0, 0, 255)).save(contents, format="PNG")

        decoded = _load_png(contents.getvalue())

        self.assertEqual(decoded.mode, "RGB")
        self.assertEqual(decoded.size, (4, 3))

    def test_unsupported_image_format_is_rejected(self) -> None:
        contents = BytesIO()
        Image.new("RGB", (4, 3)).save(contents, format="JPEG")

        with self.assertRaises(UnsupportedArtworkFormat):
            _load_png(contents.getvalue())

    def test_corrupt_png_is_rejected(self) -> None:
        with self.assertRaises(InvalidArtworkImage):
            _load_png(b"\x89PNG\r\n\x1a\nnot-an-image")


class PrivateStorageReferenceTests(unittest.TestCase):
    def test_only_signed_urls_from_the_configured_private_bucket_are_accepted(
        self,
    ) -> None:
        with patch.dict(
            os.environ,
            {"SUPABASE_URL": "https://project.supabase.co"},
        ):
            _validate_signed_url(
                "https://project.supabase.co/storage/v1/object/sign/"
                "live-arena-submissions/battle/artist/final.png?token=temporary"
            )
            with self.assertRaises(InvalidArtworkReference):
                _validate_signed_url(
                    "https://other.example.test/storage/v1/object/sign/"
                    "live-arena-submissions/battle/artist/final.png?token=temporary"
                )
            with self.assertRaises(InvalidArtworkReference):
                _validate_signed_url(
                    "https://project.supabase.co/storage/v1/object/sign/"
                    "another-bucket/file.png?token=temporary"
                )

    def test_evaluation_requires_two_distinct_artists(self) -> None:
        artist_id = uuid4()
        payload = {
            "battle_id": str(uuid4()),
            "topic": "a colorful landscape",
            "artists": [
                {
                    "artist_id": str(artist_id),
                    "private_url": (
                        "https://project.supabase.co/storage/v1/object/sign/"
                        "live-arena-submissions/a.png?token=one"
                    ),
                },
                {
                    "artist_id": str(artist_id),
                    "private_url": (
                        "https://project.supabase.co/storage/v1/object/sign/"
                        "live-arena-submissions/b.png?token=two"
                    ),
                },
            ],
        }
        with self.assertRaises(ValidationError):
            EvaluationRequest.model_validate(payload)
