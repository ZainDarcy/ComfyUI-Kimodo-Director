# SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
# SPDX-License-Identifier: Apache-2.0
"""Kimodo: text-driven and constrained motion generation model."""

# Director adaptation: skeleton-only FBX readers do not need the neural runtime.
def __getattr__(name):
    if name in __all__:
        from importlib import import_module
        return getattr(import_module(".model.load_model", __name__), name)
    raise AttributeError(name)

__all__ = [
    "AVAILABLE_MODELS",
    "DEFAULT_MODEL",
    "load_model",
]
