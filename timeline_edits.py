"""Bake the displayed local rotation edits to a new FBX, using an isolated SDK process."""
import json
import logging
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation


def bake(source, dest, rig, frames, changes):
    for change in changes:
        first, last = change.get("from"), change.get("to")
        q = np.asarray(change.get("q"))
        if (change.get("bone") not in rig["bones"] or type(first) is not int or type(last) is not int
                or not 1 <= first <= last <= frames or q.shape != (4,) or q.dtype.kind not in "iuf"
                or not np.isfinite(q).all() or abs(np.linalg.norm(q)-1) > .001):
            raise ValueError("局部修改的关节、范围或旋转无效。")
    data = dict(forward=rig["forward"], up=rig["up"], changes=changes, frames=frames,
                names=dict(zip(rig["bones"], rig["original_bones"])))
    run = subprocess.run([sys.executable, "-s", "-B", "-X", "utf8", __file__, str(source), str(dest)],
                         cwd=dest.parent, input=json.dumps(data), capture_output=True, encoding="utf8")
    if run.returncode:
        logging.getLogger(__name__).error("Writing a timeline edit failed: %s", run.stderr)
        raise ValueError("修改版 FBX 未能导出，请查看 ComfyUI 控制台中的文件错误。")


def write(source, dest, data):
    import fbx
    import character_fbx as sdk
    mgr = fbx.FbxManager.Create()
    mgr.SetIOSettings(fbx.FbxIOSettings.Create(mgr, fbx.IOSROOT))
    scene = sdk.open_scene(mgr, source)
    stack = scene.GetSrcObject(fbx.FbxCriteria.ObjectType(fbx.FbxAnimStack.ClassId), 0)
    scene.SetCurrentAnimationStack(stack)
    layer = stack.GetMember(fbx.FbxCriteria.ObjectType(fbx.FbxAnimLayer.ClassId), 0)
    start = stack.GetLocalTimeSpan().GetStart().GetSecondDouble()
    fps = sdk.settings(scene)["fps"]
    times = [sdk.stamp(start+i/fps) for i in range(data["frames"])]
    basis = np.stack([data["forward"], np.cross(data["forward"], data["up"]), data["up"]])
    nodes = {n.GetName().split(":")[-1].lower(): n for n in sdk.walk(scene.GetRootNode())}
    def channel_values(prop):
        curves = [prop.GetCurve(layer, axis) for axis in "XYZ"]
        defaults = prop.Get()
        return np.array([[curve.Evaluate(t)[0] if curve and curve.KeyGetCount() else defaults[i]
                          for i, curve in enumerate(curves)] for t in times], dtype=float)

    grouped = {}
    for change in data["changes"]:
        grouped.setdefault(data["names"][change["bone"]].lower(), []).append(change)
    for name, changes in grouped.items():
        node = nodes[name]
        local = np.stack([sdk.matrix(node.EvaluateLocalTransform(t)) for t in times])
        raw = channel_values(node.LclRotation)
        translate = channel_values(node.LclTranslation)
        active = node.GetRotationActive()
        order = node.GetRotationOrder(sdk.PIVOT).name.removeprefix("eEuler").lower() if active else "xyz"
        axes = ["xyz".index(v) for v in order]
        pre = Rotation.from_euler("xyz", sdk.vec(node.GetPreRotation(sdk.PIVOT)), degrees=True).as_matrix() if active else np.eye(3)
        desired = np.stack([sdk.rot(m) for m in local])
        post = Rotation.from_euler(order, raw[:, axes], degrees=True).as_matrix().transpose(0,2,1) @ pre.T @ desired
        changed = np.zeros(len(times), dtype=bool)
        for change in changes:
            interval = slice(change["from"]-1, change["to"])
            desired[interval] = desired[interval] @ (basis.T @ Rotation.from_quat(change["q"]).as_matrix() @ basis)
            changed[interval] = True
        angles = Rotation.from_matrix(pre.T @ desired[changed] @ post[changed].transpose(0,2,1)).as_euler(order, degrees=True)
        result = raw.copy()
        old = raw[changed][:, axes]
        result[np.ix_(changed, axes)] = old + (angles-old+180) % 360-180
        sdk.curves(node.LclRotation, layer, times, result)
        scene.GetAnimationEvaluator().Reset()
        positions = np.stack([sdk.matrix(node.EvaluateLocalTransform(t))[:3,3] for t in times])
        adjustment = local[:,:3,3] - positions
        if np.any(abs(adjustment[changed]) > 1e-7):
            translate[changed] += adjustment[changed]
            sdk.curves(node.LclTranslation, layer, times, translate)
        scene.GetAnimationEvaluator().Reset()
    exporter = fbx.FbxExporter.Create(mgr, "")
    if not exporter.Initialize(str(dest), -1, mgr.GetIOSettings()) or not exporter.Export(scene):
        raise RuntimeError(exporter.GetStatus().GetErrorString())
    exporter.Destroy()


if __name__ == "__main__":
    try:
        write(Path(sys.argv[1]), Path(sys.argv[2]), json.load(sys.stdin))
    except Exception:
        import traceback
        traceback.print_exc()
        sys.stderr.flush()
        os._exit(1)
    os._exit(0)
