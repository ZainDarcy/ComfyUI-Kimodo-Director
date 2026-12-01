"""Translate only the authored timeline frames from the character's bind space into Kimodo observations."""
import math
from collections import defaultdict

import numpy as np
from scipy.spatial.transform import Rotation


def vector(value, size, label):
    data = np.asarray(value)
    if data.shape != (size,) or data.dtype.kind not in "iuf" or not np.isfinite(data).all():
        raise ValueError(f"{label}的数值无效。")
    return data.astype(float)


def rotation(matrix):
    return Rotation.from_matrix(matrix[:3, :3]).as_matrix()


def soma_space(rig):
    forward = np.array(rig["forward"])
    up = np.array(rig["up"])
    basis = np.stack([forward, np.cross(forward, up), up])
    return basis, basis @ np.array(rig["soma_alignment"])


def transfer_pose(source, target, lane, values):
    """Carry an explicitly chosen pose channel into the author character's timeline."""
    if lane == "pose:body":
        if (source["bones"] == target["bones"] and source["parents"] == target["parents"]
                and source["unit_cm"] == target["unit_cm"] and source["forward"] == target["forward"]
                and source["up"] == target["up"] and np.allclose(source["bind_matrices"], target["bind_matrices"])):
            return values
        raise ValueError("全身姿势使用了另一套骨架。请在动作回放中切换到编排角色，再取全身姿势；也可以单独取手脚的位置或旋转。")
    parts = lane.split(":")
    if len(parts) != 3 or parts[0] != "pose" or parts[2] not in ("p", "r"):
        raise ValueError("请选择要放入编排的姿势部位。")
    bone = parts[1]
    joint = source["soma_map"].get(bone)
    if not joint or target["soma_map"].get(bone) != joint:
        raise ValueError("编排角色没有这个姿势所需的对应关节。")
    if parts[2] == "p":
        return [vector(value, 3, "关节位置").tolist() for value in values]
    def spaces(rig):
        basis, to_plan = soma_space(rig)
        bind = np.array(rig["bind_matrices"][rig["bones"].index(bone)])
        return to_plan, basis @ rotation(bind) @ basis.T
    src_axes, src_bind = spaces(source)
    dst_axes, dst_bind = spaces(target)
    axes = dst_axes @ src_axes.T
    turns = Rotation.from_quat([vector(value, 4, "关节旋转") for value in values]).as_matrix()
    return Rotation.from_matrix(axes @ turns @ src_bind.T @ axes.T @ dst_bind).as_quat().tolist()


def model_space(rig, skel):
    from .skeleton_adapter import links
    basis, to_plan = soma_space(rig)
    mapping = links(skel)
    if not skel.name.startswith("soma"):
        from .nv_runtime.kimodo.skeleton.definitions import SOMASkeleton30
        from .skeleton_adapter import alignment
        to_plan = to_plan @ alignment(SOMASkeleton30(), skel, mapping).T
    return basis, to_plan, mapping


class TimelineConditions:
    def __init__(self, rows, rig):
        self.rows = rows
        self.rig = rig

    def for_model(self, model):
        import torch

        rig = self.rig
        skel = model.skeleton
        basis, to_plan, mapping = model_space(rig, skel)
        aliases = {bone: (index, skel.bone_index[name]) for index, bone in enumerate(rig["bones"])
                   if (name := mapping.get(rig["soma_map"].get(bone))) in skel.bone_index}
        model_bind = np.asarray(rig["bind_matrices"])
        binds = [basis @ rotation(matrix) @ basis.T for matrix in model_bind]
        local_scales = []
        if any("pose:body" in row["values"] for row in self.rows):
            for i, parent in enumerate(rig["parents"]):
                local = model_bind[i] if parent < 0 else np.linalg.solve(model_bind[parent], model_bind[i])
                axes = basis @ local[:3, :3] @ basis.T
                scale = np.linalg.norm(axes, axis=0)
                if np.linalg.det(axes) < 0:
                    scale[0] *= -1
                local_scales.append(scale)
        channels = defaultdict(dict)
        neutral = skel.neutral_joints.detach().cpu().numpy()
        right, left = neutral[skel.hip_joint_idx]
        yaw0 = math.atan2(right[2]-left[2], left[0]-right[0])
        first_heading = None
        for row in self.rows:
            tick = row["frame"] - 1
            authored = row["values"]
            if "route" in authored:
                point = vector(authored["route"], 3, "路点")
                if abs(point[2]) > 1e-5:
                    raise ValueError(f"第 {tick+1} 帧的路线只支持地面，需要高度时请摆骨盆位置。")
                channels["smooth_root_2d"][tick] = (to_plan.T @ point)[[0, 2]]
            if "heading" in authored:
                angle = authored["heading"]
                if type(angle) not in (float, int) or not math.isfinite(angle):
                    raise ValueError("身体朝向无效。")
                heading = yaw0 - math.radians(angle)
                channels["global_root_heading"][tick] = [math.cos(heading), math.sin(heading)]
                if tick == 0:
                    first_heading = heading
            if "pose:body" in authored:
                if "pelvis" not in aliases:
                    raise ValueError(f"第 {tick+1} 帧的全身姿势无法对应到所选模型的骨盆。")
                joints = np.asarray(authored["pose:body"])
                if joints.shape != (len(binds), 7) or joints.dtype.kind not in "iuf" or not np.isfinite(joints).all():
                    raise ValueError(f"第 {tick+1} 帧的全身姿势与角色不符。")
                shift = np.eye(4)
                shift[:3, :3] = Rotation.from_euler("z", authored.get("heading", 0), degrees=True).as_matrix()
                if "route" in authored:
                    shift[:3, 3] = authored["route"]
                worlds = []
                for i, (joint, parent) in enumerate(zip(joints, rig["parents"])):
                    m = np.eye(4)
                    m[:3, :3] = Rotation.from_quat(joint[3:]).as_matrix() * local_scales[i]
                    m[:3, 3] = joint[:3]
                    worlds.append((worlds[parent] if parent >= 0 else shift) @ m)
                pelvis = worlds[aliases["pelvis"][0]][:3, 3]
                ground = row.get("pelvisGround")
                if ground is not None:
                    ground = vector(ground, 2, "全身姿势的胯部站位")
                anchor = ground if ground is not None else authored.get("pose:pelvis:p")
                if anchor is not None:
                    offset = np.asarray(anchor)[:2] - pelvis[:2]
                    for world in worlds:
                        world[:2, 3] += offset
                for bone, (i, j) in aliases.items():
                    channels["global_joints_rots"][tick, j] = to_plan.T @ (rotation(worlds[i]) @ binds[i].T) @ to_plan
                channels["root_y_pos"][tick] = pelvis[2]
                if ground is not None:
                    position = (to_plan.T @ [*ground, 0])[[0, 2]]
                    route = channels["smooth_root_2d"].get(tick)
                    if route is not None and not np.allclose(route, position, atol=.002, rtol=0):
                        raise ValueError(f"第 {tick+1} 帧的全身姿势把胯移到了路点以外，请调整胯的位置或路点。")
                    channels["smooth_root_2d"][tick] = position
            for lane, value in authored.items():
                if lane in ("route", "heading", "pose:body"):
                    continue
                parts = lane.split(":")
                if len(parts) != 3 or parts[0] != "pose" or parts[1] not in aliases or parts[2] not in ("p", "r"):
                    raise ValueError(f"第 {tick+1} 帧的 {lane} 在当前角色或模型上没有对应部位。")
                bone, kind = parts[1:]
                i, j = aliases[bone]
                if kind == "r":
                    turn = Rotation.from_quat(vector(value, 4, "关节旋转")).as_matrix()
                    if "pose:body" in authored and Rotation.from_matrix(turn.T @ rotation(worlds[i])).magnitude() > .01:
                        raise ValueError(f"第 {tick+1} 帧的全身姿势与单关节旋转冲突。请调整时间线上的其中一项。")
                    channels["global_joints_rots"][tick, j] = to_plan.T @ (turn @ binds[i].T) @ to_plan
                else:
                    world_point = vector(value, 3, "关节位置")
                    if "pose:body" in authored:
                        posed = worlds[i][:3, 3]
                        if np.linalg.norm(posed - world_point) > .002:
                            raise ValueError(f"第 {tick+1} 帧的全身姿势与单关节位置冲突。请调整时间线上的其中一项。")
                    point = to_plan.T @ world_point
                    if bone == "pelvis":
                        root = channels["smooth_root_2d"].get(tick)
                        if root is not None and not np.allclose(root, point[[0, 2]], atol=.002):
                            raise ValueError(f"第 {tick+1} 帧的骨盆位置和路点冲突，请调整其中一项。")
                        channels["smooth_root_2d"][tick] = point[[0, 2]]
                        channels["root_y_pos"][tick] = point[1]
                    else:
                        channels["global_joints_positions"][tick, j] = point
        roots = channels.get("smooth_root_2d", {})
        for tick, joint in channels.get("global_joints_positions", {}):
            if tick not in roots:
                raise ValueError(f"第 {tick+1} 帧已指定关节的场景位置。请在这一帧定站位，或画一段经过这帧的连续路线。")
        tensors = {}
        for name, rows in channels.items():
            if rows:
                indices, values = zip(*sorted(rows.items()))
                tensors[name] = (torch.tensor(indices, device=model.device, dtype=torch.long),
                                 torch.as_tensor(np.stack(values), device=model.device, dtype=torch.float32))
        return FeatureTargets(tensors), first_heading


class FeatureTargets:
    """One value per (model frame, joint, feature), also valid after multi-prompt cropping."""
    name = "director-controls"

    def __init__(self, channels):
        self.channels = channels

    def update_constraints(self, data_dict, index_dict):
        for name, (indices, values) in self.channels.items():
            if len(indices):
                index_dict[name].append(indices)
                data_dict[name].append(values)

    def crop_move(self, start, end):
        cropped = {}
        for name, (indices, values) in self.channels.items():
            ticks = indices if indices.ndim == 1 else indices[:, 0]
            valid = (ticks >= start) & (ticks < end)
            selected = indices[valid].clone()
            if selected.ndim == 1:
                selected -= start
            else:
                selected[:, 0] -= start
            cropped[name] = selected, values[valid]
        return FeatureTargets(cropped)
