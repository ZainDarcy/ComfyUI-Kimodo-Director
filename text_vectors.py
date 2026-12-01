"""Bounded, per-installation cache of Kimodo's pooled text vectors."""
import hashlib
import json
import sqlite3
from contextlib import closing
from importlib import metadata

import numpy as np


def encoder_fingerprint(weights, device):
    import torch

    files = []
    for directory in (weights.base, weights.adapter):
        if directory is None:
            continue
        for path in sorted(directory.iterdir()):
            if path.is_file() and path.suffix.lower() in (".json", ".safetensors", ".model", ".bin", ".jinja", ".py"):
                stat = path.stat()
                files.append((str(path.resolve()), stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns))
    versions = []
    for package in ("torch", "transformers", "tokenizers", "bitsandbytes", "peft"):
        try:
            versions.append(metadata.version(package))
        except metadata.PackageNotFoundError:
            versions.append(None)
    hardware = torch.cuda.get_device_name(device) if device.type == "cuda" else device.type
    recipe = [1, weights.preset, hardware, versions, files]
    return hashlib.sha256(json.dumps(recipe).encode()).digest()


class TextVectorStore:
    def __init__(self, directory, signature, dimensions):
        self.file = directory / "文本特征.sqlite3"
        self.signature = signature
        self.dimensions = dimensions

    def key(self, text):
        return hashlib.sha256(self.signature + text.encode("utf-8")).digest()

    def read(self, text):
        if not self.file.is_file():
            return None
        try:
            # SQLite reads a committed row even if another ComfyUI process is filling its own cache.
            with closing(sqlite3.connect(self.file, timeout=.2)) as db:
                row = db.execute("SELECT vector FROM vectors WHERE key=?", (self.key(text),)).fetchone()
            if row and len(row[0]) == self.dimensions * 4:
                value = np.frombuffer(row[0], dtype="<f4")
                if np.isfinite(value).all():
                    return value.copy().reshape(1, -1)
        except (OSError, sqlite3.Error):
            pass
        return None

    def write(self, text, vector):
        array = np.asarray(vector, dtype="<f4")
        if array.shape != (1, self.dimensions) or not np.isfinite(array).all():
            return
        try:
            self.file.parent.mkdir(parents=True, exist_ok=True)
            with closing(sqlite3.connect(self.file, timeout=.2)) as db, db:
                db.execute("CREATE TABLE IF NOT EXISTS vectors(key BLOB UNIQUE NOT NULL,vector BLOB NOT NULL)")
                db.execute("INSERT OR REPLACE INTO vectors(key, vector) VALUES(?,?)", (self.key(text), array.tobytes()))
                db.execute("DELETE FROM vectors WHERE rowid IN (SELECT rowid FROM vectors ORDER BY rowid DESC LIMIT -1 OFFSET 512)")
        except (OSError, sqlite3.Error):
            pass
