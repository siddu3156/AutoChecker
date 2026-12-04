import os, sys, subprocess

print("=== HARDWARE & ENVIRONMENT CHECK ===")
try:
    smi = subprocess.check_output("nvidia-smi", shell=True, text=True)
    print("nvidia-smi output:\n", smi)
except Exception as e:
    print("nvidia-smi not available or failed:", e)

import torch
print("PyTorch Version:", torch.__version__)
print("CUDA Available:", torch.cuda.is_available())
if torch.cuda.is_available():
    print("CUDA Device Count:", torch.cuda.device_count())
    print("Device Name:", torch.cuda.get_device_name(0))
    print("Capability:", torch.cuda.get_device_capability(0))
else:
    print("PyTorch is running in CPU mode.")

import multiprocessing
print("CPU Count (Logical):", multiprocessing.cpu_count())
import psutil
print(f"RAM Total: {psutil.virtual_memory().total / (1024**3):.2f} GB, Available: {psutil.virtual_memory().available / (1024**3):.2f} GB")
