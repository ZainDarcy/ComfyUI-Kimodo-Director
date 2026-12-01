"""Bake SOMA motion into a template FBX and measure the reopened animation."""

import json
import os
import sys
import traceback
from pathlib import Path, PureWindowsPath

import fbx
import rig_names
import numpy as np
from scipy.spatial.transform import Rotation, Slerp

PIVOT = fbx.FbxNode.EPivotSet.eSourcePivot
FEET = ("foot_l", "ball_l", "foot_r", "ball_r")
IK = {
    "ik_foot_root": "root",
    "ik_hand_root": "root",
    "ik_foot_l": "foot_l",
    "ik_foot_r": "foot_r",
    "ik_hand_gun": "hand_r",
    "ik_hand_l": "hand_l",
    "ik_hand_r": "hand_r",
}
IDENTITY = np.eye(4)


def matrix(value):
    # SDK matrix access uses row vectors; all calculations below use column vectors.
    return np.array([[value.Get(j, i) for j in range(4)] for i in range(4)])


def vec(value):
    return np.array([value[i] for i in range(3)])


def unit(v):
    length = np.linalg.norm(v)
    if length < 1e-7:
        raise ValueError("无法从绑定姿势识别骨架方向，请检查大腿、脚和脚趾的位置。")
    return v / length


def rot(m):
    a = m[..., :3, :3]
    return a / np.linalg.norm(a, axis=-2, keepdims=True)


def transposed(m):
    return m.swapaxes(-1, -2)


def bind_forward_axes(rest, forward):
    """Express the rig's neutral forward in each carrier's bone space."""
    return {name: (rot(rest[name]).T @ forward).tolist()
            for name in ("root", "pelvis") if name in rest}


def helper_pose(body, body_bind, helper_bind):
    # IK markers follow the attachment point and orientation, without copying animated squash/stretch.
    delta = body @ np.linalg.inv(body_bind)
    u, _, vt = np.linalg.svd(delta[..., :3,:3])
    basis = u @ vt
    result = np.broadcast_to(helper_bind, delta.shape).copy()
    result[..., :3,:3] = basis @ helper_bind[:3,:3]
    result[..., :3,3] = body[..., :3,3] + (basis @ (helper_bind[:3,3]-body_bind[:3,3]))
    return result


def walk(node):
    for i in range(node.GetChildCount()):
        child = node.GetChild(i)
        yield child
        yield from walk(child)


def key(node):
    return rig_names.name_of(node.GetName())


def stamp(seconds):
    t = fbx.FbxTime()
    t.SetSecondDouble(float(seconds))
    return t


def open_scene(manager, path):
    scene = fbx.FbxScene.Create(manager, "Template")
    loader = fbx.FbxImporter.Create(manager, "")
    # The browser reads embedded materials directly. Bone inspection never
    # needs to unpack textures alongside a user's FBX or a bundled preset.
    manager.GetIOSettings().SetBoolProp("Import|AdvOptGrp|FileFormat|Fbx|ExtractEmbeddedData",False)
    if not loader.Initialize(str(path), -1, manager.GetIOSettings()) or not loader.Import(scene):
        raise ValueError(f"读取 {path} 失败：{loader.GetStatus().GetErrorString()}")
    loader.Destroy()
    return scene


def settings(scene):
    g = scene.GetGlobalSettings()
    axes = [
        fbx.FbxPropertyInteger1(g.FindProperty(k)).Get()
        for k in ("UpAxis", "UpAxisSign", "FrontAxis", "FrontAxisSign", "CoordAxis", "CoordAxisSign")
    ]
    mode = g.GetTimeMode()
    fps = g.GetCustomFrameRate() if mode == fbx.FbxTime.EMode.eCustom else fbx.FbxTime.GetFrameRate(mode)
    if fps <= 0:
        raise ValueError("模板未声明有效帧率。")
    return {"axes": axes, "time_mode": mode.value, "fps": fps, "unit_cm": g.GetSystemUnit().GetScaleFactor()}


def skeleton_nodes(scene):
    nodes = list(walk(scene.GetRootNode()))
    bones = [n for n in nodes if n.GetSkeleton()]
    # The hierarchy above a skeleton can include null/armature transforms.
    keep = set()
    for n in bones:
        while n and n != scene.GetRootNode() and n.GetUniqueID() not in keep:
            keep.add(n.GetUniqueID())
            n = n.GetParent()
    chain = [n for n in nodes if n.GetUniqueID() in keep]
    if len({key(n) for n in chain}) != len(chain):
        raise ValueError("模板中有重复骨名或多套同名骨架，请只保留一个角色骨架。")
    return chain, {key(n): n for n in bones}


def bind_matrices(scene, nodes):
    bind = {}
    for i in range(scene.GetPoseCount()):
        pose = scene.GetPose(i)
        if pose.IsBindPose():
            for j in range(pose.GetCount()):
                n = pose.GetNode(j)
                if n:
                    m = matrix(pose.GetMatrix(j))
                    uid = n.GetUniqueID()
                    if uid in bind and not np.allclose(bind[uid], m, atol=1e-5):
                        raise ValueError(f"多组 bind pose 不一致：{n.GetName()}")
                    bind[uid] = m
    result = {}
    for n in nodes:
        name = key(n)
        parent = result.get(key(n.GetParent()), IDENTITY)
        result[name] = bind.get(n.GetUniqueID(), parent @ matrix(n.EvaluateLocalTransform()))
    return result


def strip_scene(scene):
    info = scene.GetSceneInfo()
    if info:
        # This source-application field survives the SDK's normal re-export.
        # Treat foreign Windows and POSIX filenames identically on every host.
        original = str(info.Original_FileName.Get())
        if original:
            info.Original_FileName.Set(PureWindowsPath(original).name)
    group = fbx.FbxCriteria.ObjectType(fbx.FbxAnimStack.ClassId)
    while scene.GetSrcObjectCount(group):
        scene.GetSrcObject(group, 0).Destroy(True)
    scene.GetAnimationEvaluator().Reset()
    chain, _ = skeleton_nodes(scene)
    keep = {n.GetUniqueID() for n in chain}
    for n in reversed(list(walk(scene.GetRootNode()))):
        if n.GetUniqueID() not in keep:
            for j in range(scene.GetPoseCount()):
                pose = scene.GetPose(j)
                index = pose.Find(n)
                if index >= 0:
                    pose.Remove(index)
            n.Destroy()
        elif n.GetMesh():
            n.RemoveNodeAttribute(n.GetMesh())
    while scene.GetGeometryCount():
        scene.GetGeometry(0).Destroy()
    for count, get in (
        (scene.GetMaterialCount, scene.GetMaterial),
        (scene.GetTextureCount, scene.GetTexture),
        (scene.GetVideoCount, scene.GetVideo),
    ):
        while count():
            get(0).Destroy()


def body_mapping(bones, names):
    out = {"pelvis": "Hips", "head": "Head", "neck_01": "Neck1", "neck_02": "Neck2"}
    spines = sorted(k for k in bones if k.startswith("spine_") and k[6:].isdigit())
    for joint, index in zip(
        ("Spine1", "Spine2", "Chest"), np.linspace(0, len(spines) - 1, 3).round().astype(int)
    ):
        if spines:
            out[spines[index]] = joint
    for side, prefix in (("l", "Left"), ("r", "Right")):
        parts = {
            "clavicle": "Shoulder",
            "upperarm": "Arm",
            "lowerarm": "ForeArm",
            "thigh": "Leg",
            "calf": "Shin",
            "foot": "Foot",
            "ball": "ToeBase",
        }
        parts["hand"] = "Hand"
        out.update({f"{bone}_{side}": prefix + joint for bone, joint in parts.items()})
    required = [
        "pelvis",
        "head",
        *FEET,
        *(f"{part}_{side}" for side in "lr" for part in ("thigh", "calf", "hand", "upperarm", "lowerarm")),
    ]
    missing = [n for n in required if n not in bones]
    if missing:
        raise ValueError("UE 人形骨架缺少所需骨名：" + ", ".join(missing))
    out = {k: v for k, v in out.items() if k in bones}
    missing = set(out.values()) - set(names)
    if missing:
        raise ValueError("SOMA 动作缺少关节：" + ", ".join(sorted(missing)))
    return out


def body_basis(left, forward, up):
    left = unit(left - up * np.dot(left, up))
    forward = unit(forward - up * np.dot(forward, up) - left * np.dot(forward, left))
    return np.column_stack((left, up, forward))


def yaw_angle(a, b, up):
    return np.arctan2(np.cross(a, b) @ up, np.sum(a * b, axis=-1))


def horizontal_heading(delta, forward, up):
    direction = delta @ forward
    horizontal = direction - (direction @ up)[..., None] * up
    # Looking straight up/down has no horizontal direction. The head's side
    # axis still defines a stable yaw at that pole.
    side = np.cross(up, forward)
    return np.where(np.linalg.norm(horizontal, axis=-1) > 1e-5,
                    yaw_angle(forward, horizontal, up), yaw_angle(side, delta @ side, up))


def finger_motion(bones, xyz, neutral, data, times, body_alignment):
    """Transfer finger rotations relative to the tracked hand."""
    names = {name: i for i, name in enumerate(data["names"])}
    global_rots = data["global_rot_mats"]
    source_times = np.arange(len(global_rots)) / float(data["fps"])
    deltas, mapped, animated = {}, {}, []
    for side, wrist in (("l", "LeftHand"), ("r", "RightHand")):
        hand = "hand_" + side
        if wrist not in names:
            continue
        # Non-thumb SOMA77 joints 1..4 are the metacarpal plus three phalanges.
        targets = {}
        for digit in ("thumb", "index", "middle", "ring", "pinky"):
            segments = (["metacarpal"] if digit != "thumb" else []) + ["01", "02", "03"]
            for i, seg in enumerate(segments, 1):
                target = f"{digit}_{seg}_{side}"
                source = f"{wrist}{digit.title()}{i}"
                if target in bones and source in names:
                    targets[target] = source

        alignment = body_alignment
        index, pinky = "index_01_" + side, "pinky_01_" + side
        if index in targets and pinky in targets:

            def palm_frame(w, i, p):
                along = (i + p) / 2 - w
                across = i - p
                normal = np.cross(along, across)
                if np.linalg.norm(normal) < 1e-8:
                    return None
                x, z = unit(along), unit(normal)
                return np.column_stack((x, np.cross(z, x), z))

            target_frame = palm_frame(xyz[hand], xyz[index], xyz[pinky])
            source_frame = palm_frame(neutral[wrist], neutral[targets[index]], neutral[targets[pinky]])
            if target_frame is not None and source_frame is not None:
                alignment = target_frame @ source_frame.T

        for target, source in targets.items():
            # Bypass unmapped target transforms. If the rig omits a metacarpal,
            # the first phalanx inherits that source rotation relative to the wrist.
            parent = bones[target].GetParent()
            while parent and key(parent) != hand and key(parent) not in targets:
                parent = parent.GetParent()
            if not parent:
                continue
            source_parent = targets.get(key(parent), wrist)
            relative = transposed(global_rots[:, names[source_parent]]) @ global_rots[:, names[source]]
            rotations = Rotation.from_matrix(relative)
            angles = (rotations[0].inv() * rotations).magnitude()
            if np.rad2deg(angles.max()) > 0.01:
                animated.append(target)
            if np.rad2deg(angles.max()) < 0.001:
                local = rotations[0].as_matrix()
            else:
                local = Slerp(source_times, rotations)(times).as_matrix()
            deltas[target] = alignment @ local @ alignment.T
            mapped[target] = source
    return deltas, {"mapped": mapped, "animated": animated}


def resample(data, times, mapping):
    names = list(data["names"])
    src = np.arange(len(data["posed_joints"])) / float(data["fps"])

    def interp(values):
        return np.stack([np.interp(times, src, col) for col in values.T], axis=1)

    rotations = {}
    for name, joint in mapping.items():
        r = Rotation.from_matrix(data["global_rot_mats"][:, names.index(joint)])
        rotations[name] = (Slerp(src, r)(times) if len(src) > 1 else r).as_matrix()
    from contact_quality import foot_channels
    contacts = foot_channels(data["foot_contacts"][np.rint(times * float(data["fps"])).astype(int)])
    positions = data["posed_joints"]
    toe_vectors = {
        s: interp(positions[:, names.index(side + "ToeBase")] - positions[:, names.index(side + "Foot")])
        for s, side in (("l", "Left"), ("r", "Right"))
    }
    return rotations, interp(positions[:, names.index("Hips")]), contacts, toe_vectors


def skin_probes(scene):
    """Collect skin influences of foot-dominated vertices before removing the mesh."""
    surfaces = []
    skin_type = fbx.FbxDeformer.EDeformerType.eSkin
    for node in walk(scene.GetRootNode()):
        mesh = node.GetMesh()
        if not mesh or mesh.GetDeformerCount(skin_type) == 0:
            continue
        skin = mesh.GetDeformer(0, skin_type)
        if skin.GetClusterCount() == 0:
            continue
        pts = np.array([vec(p) for p in mesh.GetControlPoints()])
        points = np.column_stack((pts, np.ones(len(pts))))
        geo = fbx.FbxAMatrix()
        geo.SetTRS(
            node.GetGeometricTranslation(PIVOT),
            node.GetGeometricRotation(PIVOT),
            node.GetGeometricScaling(PIVOT),
        )
        geo = matrix(geo)
        clusters = []
        side_weights = np.zeros((2, len(pts)))
        for i in range(skin.GetClusterCount()):
            c = skin.GetCluster(i)
            if not c.GetLink():
                continue
            name = key(c.GetLink())
            ids = np.asarray(c.GetControlPointIndices(), dtype=int)
            weights = np.asarray(c.GetControlPointWeights())
            if name in FEET:
                side_weights[int(name.endswith("_r")), ids] += weights
            link_bind, mesh_bind = fbx.FbxAMatrix(), fbx.FbxAMatrix()
            c.GetTransformLinkMatrix(link_bind)
            c.GetTransformMatrix(mesh_bind)
            clusters.append((name, ids, weights, np.linalg.solve(matrix(link_bind), matrix(mesh_bind) @ geo)))
        for side, total in enumerate(side_weights):
            chosen = np.flatnonzero(total >= 0.5)
            if not len(chosen):
                continue
            parts = []
            sums = np.zeros(len(chosen))
            for name, ids, weights, transform in clusters:
                active = np.isin(ids, chosen) & (weights > 0)
                if not active.any():
                    continue
                index = np.searchsorted(chosen, ids[active])
                values = points[ids[active]] @ transform.T * weights[active, None]
                parts.append((name, index, values))
                sums[index] += weights[active]
            surfaces.append((side, sums, parts))
    return surfaces


def foot_heights(worlds, up, probes, surfaces):
    height = np.stack(
        [(worlds[k][..., :3, :3] @ probes[k] + worlds[k][..., :3, 3]) @ up for k in FEET], axis=-1
    )
    minimum = np.stack((height[..., :2].min(axis=-1), height[..., 2:].min(axis=-1)), axis=-1)
    skinned_sides = set()
    for side, sums, parts in surfaces:
        out = np.zeros((*minimum.shape[:-1], len(sums)))
        for name, ids, weighted_local in parts:
            out[..., ids] += (up @ worlds[name][..., :3, :]) @ weighted_local.T
        lowest = (out / sums).min(axis=-1)
        minimum[..., side] = np.minimum(minimum[..., side], lowest) if side in skinned_sides else lowest
        skinned_sides.add(side)
    return minimum


def plan(scene, data, mode, surfaces):
    nodes, bones = skeleton_nodes(scene)
    names = list(data["names"])
    mapping = body_mapping(bones, names)
    bind = bind_matrices(scene, nodes)
    xyz = {k: v[:3, 3] for k, v in bind.items()}
    neutral = dict(zip(names, data["neutral"]))
    decl = settings(scene)
    axis, sign = decl["axes"][:2]
    up = np.eye(3)[axis] * sign
    src_up = np.array([0.0, 1.0, 0.0])
    basis = body_basis(
        xyz["thigh_l"] - xyz["thigh_r"], sum(xyz[f"ball_{s}"] - xyz[f"foot_{s}"] for s in "lr"), up
    )
    src_basis = body_basis(
        neutral["LeftLeg"] - neutral["RightLeg"],
        sum(neutral[s + "ToeBase"] - neutral[s + "Foot"] for s in ("Left", "Right")),
        src_up,
    )
    align = basis @ src_basis.T
    forward = basis[:, 2]
    # UE exports (X, -Y, Z) in the default Z-up FBX. Express UE headings
    # in the template's native coordinates without converting the FBX scene.
    end = (len(data["posed_joints"]) - 1) / float(data["fps"])
    last_frame = max(0, round(len(data["posed_joints"]) * decl["fps"] / float(data["fps"])) - 1)
    times = np.arange(last_frame + 1) / decl["fps"]
    source_times = np.minimum(times, end)
    source, hips, contacts, toe_vectors = resample(data, source_times, mapping)
    fingers, finger_report = finger_motion(bones, xyz, neutral, data, source_times, align)
    delta = align @ source["pelvis"] @ align.T
    heading = np.unwrap(horizontal_heading(delta, forward, up))
    oriented = np.broadcast_to(align, (len(times), 3, 3))
    expected_toes = {s: (oriented @ v[..., None])[..., 0] for s, v in toe_vectors.items()}
    yaw = Rotation.from_rotvec(heading[:, None] * up).as_matrix()

    def leg_length(pos, a, b, c):
        return np.linalg.norm(pos[a] - pos[b]) + np.linalg.norm(pos[b] - pos[c])

    scale = sum(leg_length(xyz, "thigh_" + s, "calf_" + s, "foot_" + s) for s in "lr") / sum(
        leg_length(neutral, s + "Leg", s + "Shin", s + "Foot") for s in ("Left", "Right")
    )
    travel = (hips - hips[0]) @ align.T * scale
    sway = np.zeros_like(travel)
    if "smooth_root_pos" in data:
        # The map uses real metres. Hip sway and target leg length must not
        # distort a route the animator authored in those units.
        track = data["smooth_root_pos"]
        sample_seconds = np.arange(len(track)) / float(data["fps"])
        route = np.column_stack([np.interp(source_times, sample_seconds, axis) for axis in track.T])
        sway = (hips - route) @ align.T * scale
        sway -= (sway @ up)[:, None] * up
        travel = (route - route[0]) @ align.T * (100. / decl["unit_cm"])
    travel -= (travel @ up)[:, None] * up
    # SOMA's neutral joints can be pelvis-centred. Posed hips already include
    # their height above the floor; only the difference belongs on the bind hips.
    sole = min(neutral[k][1] for k in neutral if k in
               ("LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase", "LeftToeEnd", "RightToeEnd"))
    bob = (hips[:, 1] - (neutral["Hips"][1] - sole)) * scale
    count = len(times)
    worlds, locals_ = {}, {}

    helpers = {k: v for k, v in IK.items() if k in bones}

    children = {"upperarm": ("lowerarm", "ForeArm"), "lowerarm": ("hand", "Hand"),
                "thigh": ("calf", "Shin"), "calf": ("foot", "Foot"), "foot": ("ball", "ToeBase")}
    mapped_basis = {}
    neutral_world = {}
    for node in nodes:
        k = key(node)
        parent = key(node.GetParent())
        rest = neutral_world[parent] @ np.linalg.solve(bind[parent], bind[k]) if parent in neutral_world else bind[k].copy()
        if k in mapping:
            part = k.rsplit("_", 1)[0]
            mapped_basis[k] = bind[k][:3, :3]
            if part in children:
                side = k[-1]
                child = children[part][0] + "_" + side
                src_child = ("Left" if side == "l" else "Right") + children[part][1]
                a = unit(xyz[child] - xyz[k])
                b = unit(align @ (neutral[src_child] - neutral[mapping[k]]))
                mapped_basis[k] = Rotation.align_vectors([b], [a])[0].as_matrix() @ mapped_basis[k]
            rest[:3, :3] = mapped_basis[k]
        neutral_world[k] = rest
    # Bind geometry determines one constant character height. No contact or
    # sampled frame participates in this calibration.
    floor = xyz["root"] @ up if "root" in xyz else min(xyz[k] @ up for k in FEET)
    probes = {k: np.linalg.solve(bind[k][:3, :3], up * (floor - xyz[k] @ up)) for k in FEET}
    bob += floor - foot_heights(neutral_world, up, probes, surfaces).min()

    # Helpers can occur before their body targets in FBX traversal.
    def solve(n):
        k = key(n)
        if k in worlds:
            return worlds[k]
        parent = n.GetParent()
        if parent == scene.GetRootNode():
            pw, pb = IDENTITY, IDENTITY
        else:
            pw, pb = solve(parent), bind[key(parent)]
        local_bind = np.linalg.solve(pb, bind[k])
        world = np.broadcast_to(pw @ local_bind, (count, 4, 4)).copy()
        if k == "root" and mode == "RM":
            world[:, :3, 3] = xyz[k] + travel
            world[:, :3, :3] = yaw @ bind[k][:3, :3]
        elif k in fingers:
            inherited = rot(pw) @ rot(pb).T
            world[:, :3, :3] = inherited @ fingers[k] @ bind[k][:3, :3]
        elif k in mapping:
            world[:, :3, :3] = oriented @ source[k] @ align.T @ mapped_basis[k]
            if k == "pelvis":
                world[:, :3, 3] = xyz[k] + sway + bob[:, None] * up
                if mode == "RM":
                    world[:, :3, 3] += travel
        elif k in helpers:
            target = helpers[k]
            world = solve(bones[target]) @ np.linalg.solve(bind[target], bind[k])
        worlds[k] = world
        locals_[k] = np.linalg.inv(pw) @ world
        return world

    for node in nodes:
        solve(node)
    return nodes, locals_, times, contacts, probes, helpers, up, forward, expected_toes, finger_report


def curves(prop, layer, stamps, values):
    for i, axis in enumerate("XYZ"):
        curve = prop.GetCurve(layer, axis, True)
        curve.KeyModifyBegin()
        for t, v in zip(stamps, values[:, i]):
            index = curve.KeyAdd(t)[0]
            curve.KeySetValue(index, float(v))
            curve.KeySetInterpolation(index, fbx.FbxAnimCurveDef.EInterpolationType.eInterpolationLinear)
        curve.KeyModifyEnd()


def animate(scene, nodes, local, times, mode):
    stack = fbx.FbxAnimStack.Create(scene, mode)
    layer = fbx.FbxAnimLayer.Create(scene, "Motion")
    stack.AddMember(layer)
    scene.SetCurrentAnimationStack(stack)
    stamps = [stamp(s) for s in times]
    span = fbx.FbxTimeSpan(stamps[0], stamps[-1])
    stack.SetLocalTimeSpan(span)
    scene.GetGlobalSettings().SetTimelineDefaultTimeSpan(span)
    for n in nodes:
        desired = local[key(n)]
        default = matrix(n.EvaluateLocalTransform())
        if np.allclose(desired, default, atol=1e-6, rtol=0):
            continue
        rotation = rot(desired)
        if not np.allclose(transposed(rotation) @ rotation, np.eye(3), atol=2e-5) or np.any(
            np.linalg.det(rotation) < 0
        ):
            raise ValueError(f"骨骼 {n.GetName()} 含镜像缩放或剪切，请提供已烘焙的参考骨架。")
        r0 = rot(default)
        scale = np.linalg.norm(desired[:,:3,:3],axis=1)
        initial_scale = vec(n.LclScaling.Get())
        if not np.allclose(scale,initial_scale,atol=1e-6,rtol=0):
            curves(n.LclScaling,layer,stamps,scale)
        if not np.allclose(rotation, r0, atol=1e-7):
            order = (
                n.GetRotationOrder(PIVOT).name.removeprefix("eEuler").lower()
                if n.GetRotationActive()
                else "xyz"
            )
            if sorted(order) != list("xyz"):
                raise ValueError(f"不支持的旋转顺序：{n.GetName()} {order}")
            indices = ["xyz".index(c) for c in order]
            pre = (
                Rotation.from_euler("xyz", vec(n.GetPreRotation(PIVOT)), degrees=True).as_matrix()
                if n.GetRotationActive()
                else np.eye(3)
            )
            raw = Rotation.from_euler(order, vec(n.LclRotation.Get())[indices], degrees=True).as_matrix()
            post_inverse = raw.T @ pre.T @ r0
            angles = Rotation.from_matrix(pre.T @ rotation @ post_inverse.T).as_euler(order)
            xyz = np.empty_like(angles)
            xyz[:, indices] = np.rad2deg(np.unwrap(angles, axis=0))
            curves(n.LclRotation, layer, stamps, xyz)
        lever = (
            -vec(n.GetRotationPivot(PIVOT))
            + vec(n.GetScalingOffset(PIVOT))
            + (1 - vec(n.LclScaling.Get())) * vec(n.GetScalingPivot(PIVOT))
        )
        translation = (
            vec(n.LclTranslation.Get()) + desired[:, :3, 3] - default[:3, 3] - (rotation - r0) @ lever
        )
        translation += (rotation @ ((scale-initial_scale)*vec(n.GetScalingPivot(PIVOT)))[:,:,None])[:,:,0]
        if not np.allclose(translation, vec(n.LclTranslation.Get()), atol=1e-5, rtol=0):
            curves(n.LclTranslation, layer, stamps, translation)


def bind_signature(scene):
    nodes, bones = skeleton_nodes(scene)
    # Include null parents: an extra axis-compensation transform changes these paths.
    node_ids = {n.GetUniqueID() for n in nodes}
    paths = {}
    for n in nodes:
        paths[key(n)] = paths.get(key(n.GetParent()), "") + "/" + n.GetName()
    poses = {}
    for i in range(scene.GetPoseCount()):
        p = scene.GetPose(i)
        if p.IsBindPose():
            for j in range(p.GetCount()):
                n = p.GetNode(j)
                if n and n.GetUniqueID() in node_ids:
                    poses[(p.GetName(), paths[key(n)])] = matrix(p.GetMatrix(j))
    return ({paths[k] for k in bones}, poses, bind_matrices(scene, nodes))


def readback(
    scene, signature, decl, times, contacts, probes, helpers, up, forward, surfaces, expected_toes, pose_file
):
    _, bones = skeleton_nodes(scene)
    paths, poses, rest = bind_signature(scene)
    before_paths, before_poses, before_rest = signature
    if settings(scene) != decl or paths != before_paths or poses.keys() != before_poses.keys():
        raise ValueError("回读检查失败：轴系、单位、帧率、骨层级或 bind pose 条目发生变化。")
    if scene.GetGeometryCount() or any(n.GetMesh() for n in walk(scene.GetRootNode())):
        raise ValueError("回读检查失败：成品中仍有几何体。")
    cm = decl["unit_cm"]
    max_dist = max_angle = max_scale = 0.0
    for orig, final in ((before_poses, poses), (before_rest, rest)):
        for k, a in orig.items():
            b = final[k]
            max_dist = max(max_dist, np.linalg.norm(a[:3, 3] - b[:3, 3]) * cm)
            max_angle = max(max_angle, np.rad2deg(Rotation.from_matrix(rot(a).T @ rot(b)).magnitude()))
            max_scale = max(
                max_scale,
                np.max(np.abs(np.linalg.norm(a[:3, :3], axis=0) - np.linalg.norm(b[:3, :3], axis=0))),
            )
    if max_dist > 0.01 or max_angle > 0.01 or max_scale > 1e-4:
        raise ValueError(f"回读绑定姿势不一致：{max_dist:.5f} cm，{max_angle:.5f}°，缩放 {max_scale:.5f}")
    frames, sole_marks = [], []

    measured_yaw=[]
    measured_gaze=[]
    positions, root_rotations, pelvis_offsets, wrist_errors = [], [], [], []
    errors = {k: {"cm": 0.0, "degrees": 0.0} for k in helpers}
    for i, sec in enumerate(times):
        t = stamp(sec)
        w = {k: matrix(n.EvaluateGlobalTransform(t)) for k, n in bones.items()}
        pose_file.write(np.asarray([m[:3, :] for m in w.values()], dtype="<f4").tobytes())
        carrier = "root" if "root" in w else "pelvis"
        positions.append(w[carrier][:3, 3])
        root_rotations.append(rot(w[carrier]))
        pelvis_local = np.linalg.solve(w[carrier], w["pelvis"])[:3, 3]
        ref_local = np.linalg.solve(rest[carrier], rest["pelvis"])[:3, 3]
        displacement = rest[carrier][:3, :3] @ (pelvis_local - ref_local)
        pelvis_offsets.append(np.linalg.norm(displacement - up * (displacement @ up)) * cm)
        for side in "lr":
            arm, hand = "lowerarm_" + side, "hand_" + side
            wr = rot(w[arm]).T @ rot(w[hand])
            br = rot(rest[arm]).T @ rot(rest[hand])
            wrist_errors.append(np.rad2deg(Rotation.from_matrix(br.T @ wr).magnitude()))
        lowest = foot_heights(w, up, probes, surfaces) * cm
        sole_marks.append([(w[k][:3,:3] @ probes[k] + w[k][:3,3])*cm for k in FEET])
        body_forward = rot(w["pelvis"]) @ rot(rest["pelvis"]).T @ forward
        measured_yaw.append(yaw_angle(forward,body_forward,up))
        measured_gaze.append(np.rad2deg(horizontal_heading(rot(w["head"]) @ rot(rest["head"]).T, forward, up)))
        angles = [
            float(
                np.rad2deg(
                    yaw_angle(
                        body_forward - up * (body_forward @ up),
                        w["ball_" + s][:3, 3]
                        - w["foot_" + s][:3, 3]
                        - up * ((w["ball_" + s][:3, 3] - w["foot_" + s][:3, 3]) @ up),
                        up,
                    )
                )
            )
            for s in "lr"
        ]
        toe_error = []
        for side in "lr":
            measured = unit(w["ball_" + side][:3, 3] - w["foot_" + side][:3, 3])
            expected = unit(expected_toes[side][i])
            toe_error.append(
                float(
                    np.rad2deg(np.arctan2(np.linalg.norm(np.cross(measured, expected)), measured @ expected))
                )
            )
        frames.append(
            {
                "frame": i,
                "seconds": float(sec),
                "left_cm": lowest[0],
                "right_cm": lowest[1],
                "lowest_cm": min(lowest),
                "contacts": contacts[i].astype(int).tolist(),
                "toe_yaw_deg": angles,
                "toe_vs_source_deg": toe_error,
            }
        )
        for helper, body in helpers.items():
            expected = helper_pose(w[body],rest[body],rest[helper])
            dist = np.linalg.norm(w[helper][:3, 3] - expected[:3, 3]) * cm
            angle = np.rad2deg(Rotation.from_matrix(rot(expected).T @ rot(w[helper])).magnitude())
            errors[helper]["cm"] = max(errors[helper]["cm"], dist)
            errors[helper]["degrees"] = max(errors[helper]["degrees"], angle)
    p = np.array(positions)
    horizontal = (p - (p @ up)[:, None] * up) * cm
    carrier_positions = p * cm if carrier == "root" else horizontal
    root_excursion = np.linalg.norm(carrier_positions - carrier_positions[0], axis=1).max()
    root_angle = Rotation.from_matrix(transposed(root_rotations[0]) @ np.array(root_rotations)).magnitude()
    yaw_degrees=np.rad2deg(np.unwrap(measured_yaw))
    support_errors = []
    for frame in frames:
        flags = frame["contacts"]
        contact_heights = [
            frame[key]
            for key, active in zip(("left_cm", "right_cm"), (any(flags[:2]), any(flags[2:])))
            if active
        ]
        if contact_heights:
            support_errors.append(max(map(abs, contact_heights)))
    return {
        "settings": decl,
        "axis_declaration_unchanged": True,
        "bones": len(bones),
        "same_bone_paths": True,
        "mesh_count": 0,
        "explicit_bind_entries": len(poses),
        "bind_max_cm": max_dist,
        "bind_max_deg": max_angle,
        "bind_max_scale_delta": max_scale,
        "helpers": errors,
        "root_path_cm": float(np.linalg.norm(np.diff(horizontal, axis=0), axis=1).sum()),
        "root_net_cm": float(np.linalg.norm(horizontal[-1] - horizontal[0])),
        "root_max_excursion_cm": float(root_excursion),
        "root_max_rotation_deg": float(np.rad2deg(root_angle).max()),
        "facing_start_offset_deg":float(yaw_degrees[0]),
        "facing_peak_offset_deg":float(np.max(abs(yaw_degrees))),
        "facing_net_turn_deg":float(yaw_degrees[-1]-yaw_degrees[0]),
        "gaze_start_offset_deg": float(measured_gaze[0]),
        "gaze_peak_offset_deg": float(np.max(np.abs(measured_gaze))),
        "motion_carrier": carrier,
        "pelvis_max_horizontal_cm": max(pelvis_offsets) if carrier == "root" else None,
        "wrist_max_relative_bind_deg": max(wrist_errors),
        "contact_frames": len(support_errors),
        "support_max_abs_cm": max(map(abs, support_errors), default=None),
        "frames": frames,
    }, np.asarray(sole_marks), horizontal


def main(work, target):

    manager = fbx.FbxManager.Create()
    io = fbx.FbxIOSettings.Create(manager, fbx.IOSROOT)
    manager.SetIOSettings(io)
    for leaf in ("Texture", "Material", "ExtractEmbeddedData"):
        io.SetBoolProp("Import|IncludeGrp|" + leaf, False)
    for leaf in ("Texture", "Material", "Embedded"):
        io.SetBoolProp("Export|AdvOptGrp|Fbx|" + leaf, False)
    report = {
        "template": Path(target).name,
        "foot_measurement": "linear-skinned foot vertices (weight >= 0.5); ankle/ball sole probes for sides without skin",
        "clips": {},
    }
    clips = {}
    bone_order = None
    support_tracks = {}
    with np.load(work / "motion.npz", allow_pickle=False) as data, (work / "poses.bin").open("wb") as poses:
        for mode in ("RM", "IP"):
            scene = open_scene(manager, target)
            rate = float(data["fps"])
            tm = fbx.FbxTime.ConvertFrameRateToTimeMode(rate)
            scene.GetGlobalSettings().SetTimeMode(tm)
            if tm == fbx.FbxTime.EMode.eCustom:
                scene.GetGlobalSettings().SetCustomFrameRate(rate)
            decl = settings(scene)
            signature = bind_signature(scene)
            surfaces = skin_probes(scene)

            report["foot_vertices_LR"] = [
                sum(len(sums) for side, sums, _ in surfaces if side == i) for i in range(2)
            ]
            strip_scene(scene)
            nodes, local, times, contacts, probes, helpers, up, fwd, expected_toes, report["fingers"] = plan(
                scene, data, mode, surfaces
            )
            animate(scene, nodes, local, times, mode)
            dest = work / "fbx" / ("motion_" + mode + ".fbx")
            exporter = fbx.FbxExporter.Create(manager, "")
            if not exporter.Initialize(
                dest.name, manager.GetIOPluginRegistry().GetNativeWriterFormat(), io
            ) or not exporter.Export(scene):
                raise ValueError(f"保存 FBX 失败：{exporter.GetStatus().GetErrorString()}")
            exporter.Destroy()
            actual = open_scene(manager, dest)
            _, bones = skeleton_nodes(actual)
            names = list(bones)
            if bone_order is not None and names != bone_order:
                raise ValueError("RM/IP 骨骼顺序不一致。")
            bone_order = names
            clips[mode] = {"frames": len(times), "offset": poses.tell() // 4}
            clip, marks, root_cm = readback(
                actual,
                signature,
                decl,
                times,
                contacts,
                probes,
                helpers,
                up,
                fwd,
                surfaces,
                expected_toes,
                poses,
            )
            report["clips"][mode] = clip

            heights = np.array([[row["left_cm"], row["right_cm"]] for row in clip["frames"]])
            support_tracks[mode] = (marks, root_cm, heights, contacts)
            actual.Destroy()
            scene.Destroy()
    from contact_quality import inspect_support
    for mode, (marks, root_cm, heights, contacts) in support_tracks.items():
        # The ordinary IP bake removes carrier travel while keeping world-space limb rotations.
        # Restore that travel only for measuring a planted mark against the ground.
        if mode == "IP":
            stride = support_tracks["RM"][1] - root_cm
            marks = marks + (stride-stride[0])[:, None, :]
        report["clips"][mode]["contact_quality"] = inspect_support(marks, heights, contacts, up, decl["fps"])
    (work / "clips.json").write_text(json.dumps(clips), encoding="utf-8")
    (work / "fbx" / "检查报告.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8"
    )


if __name__ == "__main__":
    try:
        main(Path(sys.argv[1]), sys.argv[2])
    except Exception:
        traceback.print_exc()
        sys.stderr.flush()
        os._exit(1)
    # Some Windows bindings crash in static destructors during interpreter shutdown.
    os._exit(0)
