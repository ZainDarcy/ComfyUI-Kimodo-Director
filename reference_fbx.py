"""Extract the bind skeleton without sampling an animation take."""
import json
import os
import sys
import traceback
from pathlib import Path

import fbx
import numpy as np

import character_fbx as sdk


def read(work, source):
    manager = fbx.FbxManager.Create()
    manager.SetIOSettings(fbx.FbxIOSettings.Create(manager, fbx.IOSROOT))
    scene = sdk.open_scene(manager, source)
    decl = sdk.settings(scene)
    nodes, bones = sdk.skeleton_nodes(scene)
    rest = sdk.bind_matrices(scene, nodes)
    spec = json.loads((work / "soma.json").read_text("utf8"))
    names = spec["names"]
    ref = dict(zip(names, np.asarray(spec["neutral"])))
    mapping = sdk.body_mapping(bones, names)
    xyz = {key: m[:3, 3] for key, m in rest.items()}
    axis, sign = decl["axes"][:2]
    up = np.eye(3)[axis] * sign
    basis = sdk.body_basis(xyz["thigh_l"] - xyz["thigh_r"],
                           sum(xyz["ball_" + s] - xyz["foot_" + s] for s in "lr"), up)
    soma_basis = sdk.body_basis(ref["LeftLeg"] - ref["RightLeg"],
                                sum(ref[s+"ToeBase"] - ref[s+"Foot"] for s in ("Left", "Right")), np.array([0,1,0]))
    align = basis @ soma_basis.T
    names_ue = list(bones)
    parent_ids = []
    for node in bones.values():
        p = node.GetParent()
        while p and sdk.key(p) not in bones:
            p = p.GetParent()
        parent_ids.append(names_ue.index(sdk.key(p)) if p else -1)
    floor = xyz["root"] if "root" in xyz else up * min(xyz[k] @ up for k in sdk.FEET)
    rig = dict(bones=names_ue, parents=parent_ids, up=up.tolist(), forward=basis[:, 2].tolist(),
               bind_forward=sdk.bind_forward_axes(rest, basis[:, 2]), axes=decl["axes"],
               scene_floor=floor.tolist(), soma_alignment=align.tolist(), soma_map=mapping,
               original_bones=[n.GetName().rsplit(":",1)[-1].lower() for n in bones.values()],
               unit_cm=decl["unit_cm"])
    rig["bind_matrices"] = [rest[name].tolist() for name in names_ue]
    (work / "rig.json").write_text(json.dumps(rig), "utf8")


if __name__ == "__main__":
    try:
        read(Path(sys.argv[1]), Path(sys.argv[2]))
    except Exception:
        traceback.print_exc()
        sys.stderr.flush()
        os._exit(1)
    os._exit(0)
