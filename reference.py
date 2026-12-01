"""Read the target character bind pose for timeline editing."""
import json
import subprocess
import sys
from pathlib import Path


def extract_bind(work, source):
    from .nv_runtime.kimodo.skeleton.definitions import SOMASkeleton30

    skel = SOMASkeleton30()
    spec = dict(names=skel.bone_order_names, neutral=skel.neutral_joints.cpu().tolist())
    (work / "soma.json").write_text(json.dumps(spec), "utf8")
    args = [sys.executable, "-s", "-B", "-X", "utf8", str(Path(__file__).with_name("reference_fbx.py")),
            str(work), str(source)]
    run = subprocess.run(args, capture_output=True, encoding="utf8", errors="replace")
    if run.returncode:
        raise ValueError((run.stderr or run.stdout).strip().splitlines()[-1])
    return json.loads((work / "rig.json").read_text("utf8"))
