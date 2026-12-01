"""Bake newly sampled timeline candidates on the selected character."""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

from .native_motion import array, save_native_take
from .rig_paths import role_file
from .skeleton_adapter import for_export


def bake_candidates(directory, motion, target_ref, on_progress):
    takes = []
    character_motion = for_export(motion)
    for index in range(motion.batch_size):
        number = index + 1
        work = directory / str(number)
        work.mkdir()
        save_native_take(work, motion.output_dict, index)
        clips = bake_character(work, character_motion, index, target_ref)
        takes.append(dict(number=number, clips=clips))
        on_progress("bake", number, motion.batch_size)
    return takes


def bake_character(work, motion, index, target_ref):
    (work / "fbx").mkdir()
    target = role_file(target_ref)
    fields = {key: array(motion.output_dict[key][index])
              for key in ("posed_joints", "global_rot_mats", "foot_contacts", "smooth_root_pos")
              if key in motion.output_dict}
    np.savez(work / "motion.npz", **fields, names=motion.joint_names,
             neutral=motion.neutral_joints, fps=motion.fps)
    run_baker(work, target, index + 1)
    clips = json.loads((work / "clips.json").read_text("utf8"))
    for scratch in ("clips.json", "motion.npz"):
        (work / scratch).unlink()
    return clips


def run_baker(work, target, number):
    proc = subprocess.run(
        [
            sys.executable,
            "-s",
            "-B",
            "-X",
            "utf8",
            str(Path(__file__).with_name("character_fbx.py")),
            str(work.resolve()),
            str(target),
        ],
        # The SDK stores this filename in the FBX header. Only the child
        # process uses the destination directory as its working directory.
        cwd=work / "fbx",
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode:
        raise RuntimeError(
            f"动作 {number} 的角色 FBX 导出失败\n" + (proc.stderr or proc.stdout)[-3000:]
        )
