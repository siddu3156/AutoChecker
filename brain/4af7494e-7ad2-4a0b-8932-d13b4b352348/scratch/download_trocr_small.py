from huggingface_hub import snapshot_download
import os

target_dir = r"C:\Users\Siddaling\AutoChecker\backend\models\trocr-small-handwritten"
os.makedirs(target_dir, exist_ok=True)

print(f"Downloading microsoft/trocr-small-handwritten to {target_dir}...")
snapshot_download(
    repo_id="microsoft/trocr-small-handwritten",
    local_dir=target_dir,
    local_dir_use_symlinks=False,
    ignore_patterns=["*.msgpack", "*.h5", "*.tflite", "*.ot"],
)
print("Download complete!")
