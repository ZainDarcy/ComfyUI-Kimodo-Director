"""Resolve timeline characters inside the package or ComfyUI input directory."""
from pathlib import Path
import re

import folder_paths

PRESETS = Path(__file__).resolve().with_name("presets")
ROLE_FILES = {
    "kimodo:preset/ue5": ("UE5 Manny", "UE5_Manny.fbx"),
    "kimodo:preset/ue4": ("UE4 Mannequin", "UE4_Mannequin.fbx"),
    "kimodo:preset/mixamo": ("Mixamo X Bot", "Mixamo_X_Bot.fbx"),
}


def installed_roles():
    return [{"name":name, "value":ref} for ref,(name,file) in ROLE_FILES.items() if (PRESETS/file).is_file()]


def role_file(ref):
    if isinstance(ref,str) and ref in ROLE_FILES:
        path = PRESETS / ROLE_FILES[ref][1]
    elif isinstance(ref,str) and re.fullmatch(r"input/kimodo-timeline/characters/[0-9a-f]{64}/character\.fbx", ref):
        root = Path(folder_paths.get_input_directory()).resolve()
        path = (root / ref[6:]).resolve()
        if not path.is_relative_to(root):
            raise ValueError("角色文件须位于 ComfyUI 输入目录内。")
    else:
        raise ValueError("请选择角色，或导入一个角色 FBX。")
    if not path.is_file():
        raise ValueError("找不到目标骨架 FBX。")
    return path
