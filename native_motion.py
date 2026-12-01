"""Store and read the native motion channels for a timeline take."""
import math
from zipfile import ZipFile

import numpy as np

MAX_BYTES = 128 * 1024**2
FIELDS = ("local_rot_mats", "global_rot_mats", "posed_joints", "posed_joints_norootpos",
          "root_positions", "smooth_root_pos", "foot_contacts", "global_root_heading")


def array(value):
    return value.detach().cpu().numpy() if hasattr(value, "detach") else np.asarray(value)


def save_native_take(work, output, index):
    np.savez_compressed(work / "native.npz", **{key: array(output[key][index]) for key in FIELDS if key in output})


def load_motion(path):
    from .nv_runtime.kimodo.skeleton.definitions import SOMASkeleton30, SOMASkeleton77
    from .nv_runtime.kimodo.skeleton.definitions import SMPLXSkeleton22, G1Skeleton34
    skeletons = {22: SMPLXSkeleton22, 30: SOMASkeleton30, 34: G1Skeleton34, 77: SOMASkeleton77}
    with ZipFile(path) as archive:
        entries = archive.infolist()
        if len(entries) > 48 or sum(i.file_size for i in entries) > MAX_BYTES:
            raise ValueError("动作文件超出可读取范围。")
        if len({i.filename for i in entries}) != len(entries):
            raise ValueError("动作文件中有重复的数据。")
        for item in entries:
            if item.filename not in {key + ".npy" for key in FIELDS}:
                continue
            with archive.open(item) as stream:
                version = np.lib.format.read_magic(stream)
                if version not in ((1,0),(2,0)):
                    raise ValueError("动作数组格式无效。")
                header = np.lib.format.read_array_header_1_0 if version == (1,0) else np.lib.format.read_array_header_2_0
                shape, _, dtype = header(stream)
                if dtype.kind not in "bfiu" or len(shape)>5 or math.prod(shape)*dtype.itemsize != item.file_size-stream.tell():
                    raise ValueError("动作数组长度无效。")
    with np.load(path, allow_pickle=False) as source:
        if not {"local_rot_mats", "global_rot_mats", "posed_joints", "root_positions"} <= set(source.files):
            raise ValueError("这条 Kimodo 原片缺少关节位置、旋转或根位置数据。")
        data = {k: source[k] for k in FIELDS if k in source}
    local, roots = data["local_rot_mats"], data["root_positions"]
    if local.ndim != 4 or (local.shape[1] not in skeletons or local.shape[2:] != (3,3)) or len(local)<1 or roots.shape != (len(local),3):
        raise ValueError("动作需要受支持的单个骨架、局部旋转和对应的根位置。")
    n,j = local.shape[:2]
    # SOMA-RP expands the display skeleton to 77 but retains the model's 30-joint
    # root-relative channel and its original heel, toe and foot contact channels.
    shapes = {
        "posed_joints": {(n, j, 3)}, "global_rot_mats": {(n, j, 3, 3)},
        "posed_joints_norootpos": {(n, j, 3), (n, 30, 3)} if j == 77 else {(n, j, 3)},
        "foot_contacts": {(n, 4), (n, 6)}, "smooth_root_pos": {(n, 3)},
        "global_root_heading": {(n, 2)},
    }
    for k,v in data.items():
        if not np.isfinite(v).all() or (k in shapes and v.shape not in shapes[k]):
            raise ValueError("官方动作数据的帧数、骨数或数值无效：" + k)
    return data, skeletons[j]()
