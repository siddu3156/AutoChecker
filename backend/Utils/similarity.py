from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity
import torch
from threading import Lock

_model = None
_model_lock = Lock()
_MODEL_NAME = "stsb-roberta-large"


def get_sbert_model() -> SentenceTransformer:
    """Load the SBERT model once and reuse it (singleton)."""
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                device = "cuda" if torch.cuda.is_available() else "cpu"
                _model = SentenceTransformer(_MODEL_NAME).to(device)
                print(f"[SBERT] Loaded '{_MODEL_NAME}' on {device}")
    return _model


def text_similarity(key_answer: str, test_answer: str) -> float:
    """
    Compute cosine similarity between two text passages using SBERT.
    Returns a float in [0.0, 1.0].
    """
    if not key_answer or not test_answer:
        return 0.0

    model = get_sbert_model()
    key_embeddings = model.encode(key_answer)
    test_embeddings = model.encode(test_answer)

    similarity = cosine_similarity([key_embeddings], [test_embeddings])[0][0]
    score = float(similarity)
    score = max(0.0, min(1.0, score))  # Clamp to [0, 1]
    print(f"[SBERT] Text similarity: {score:.4f}")
    return score
