import os
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

from pathlib import Path
from datetime import datetime, timezone
from threading import Lock
from typing import List, Tuple, Optional, Any, Union
import cv2
import numpy as np
from PIL import Image

# Lazy-loaded inside get_trocr_engine
TrOCRProcessor = None
VisionEncoderDecoderModel = None
torch = None

try:
    import pytesseract
    # Configure tesseract executable path on Windows if needed
    tesseract_candidates = [
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    ]
    for c in tesseract_candidates:
        if os.path.isfile(c):
            pytesseract.pytesseract.tesseract_cmd = c
            break
except ImportError:
    pytesseract = None

try:
    import fitz  # PyMuPDF
except ImportError:
    try:
        import pymupdf as fitz
    except ImportError:
        fitz = None

try:
    import docx
except ImportError:
    docx = None

from Utils.segmentation import correct_tilt

# ---------------------------------------------------------------------------
# TrOCR Singleton Setup (Primary OCR Engine)
# ---------------------------------------------------------------------------
_trocr_processor = None
_trocr_model = None
_trocr_lock = Lock()
_trocr_device = None

_BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
_LOCAL_TROCR_PATH = os.path.join(_BASE_DIR, "models", "trocr-base-handwritten")
_HF_MODEL_NAME = "microsoft/trocr-base-handwritten"


def get_trocr_engine():
    """
    Load the original pretrained TrOCR model and processor once (singleton pattern).
    Loads from local model directory if present, otherwise from Hugging Face cache.
    Reuses the loaded model for all subsequent inference calls.
    """
    global _trocr_processor, _trocr_model, _trocr_device

    if _trocr_model is not None and _trocr_processor is not None:
        return _trocr_processor, _trocr_model, _trocr_device

    with _trocr_lock:
        if _trocr_model is not None and _trocr_processor is not None:
            return _trocr_processor, _trocr_model, _trocr_device

        global torch, TrOCRProcessor, VisionEncoderDecoderModel
        try:
            if torch is None:
                import torch
            if TrOCRProcessor is None:
                from transformers import TrOCRProcessor, VisionEncoderDecoderModel
        except ImportError as imp_err:
            print(f"[OCR - TrOCR] transformers or torch not installed: {imp_err}. TrOCR disabled.")
            return None, None, None

        load_path = _LOCAL_TROCR_PATH if os.path.isdir(_LOCAL_TROCR_PATH) else _HF_MODEL_NAME
        _trocr_device = "cuda" if torch.cuda.is_available() else "cpu"
        if _trocr_device == "cpu" and hasattr(torch, "set_num_threads"):
            if torch.get_num_threads() > 4:
                torch.set_num_threads(4)

        try:
            print(f"[OCR - TrOCR] Initializing pretrained TrOCR from '{load_path}' on {_trocr_device}...")
            _trocr_processor = TrOCRProcessor.from_pretrained(load_path, local_files_only=os.path.isdir(load_path))
            _trocr_model = VisionEncoderDecoderModel.from_pretrained(load_path, local_files_only=os.path.isdir(load_path))
            if _trocr_device == "cuda":
                _trocr_model = _trocr_model.half().to(_trocr_device)
            else:
                _trocr_model = _trocr_model.to(_trocr_device)
            _trocr_model.eval()
            print(f"[OCR - TrOCR] Pretrained TrOCR loaded successfully on {_trocr_device} (FP16: {_trocr_device == 'cuda'}).")
            return _trocr_processor, _trocr_model, _trocr_device
        except Exception as e:
            print(f"[OCR - TrOCR] Failed to load TrOCR model from {load_path}: {e}")
            _trocr_processor = None
            _trocr_model = None
            _trocr_device = None
            return None, None, None


# ---------------------------------------------------------------------------
# Preprocessing and Text-Line Segmentation for TrOCR
# ---------------------------------------------------------------------------
def preprocess_image_for_ocr(image_path: str) -> np.ndarray:
    """Preprocess image with OpenCV: tilt correction, grayscale, and adaptive contrast (CLAHE)."""
    img = cv2.imread(image_path)
    if img is None:
        pil_img = Image.open(image_path).convert("RGB")
        img = np.array(pil_img)[:, :, ::-1]

    # Correct tilt
    corrected = correct_tilt(img)

    # Convert to grayscale
    gray = cv2.cvtColor(corrected, cv2.COLOR_BGR2GRAY)

    # Contrast enhancement using CLAHE
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)

    return enhanced


def segment_text_lines(
    img_bgr: Any,
    min_line_height: int = 14,
    margin_ratio: float = 0.04,
) -> List[Tuple[int, int, int, int]]:
    """
    Segment a page or document image into individual horizontal text-line bounding boxes (x1, y1, x2, y2).
    Uses horizontal projection profile on ink pixels, adaptive line boundary detection,
    and horizontal column trimming. Supports numpy ndarray or PIL Image.
    """
    if isinstance(img_bgr, Image.Image):
        img_bgr = cv2.cvtColor(np.array(img_bgr.convert("RGB")), cv2.COLOR_RGB2BGR)

    h, w = img_bgr.shape[:2]
    if h < 20 or w < 20:
        return [(0, 0, w, h)]

    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    _, binary = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)

    # Exclude outer margin noise (staples, page edges, shadows)
    margin_x = int(w * margin_ratio)
    central_w = max(w - 2 * margin_x, 10)
    central_binary = binary[:, margin_x:w - margin_x]

    # Horizontal projection profile (ink pixels per row)
    row_proj = np.sum(central_binary > 0, axis=1)

    # Minimum ink pixels to qualify as containing text
    thresh_ink = max(int(central_w * 0.015), 8)
    is_text_row = (row_proj > thresh_ink).astype(int)

    # Group contiguous text rows into candidate lines
    lines = []
    start = None
    for y in range(h):
        if is_text_row[y] and start is None:
            start = y
        elif not is_text_row[y] and start is not None:
            if y - start >= min_line_height:
                lines.append((start, y))
            start = None
    if start is not None and (h - start >= min_line_height):
        lines.append((start, h))

    # If lines are merged (height > 2.5 * median height), split them
    if lines:
        heights = [y2 - y1 for y1, y2 in lines]
        median_h = float(np.median(heights))
        split_threshold = max(int(median_h * 2.2), 60)

        refined_lines = []
        for y1, y2 in lines:
            line_h = y2 - y1
            if line_h > split_threshold:
                # Find valleys inside this line
                sub_proj = row_proj[y1:y2]
                mid_point = y1 + line_h // 2
                valley_idx = int(np.argmin(sub_proj[int(line_h * 0.25):int(line_h * 0.75)])) + int(line_h * 0.25)
                split_y = y1 + valley_idx
                refined_lines.append((y1, split_y))
                refined_lines.append((split_y, y2))
            else:
                refined_lines.append((y1, y2))
        lines = refined_lines

    # For each line band, determine left and right horizontal boundaries
    line_boxes = []
    pad_y = 6
    pad_x = 10

    for y1, y2 in lines:
        crop_y1 = max(0, y1 - pad_y)
        crop_y2 = min(h, y2 + pad_y)

        line_bin = binary[crop_y1:crop_y2, :]
        col_proj = np.sum(line_bin > 0, axis=0)
        cols = np.where(col_proj > 2)[0]

        if len(cols) > 0:
            crop_x1 = max(0, cols[0] - pad_x)
            crop_x2 = min(w, cols[-1] + pad_x)
        else:
            crop_x1 = 0
            crop_x2 = w

        # Filter out tiny noise slivers
        if (crop_x2 - crop_x1) >= 20 and (crop_y2 - crop_y1) >= 10:
            line_boxes.append((crop_x1, crop_y1, crop_x2, crop_y2))

    return line_boxes


# ---------------------------------------------------------------------------
# TrOCR Line-by-Line Recognition
# ---------------------------------------------------------------------------
def ocr_with_trocr(image_path: Any, batch_size: int = 8) -> Optional[str]:
    """
    Recognize handwritten text from an image using the original pretrained TrOCR model.
    Segments the page into horizontal text lines, processes them in batches, and reconstructs text.
    Returns the recognized string, or None if TrOCR cannot process the image.
    Supports file path (str/Path) or PIL Image.
    """
    processor, model, device = get_trocr_engine()
    if processor is None or model is None:
        return None

    try:
        # Load and tilt-correct image
        if isinstance(image_path, Image.Image):
            pil_input = image_path.convert("RGB")
            bgr_img = cv2.cvtColor(np.array(pil_input), cv2.COLOR_RGB2BGR)
            img_desc = "PIL.Image"
        else:
            path = Path(image_path)
            if not path.is_file():
                return None
            bgr_img = cv2.imread(str(path))
            if bgr_img is None:
                pil_img = Image.open(str(path)).convert("RGB")
                bgr_img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
            img_desc = path.name

        bgr_img = correct_tilt(bgr_img)
        rgb_img = cv2.cvtColor(bgr_img, cv2.COLOR_BGR2RGB)
        pil_full = Image.fromarray(rgb_img)

        # Segment into lines
        line_boxes = segment_text_lines(bgr_img)

        # Fallback to full image crop if line segmentation produced no lines
        if not line_boxes:
            line_boxes = [(0, 0, bgr_img.shape[1], bgr_img.shape[0])]

        line_crops = []
        for x1, y1, x2, y2 in line_boxes:
            crop = pil_full.crop((x1, y1, x2, y2))
            line_crops.append(crop)

        recognized_lines = []

        # Batch inference to optimize GPU/CPU utilization with FP16
        with torch.inference_mode():
            for i in range(0, len(line_crops), batch_size):
                batch_images = line_crops[i:i + batch_size]
                pixel_values = processor(batch_images, return_tensors="pt").pixel_values
                if device == "cuda":
                    pixel_values = pixel_values.half().to(device)
                elif device != "cpu":
                    pixel_values = pixel_values.to(device)

                generated_ids = model.generate(
                    pixel_values,
                    max_new_tokens=48,
                    no_repeat_ngram_size=3,
                    num_beams=1,
                )

                batch_texts = processor.batch_decode(generated_ids, skip_special_tokens=True)
                for t in batch_texts:
                    clean_t = t.strip()
                    if clean_t and clean_t not in (".", ",", "-", "_", ":"):
                        recognized_lines.append(clean_t)

        if recognized_lines:
            result_text = "\n".join(recognized_lines).strip()
            print(f"[OCR - TrOCR] Extracted {len(recognized_lines)} lines ({len(result_text)} chars) from {img_desc}")
            return result_text
        else:
            print(f"[OCR - TrOCR] No text recognized from {img_desc}, delegating to fallback.")
            return None

    except Exception as e:
        print(f"[OCR - TrOCR] Exception during recognition of {img_desc}: {e}")
        return None


# ---------------------------------------------------------------------------
# Tesseract Fallback Engine
# ---------------------------------------------------------------------------
def ocr_with_tesseract(image_path: Any) -> str:
    """Fallback OCR using OpenCV adaptive contrast enhancement (CLAHE) + Tesseract."""
    if pytesseract is None:
        print("[OCR - Fallback Tesseract] pytesseract not installed.")
        return ""

    if isinstance(image_path, Image.Image):
        try:
            return pytesseract.image_to_string(image_path).strip()
        except Exception as e:
            print(f"[OCR - Fallback Tesseract] Error processing PIL image: {e}")
            return ""

    path = Path(image_path)
    try:
        enhanced_img = preprocess_image_for_ocr(str(path))
        text = pytesseract.image_to_string(enhanced_img)
        res = text.strip()
        print(f"[OCR - Fallback Tesseract] Extracted {len(res)} chars from {path.name}")
        return res
    except Exception as tess_err:
        print(f"[OCR - Fallback Tesseract] Error processing {path.name}: {tess_err}")
        try:
            raw_text = pytesseract.image_to_string(Image.open(str(path)))
            return raw_text.strip()
        except Exception:
            return ""


# ---------------------------------------------------------------------------
# Primary OCR Interface with Automatic Fallback
# ---------------------------------------------------------------------------
def ocr_from_image(image_path: str) -> str:
    """
    Extract text from an image.
    PRIMARY: Original pretrained TrOCR (microsoft/trocr-base-handwritten) with text-line segmentation.
    FALLBACK: Tesseract OCR 5.5.3 with OpenCV CLAHE preprocessing.
    Logs which engine processed each document.
    """
    path = Path(image_path)
    if not path.exists():
        raise FileNotFoundError(f"Image not found: {path}")
    if not path.is_file():
        raise ValueError(f"Path is not a file: {path}")

    # 1. Primary Engine: TrOCR
    trocr_result = ocr_with_trocr(image_path)
    if trocr_result:
        return trocr_result

    # 2. Fallback Engine: Tesseract OCR
    print(f"[OCR - Fallback Tesseract] TrOCR unavailable or returned empty result for {path.name}; using Tesseract fallback.")
    tesseract_result = ocr_with_tesseract(image_path)
    return tesseract_result


# ---------------------------------------------------------------------------
# Document Content Extraction (PDF, DOCX, Images)
# ---------------------------------------------------------------------------
def extract_document_content(file_path: str, output_dir: str = "uploads/extracted", document_type: str = "student_answer", _progress_cb=None) -> dict:
    """
    Extract text and embedded diagram/image paths from PDF, DOCX, or image files.
    Preserves existing AutoEval document extraction pipeline interface.

    Returns:
    {
        "text": str,
        "pages": List[str],  # text per page
        "images": List[str], # file paths to diagrams/illustrations
    }
    """
    os.makedirs(output_dir, exist_ok=True)
    ext = os.path.splitext(file_path)[1].lower()
    base_name = os.path.splitext(os.path.basename(file_path))[0]

    pages_text = []
    extracted_images = []

    # Case 1: PDF Document
    if ext == ".pdf":
        if fitz is not None:
            doc = fitz.open(file_path)
            total_pages = len(doc)
            for page_num in range(total_pages):
                current_p = page_num + 1
                now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
                if document_type == "student_answer":
                    print(f"[{now_str}] [OCR - Pipeline] Processing student answer sheet page {current_p}/{total_pages}...")
                    if _progress_cb:
                        pct = 35 + int((page_num / max(total_pages, 1)) * 30)
                        _progress_cb("ocr_student", pct, f"Extracting handwritten page {current_p} of {total_pages} via TrOCR…")

                page = doc[page_num]
                page_text = page.get_text().strip()

                # Render page image
                pix = page.get_pixmap(dpi=150)
                img_path = os.path.join(output_dir, f"{base_name}_page_{page_num + 1}.png")
                pix.save(img_path)

                # Extract embedded images / diagrams from this page
                image_list = page.get_images(full=True)
                for img_idx, img_info in enumerate(image_list):
                    xref = img_info[0]
                    base_image = doc.extract_image(xref)
                    img_bytes = base_image["image"]
                    img_ext = base_image["ext"]
                    diag_path = os.path.join(output_dir, f"{base_name}_diag_p{page_num+1}_{img_idx+1}.{img_ext}")
                    with open(diag_path, "wb") as f:
                        f.write(img_bytes)
                    extracted_images.append(diag_path)

                # If native text is minimal, run OCR on rendered page.
                # TrOCR (handwriting model) is ONLY used for student answer sheets.
                # Question papers and key answers always use fast Tesseract OCR.
                if len(page_text.split()) < 10:
                    if document_type == "student_answer":
                        # Use TrOCR (primary) with Tesseract fallback for handwritten student sheets
                        ocr_text = ocr_from_image(img_path)
                    else:
                        # Use Tesseract directly for typed/printed QP and key answer docs
                        ocr_text = ocr_with_tesseract(img_path)
                    if ocr_text:
                        page_text = ocr_text

                now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
                if document_type == "student_answer":
                    print(f"[{now_str}] [OCR - Pipeline] Page {current_p}/{total_pages} complete ({len(page_text)} chars extracted).")

                pages_text.append(page_text)
            doc.close()

    # Case 2: DOC / DOCX Document
    elif ext in (".docx", ".doc"):
        if docx is not None and ext == ".docx":
            doc = docx.Document(file_path)
            doc_paragraphs = []
            for p in doc.paragraphs:
                if p.text.strip():
                    doc_paragraphs.append(p.text.strip())
            for table in doc.tables:
                for row in table.rows:
                    row_text = [c.text.strip() for c in row.cells if c.text.strip()]
                    if row_text:
                        doc_paragraphs.append(" | ".join(row_text))

            # Extract embedded images in docx
            for rel in doc.part.rels.values():
                if "image" in rel.target_ref:
                    img_part = rel.target_part
                    img_filename = os.path.basename(rel.target_ref)
                    diag_path = os.path.join(output_dir, f"{base_name}_{img_filename}")
                    with open(diag_path, "wb") as f:
                        f.write(img_part.blob)
                    extracted_images.append(diag_path)

            pages_text.append("\n".join(doc_paragraphs))

    # Case 3: Image File (PNG, JPG, JPEG)
    elif ext in (".png", ".jpg", ".jpeg"):
        if document_type == "student_answer":
            text = ocr_from_image(file_path)  # TrOCR primary + Tesseract fallback
        else:
            text = ocr_with_tesseract(file_path)  # Tesseract for QP/key images
        pages_text.append(text)
        extracted_images.append(file_path)

    full_text = "\n\n".join(pages_text).strip()
    return {
        "text": full_text,
        "pages": pages_text,
        "images": extracted_images,
    }


# Backward compatibility alias
def get_ocr_pipeline():
    """Compatibility alias returning the active OCR engine."""
    processor, model, device = get_trocr_engine()
    return model
