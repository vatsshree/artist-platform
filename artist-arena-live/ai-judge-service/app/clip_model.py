import open_clip
import torch
from PIL import Image
from torch import Tensor


CLIP_MODEL_NAME = "ViT-B-32-quickgelu"
CLIP_CHECKPOINT = "openai"


class ClipModel:
    def __init__(self) -> None:
        self.model, _, self.preprocess = open_clip.create_model_and_transforms(
            CLIP_MODEL_NAME,
            pretrained=CLIP_CHECKPOINT,
            device="cpu",
        )
        self.model.eval()
        self.tokenizer = open_clip.get_tokenizer(CLIP_MODEL_NAME)

    def encode_image(self, image: Image.Image) -> Tensor:
        image_tensor = self.preprocess(image).unsqueeze(0)
        with torch.inference_mode():
            features = self.model.encode_image(image_tensor)
            return torch.nn.functional.normalize(features, dim=-1)

    def encode_text(self, text: str) -> Tensor:
        tokens = self.tokenizer([text])
        with torch.inference_mode():
            features = self.model.encode_text(tokens)
            return torch.nn.functional.normalize(features, dim=-1)
