"""
train_stage2.py — Stage 2 CNN training using PyTorch + EfficientNetB0
Trains on fundus images for DR grading (classes 0-4).

Run from project root:
    python train_stage2.py

GTX 1650 (4GB VRAM): ~1-1.5 hours total.
"""

import os
import json
import time
import numpy as np
import cv2
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
from torchvision import models, transforms
from torchvision.models import EfficientNet_B0_Weights
from sklearn.utils.class_weight import compute_class_weight
from PIL import Image

# ── Config ──────────────────────────────────────────────────────────────────
IMAGE_DIR   = "data/raw_combined"
SAVE_PATH   = "saved_models/cnn_weights.pth"
IMG_SIZE    = 224
BATCH_SIZE  = 8
EPOCHS_P1   = 10    # frozen backbone
EPOCHS_P2   = 10    # fine-tuning
LR_P1       = 1e-4
LR_P2       = 1e-5
NUM_CLASSES = 5     # grades 0-4 only
VAL_SPLIT   = 0.2
RANDOM_SEED = 42
NUM_WORKERS = 0     # 0 = safe on Windows

os.environ["CUDA_LAUNCH_BLOCKING"] = "1"
torch.manual_seed(RANDOM_SEED)
np.random.seed(RANDOM_SEED)
os.makedirs("saved_models", exist_ok=True)

# ── GPU check ────────────────────────────────────────────────────────────────
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print(f"\n[GPU] Using: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'}")
if torch.cuda.is_available():
    print(f"[GPU] VRAM: {torch.cuda.get_device_properties(0).total_memory // 1024**3} GB")

# ── Dataset ──────────────────────────────────────────────────────────────────
def apply_clahe(img_np):
    """Apply CLAHE to a numpy RGB image."""
    lab = cv2.cvtColor(img_np, cv2.COLOR_RGB2LAB)
    l, a, b = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    l = clahe.apply(l)
    merged = cv2.merge([l, a, b])
    return cv2.cvtColor(merged, cv2.COLOR_LAB2RGB)


class FundusDataset(Dataset):
    def __init__(self, paths, labels, transform=None, use_clahe=True):
        self.paths      = paths
        self.labels     = labels
        self.transform  = transform
        self.use_clahe  = use_clahe

    def __len__(self):
        return len(self.paths)

    def __getitem__(self, idx):
        img = np.array(Image.open(self.paths[idx]).convert("RGB"))
        if self.use_clahe:
            img = apply_clahe(img)
        img = Image.fromarray(img)
        if self.transform:
            img = self.transform(img)
        return img, self.labels[idx]


# ── Load file paths ──────────────────────────────────────────────────────────
print("\n[data] Loading classes 0-4...")
all_paths, all_labels, class_counts = [], [], {}

for cls in range(NUM_CLASSES):
    d = os.path.join(IMAGE_DIR, str(cls))
    if not os.path.exists(d):
        print(f"  WARNING: {d} not found"); continue
    files = [f for f in os.listdir(d) if f.lower().endswith((".png", ".jpg", ".jpeg"))]
    class_counts[cls] = len(files)
    for f in files:
        all_paths.append(os.path.join(d, f))
        all_labels.append(cls)
    print(f"  Class {cls}: {len(files)} images")

print(f"[data] Total: {len(all_paths)} images")

idx = np.arange(len(all_paths))
np.random.shuffle(idx)
all_paths  = [all_paths[i]  for i in idx]
all_labels = [all_labels[i] for i in idx]

split    = int(len(all_paths) * (1 - VAL_SPLIT))
tr_p, vl_p = all_paths[:split],  all_paths[split:]
tr_l, vl_l = all_labels[:split], all_labels[split:]
print(f"[data] Train: {len(tr_p)} | Val: {len(vl_p)}")

# Class weights for imbalance
cw = compute_class_weight("balanced", classes=np.arange(NUM_CLASSES), y=np.array(all_labels))
class_weights = torch.tensor(cw, dtype=torch.float32).to(device)
print(f"[data] Class weights: { {i: f'{cw[i]:.2f}' for i in range(NUM_CLASSES)} }")

# Transforms
train_tf = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.RandomHorizontalFlip(),
    transforms.RandomVerticalFlip(),
    transforms.ColorJitter(brightness=0.2, contrast=0.2),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])
val_tf = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])

train_ds = FundusDataset(tr_p, tr_l, transform=train_tf)
val_ds   = FundusDataset(vl_p, vl_l, transform=val_tf)

train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, shuffle=True,
                          num_workers=NUM_WORKERS, pin_memory=False)
val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False,
                          num_workers=NUM_WORKERS, pin_memory=False)

# ── Model ────────────────────────────────────────────────────────────────────
def build_model():
    model = models.efficientnet_b0(weights=EfficientNet_B0_Weights.IMAGENET1K_V1)
    # Freeze all layers
    for param in model.parameters():
        param.requires_grad = False
    # Replace classifier
    in_features = model.classifier[1].in_features
    model.classifier = nn.Sequential(
        nn.Dropout(p=0.3),
        nn.Linear(in_features, 256),
        nn.ReLU(),
        nn.BatchNorm1d(256),
        nn.Dropout(p=0.3),
        nn.Linear(256, NUM_CLASSES),
    )
    return model.to(device)


def unfreeze_last_n(model, n=50):
    """Unfreeze last n layers of the backbone for fine-tuning."""
    params = list(model.features.parameters())
    for param in params[-n:]:
        param.requires_grad = True


# ── Training loop ────────────────────────────────────────────────────────────
def train_one_epoch(model, loader, optimizer, criterion):
    model.train()
    total_loss, correct, total = 0, 0, 0
    for imgs, labels in loader:
        imgs, labels = imgs.to(device), labels.to(device)
        optimizer.zero_grad()
        outputs = model(imgs)
        loss = criterion(outputs, labels)
        loss.backward()
        optimizer.step()
        total_loss += loss.item() * imgs.size(0)
        _, preds = outputs.max(1)
        correct  += preds.eq(labels).sum().item()
        total    += imgs.size(0)
    return total_loss / total, correct / total


def evaluate(model, loader, criterion):
    model.eval()
    total_loss, correct, total = 0, 0, 0
    with torch.no_grad():
        for imgs, labels in loader:
            imgs, labels = imgs.to(device), labels.to(device)
            outputs = model(imgs)
            loss = criterion(outputs, labels)
            total_loss += loss.item() * imgs.size(0)
            _, preds = outputs.max(1)
            correct  += preds.eq(labels).sum().item()
            total    += imgs.size(0)
    return total_loss / total, correct / total


def run_phase(model, loader_tr, loader_vl, optimizer, scheduler, criterion,
              epochs, start_epoch, phase):
    best_acc   = 0.0
    best_path  = f"saved_models/best_phase{phase}.pth"
    history    = []

    for epoch in range(start_epoch, start_epoch + epochs):
        t0 = time.time()
        tr_loss, tr_acc = train_one_epoch(model, loader_tr, optimizer, criterion)
        vl_loss, vl_acc = evaluate(model, loader_vl, criterion)
        scheduler.step(vl_loss)
        elapsed = time.time() - t0

        print(f"  Epoch {epoch+1:02d}/{start_epoch+epochs} | "
              f"tr_loss {tr_loss:.4f} tr_acc {tr_acc*100:.1f}% | "
              f"vl_loss {vl_loss:.4f} vl_acc {vl_acc*100:.1f}% | "
              f"{elapsed:.0f}s")

        if vl_acc > best_acc:
            best_acc = vl_acc
            torch.save(model.state_dict(), best_path)
            print(f"    ✓ Best model saved ({best_acc*100:.1f}%)")

        history.append({"epoch": epoch+1, "val_acc": vl_acc, "val_loss": vl_loss})

    # Load best weights
    model.load_state_dict(torch.load(best_path, map_location=device))
    print(f"\n[phase{phase}] Best val accuracy: {best_acc*100:.1f}%")
    return model, best_acc, history


# ── Phase 1: Frozen backbone ─────────────────────────────────────────────────
print("\n" + "="*55)
print("PHASE 1 — Training head (backbone frozen)")
print("="*55)

model     = build_model()
criterion = nn.CrossEntropyLoss(weight=class_weights)
optimizer = optim.Adam(filter(lambda p: p.requires_grad, model.parameters()), lr=LR_P1)
scheduler = optim.lr_scheduler.ReduceLROnPlateau(optimizer, factor=0.5, patience=2)

model, p1_best, h1 = run_phase(model, train_loader, val_loader,
                                optimizer, scheduler, criterion,
                                EPOCHS_P1, 0, 1)

# ── Phase 2: Fine-tune ───────────────────────────────────────────────────────
print("\n" + "="*55)
print("PHASE 2 — Fine-tuning (last 50 layers unfrozen)")
print("="*55)

unfreeze_last_n(model, n=50)
optimizer = optim.Adam(filter(lambda p: p.requires_grad, model.parameters()), lr=LR_P2)
scheduler = optim.lr_scheduler.ReduceLROnPlateau(optimizer, factor=0.5, patience=2)

model, p2_best, h2 = run_phase(model, train_loader, val_loader,
                                optimizer, scheduler, criterion,
                                EPOCHS_P2, EPOCHS_P1, 2)

# ── Save final model ─────────────────────────────────────────────────────────
print(f"\n[save] Saving final model → {SAVE_PATH}")
torch.save({
    "model_state_dict": model.state_dict(),
    "num_classes":      NUM_CLASSES,
    "img_size":         IMG_SIZE,
    "backbone":         "efficientnet_b0",
}, SAVE_PATH)

# ── Summary ──────────────────────────────────────────────────────────────────
all_acc = [e["val_acc"] for e in h1 + h2]
summary = {
    "cnn_final_val_accuracy": float(max(all_acc)),
    "total_epochs":           len(all_acc),
    "total_images":           len(all_paths),
    "class_distribution":     class_counts,
    "backbone":               "EfficientNetB0 (PyTorch)",
    "img_size":               IMG_SIZE,
    "batch_size":             BATCH_SIZE,
    "framework":              "PyTorch",
}
with open("saved_models/cnn_training_summary.json", "w") as f:
    json.dump(summary, f, indent=2)

print("\n" + "="*55)
print("TRAINING COMPLETE")
print(f"  Best val accuracy : {max(all_acc)*100:.1f}%")
print(f"  Model saved       : {SAVE_PATH}")
print("="*55)
