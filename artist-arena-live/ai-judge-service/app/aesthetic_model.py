import hashlib
import os
import tempfile
import urllib.request
from pathlib import Path

import torch
from torch import Tensor, nn


LAION_CHECKPOINT_NAME = "sa_0_4_vit_b_32_linear.pth"
LAION_CHECKPOINT_REVISION = "6d122adad522ab246644d9dc1c6d7a3810ee255f"
LAION_CHECKPOINT_SHA256 = (
    "c7b14cead230694acc7b9447974d3cad78003c72da032e402a303b6c2429e85f"
)
LAION_CHECKPOINT_URL = (
    "https://raw.githubusercontent.com/LAION-AI/aesthetic-predictor/"
    f"{LAION_CHECKPOINT_REVISION}/{LAION_CHECKPOINT_NAME}"
)
MAX_CHECKPOINT_BYTES = 1024 * 1024


def _checkpoint_path() -> Path:
    configured_cache = os.getenv("MODEL_CACHE_DIR")
    cache_dir = (
        Path(configured_cache).expanduser()
        if configured_cache
        else Path.home() / ".cache" / "artist-arena-live"
    )
    return cache_dir / LAION_CHECKPOINT_NAME


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as checkpoint:
        for chunk in iter(lambda: checkpoint.read(64 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _ensure_checkpoint(path: Path) -> None:
    if path.is_file() and _sha256(path) == LAION_CHECKPOINT_SHA256:
        return

    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: Path | None = None
    try:
        request = urllib.request.Request(
            LAION_CHECKPOINT_URL,
            headers={"User-Agent": "artist-arena-live-ai-judge"},
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            contents = response.read(MAX_CHECKPOINT_BYTES + 1)
        if len(contents) > MAX_CHECKPOINT_BYTES:
            raise RuntimeError("LAION checkpoint exceeded the expected size limit")

        with tempfile.NamedTemporaryFile(
            dir=path.parent,
            prefix=f"{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as temporary_file:
            temporary_path = Path(temporary_file.name)
            temporary_file.write(contents)

        if _sha256(temporary_path) != LAION_CHECKPOINT_SHA256:
            raise RuntimeError("Downloaded LAION checkpoint checksum did not match")
        temporary_path.replace(path)
    except Exception:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)
        raise


class AestheticModel:
    def __init__(self) -> None:
        checkpoint_path = _checkpoint_path()
        _ensure_checkpoint(checkpoint_path)
        checkpoint = torch.load(
            checkpoint_path,
            map_location="cpu",
            weights_only=True,
        )
        self.model = nn.Linear(512, 1)
        self.model.load_state_dict(checkpoint)
        self.model.eval()

    def predict(self, normalized_image_embedding: Tensor) -> float:
        with torch.inference_mode():
            return float(self.model(normalized_image_embedding).item())
