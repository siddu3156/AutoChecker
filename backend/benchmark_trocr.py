import os, time
from PIL import Image
from transformers import TrOCRProcessor, VisionEncoderDecoderModel
import torch

img_path = r"C:\Users\Siddaling\AutoChecker\backend\uploads\extracted\4PM24CG015_f3ca07_answer sheet_page_1.png"
if not os.path.exists(img_path):
    print("Test image not found:", img_path)
    exit(1)

# We will test line extraction from this page
from Utils.ocr import segment_text_lines, correct_tilt
import cv2, numpy as np

bgr_img = cv2.imread(img_path)
bgr_img = correct_tilt(bgr_img)
rgb_img = cv2.cvtColor(bgr_img, cv2.COLOR_BGR2RGB)
pil_full = Image.fromarray(rgb_img)

line_boxes = segment_text_lines(bgr_img)
print(f"Segmented {len(line_boxes)} text lines from {os.path.basename(img_path)}")

# Take first 8 lines for head-to-head comparison
test_crops = [pil_full.crop((x1, y1, x2, y2)) for x1, y1, x2, y2 in line_boxes[:8]]

models_to_test = [
    ("TrOCR Base", r"C:\Users\Siddaling\AutoChecker\backend\models\trocr-base-handwritten"),
    ("TrOCR Small", r"C:\Users\Siddaling\AutoChecker\backend\models\trocr-small-handwritten"),
]

device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"Running benchmark on device: {device}")

for name, model_path in models_to_test:
    print(f"\n--- Testing {name} ---")
    t0 = time.time()
    processor = TrOCRProcessor.from_pretrained(model_path, local_files_only=True)
    model = VisionEncoderDecoderModel.from_pretrained(model_path, local_files_only=True)
    model.to(device)
    model.eval()
    load_time = round(time.time() - t0, 2)
    print(f"Model load time: {load_time}s")

    # Warmup
    pixel_vals = processor(test_crops[:2], return_tensors="pt").pixel_values.to(device)
    with torch.no_grad():
        _ = model.generate(pixel_vals, max_new_tokens=32)

    # Benchmark 8 lines
    batch_size = 4
    recognized = []
    t_start = time.time()
    for i in range(0, len(test_crops), batch_size):
        batch = test_crops[i:i+batch_size]
        pv = processor(batch, return_tensors="pt").pixel_values.to(device)
        with torch.inference_mode():
            gen_ids = model.generate(pv, max_new_tokens=40, num_beams=1)
        texts = processor.batch_decode(gen_ids, skip_special_tokens=True)
        recognized.extend([t.strip() for t in texts])
    infer_time = round(time.time() - t_start, 2)
    
    print(f"Inference time (8 lines): {infer_time}s (average: {round(infer_time/len(test_crops), 2)}s per line)")
    print(f"Estimated full page ({len(line_boxes)} lines): {round((infer_time/len(test_crops)) * len(line_boxes), 1)}s")
    print("Recognized sample text:")
    for idx, txt in enumerate(recognized[:4]):
        print(f"  Line {idx+1}: {txt}")
