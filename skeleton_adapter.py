"""Map the selected model skeleton to the timeline and character export."""
import copy
import numpy as np

from .native_motion import array


def links(skeleton):
    if skeleton.name.startswith("soma"):
        return {n:n for n in skeleton.bone_order_names}
    if skeleton.name == "smplx22":
        table = dict(Hips="pelvis", Spine1="spine1", Spine2="spine2", Chest="spine3", Neck1="neck", Head="head")
        limbs = dict(Shoulder="collar", Arm="shoulder", ForeArm="elbow", Hand="wrist",
                     Leg="hip", Shin="knee", Foot="ankle", ToeBase="foot")
    elif skeleton.name == "g1skel34":
        table = dict(Hips="pelvis_skel", Spine1="waist_yaw_skel", Spine2="waist_roll_skel", Chest="waist_pitch_skel")
        limbs = dict(Arm="shoulder_yaw_skel", ForeArm="elbow_skel", Hand="wrist_yaw_skel",
                     Leg="hip_yaw_skel", Shin="knee_skel", Foot="ankle_roll_skel", ToeBase="toe_base")
    else:
        raise ValueError(f"模型已由 Kimodo 加载；导演台尚缺 {skeleton.name} 的姿势与 FBX 对应关系。")
    for side in ("Left","Right"):
        table.update({side+key:side.lower()+"_"+value for key,value in limbs.items()})
    return table


def alignment(source, target, mapping):
    def axes(skel, names):
        pts = dict(zip(skel.bone_order_names, array(skel.neutral_joints)))
        left = pts[names["LeftLeg"]] - pts[names["RightLeg"]]
        left[1] = 0
        left /= np.linalg.norm(left)
        up = np.array([0.,1.,0.])
        return np.column_stack((left,up,np.cross(left,up)))
    return axes(target,mapping) @ axes(source,{k:k for k in source.bone_order_names}).T


def for_export(motion):
    if motion.skeleton.name.startswith("soma"):
        return motion
    from .nv_runtime.kimodo.skeleton.definitions import SOMASkeleton30
    soma = SOMASkeleton30()
    mapping = links(motion.skeleton)
    align = alignment(soma,motion.skeleton,mapping).T
    src = array(motion.output_dict["global_rot_mats"])
    names = list(soma.bone_order_names)
    parents = soma.joint_parents.tolist()
    neutral = array(soma.neutral_joints)
    shape = (*src.shape[:2],len(names))
    rots = np.empty((*shape,3,3),np.float32)
    positions = np.empty((*shape,3),np.float32)
    root = array(motion.output_dict["posed_joints"])[:,:,motion.joint_names.index(mapping["Hips"])] @ align.T
    for i,(name,p) in enumerate(zip(names,parents)):
        if name in mapping:
            j = motion.joint_names.index(mapping[name])
            rots[:,:,i] = align @ src[:,:,j] @ align.T
        else:
            rots[:,:,i] = rots[:,:,p]
        positions[:,:,i] = root if p<0 else positions[:,:,p]+(rots[:,:,p] @ (neutral[i]-neutral[p]))
    result = copy.copy(motion)
    result.joint_names, result.neutral_joints = names, neutral
    result.output_dict = dict(motion.output_dict, global_rot_mats=rots, posed_joints=positions)
    if "smooth_root_pos" in motion.output_dict:
        result.output_dict["smooth_root_pos"] = array(motion.output_dict["smooth_root_pos"]) @ align.T
    return result
