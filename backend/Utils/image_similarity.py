import open_clip
import torch
from PIL import Image
from threading import Lock
from typing import List

_model = None
_preprocess = None
_device = None
_model_lock = Lock()


def _get_clip_model():
    """Load OpenCLIP ViT-B/32 model once (singleton). Falls back to CPU if no GPU."""
    global _model, _preprocess, _device
    if _model is None:
        with _model_lock:
            if _model is None:
                _device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
                _model, _preprocess, _ = open_clip.create_model_and_transforms(
                    "ViT-B-32",
                    pretrained="openai",
                )
                _model = _model.to(_device).eval()
                print(f"[CLIP] Loaded OpenCLIP ViT-B/32 (openai) on {_device}")
    return _model, _preprocess, _device


def _sigmoid_transform(x: torch.Tensor) -> torch.Tensor:
    """
    Sigmoid-based transform that keeps high similarities (>=0.9) relatively unchanged
    and scales down low similarities significantly.
    """
    return torch.where(
        x >= 0.9,
        x,
        0.5 * (x / 0.85),
    )


def image_similarity(truth_image: Image.Image, test_images: List[Image.Image]) -> List[float]:
    """
    Compute CLIP-based cosine similarity between a reference image and a list of test images.
    
    Returns a list of floats in [0.0, 1.0], one per test image.
    Never returns fake scores.
    """
    if not test_images:
        return []

    model, preprocess, device = _get_clip_model()

    truth_tensor = preprocess(truth_image).unsqueeze(0).to(device)
    test_tensors = torch.stack([preprocess(img) for img in test_images]).to(device)

    with torch.no_grad():
        truth_embed = model.encode_image(truth_tensor)
        test_embeds = model.encode_image(test_tensors)

    raw_similarities = torch.nn.functional.cosine_similarity(truth_embed, test_embeds)
    transformed = _sigmoid_transform(raw_similarities)
    scores = transformed.cpu().numpy().tolist()

    # Clamp to [0.0, 1.0]
    return [max(0.0, min(1.0, float(s))) for s in scores]
