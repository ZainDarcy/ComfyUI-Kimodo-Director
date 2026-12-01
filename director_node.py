"""A blank timeline node. A run belongs to one new workspace and one submitted document."""
import hashlib
import json
import math
import os
import re
import tempfile
from functools import lru_cache
from pathlib import Path

import folder_paths

from .director_runtime import encode_segments, installed_models, load_model
from .director_sampler import sample_motion
from .reference import extract_bind
from .rig_paths import role_file
from .timeline_conditions import TimelineConditions
from .character_export import bake_candidates


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", value):
        raise ValueError("编排或生成记录编号无效。")
    return value


def workspace_root():
    return Path(folder_paths.get_user_directory()) / "Kimodo-Director" / "workspaces"


def run_folder(scope, job):
    return workspace_root() / identifier(scope) / identifier(job)


@lru_cache(maxsize=8)
def read_bind(path, size, modified):
    with tempfile.TemporaryDirectory(prefix="kimodo-bind-") as tmp:
        return extract_bind(Path(tmp), path)


def role_bind(target):
    path = role_file(target)
    stat = path.stat()
    return read_bind(path, stat.st_size, stat.st_mtime_ns)


def integer(value, low, high, label):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"{label}应是 {low} 至 {high} 的整数。")
    return value


def validate(request):
    if not request or not isinstance(request, dict):
        raise ValueError("请先在时间线上写动作描述。")
    identifier(request.get("id"))
    identifier(request.get("workspace"))
    frames = integer(request.get("frames"), 15, 900, "总帧数")
    if request.get("fps") != 30:
        raise ValueError("当前时间线使用 30 帧/秒。")
    texts, lengths = [], []
    start = 1
    for clip in request.get("clips", []):
        if clip.get("from") != start or not isinstance(clip.get("text"), str) or not clip["text"].strip():
            raise ValueError(f"请填写第 {start} 帧开始的动作描述，并让相邻片段连续。")
        last = integer(clip.get("to"), start, frames, "片段末帧")
        texts.append(clip["text"].strip())
        lengths.append(last-start+1)
        start = last+1
    if not texts or start != frames+1:
        raise ValueError("请在时间线上写动作描述，覆盖本次生成的时长。")
    rows = request.get("conditions")
    if not isinstance(rows, list) or len(rows) > frames:
        raise ValueError("关键帧数据无效。")
    previous = 0
    for row in rows:
        previous = integer(row.get("frame"), previous+1, frames, "关键帧")
        if not isinstance(row.get("values"), dict) or not row["values"]:
            raise ValueError("关键帧缺少指定的条件。")
        values = row["values"]
        ground = row.get("pelvisGround")
        if ground is not None:
            if "pose:body" not in values or not isinstance(ground, list) or len(ground) != 2 or not all(
                    type(v) in (float, int) and math.isfinite(v) for v in ground):
                raise ValueError(f"第 {previous} 帧的全身姿势缺少有效的胯部站位。")
        if "route" not in values and "pose:pelvis:p" not in values and ground is None:
            ends = {"hand_l":"左手", "hand_r":"右手", "foot_l":"左脚", "foot_r":"右脚"}
            for bone, label in ends.items():
                if "pose:"+bone+":p" in values:
                    raise ValueError(f"第 {previous} 帧已指定{label}的位置。请在这一帧定角色站位，或画一段经过这帧的连续路线。")
    sampling = request.get("sampling", {})
    integer(sampling.get("seed"), 0, 2**32-1, "种子")
    integer(sampling.get("num_samples"), 1, 16, "候选数量")
    integer(sampling.get("diffusion_steps"), 10, 500, "采样步数")
    for key in ("text_cfg", "constraint_cfg"):
        weight = sampling.get(key, 2)
        if type(weight) not in (int, float) or not math.isfinite(weight) or not 0 <= weight <= 10:
            raise ValueError("引导强度需要在 0 至 10 之间。")
    if len(texts) > 1:
        integer(request.get("transitionFrames"), 1, min(lengths), "片段过渡帧数")
    role_file(request.get("target"))
    if request.get("model") not in installed_models():
        raise ValueError("请在生成设置里选择已安装的 Kimodo 模型。")
    return texts, lengths


class KimodoDirector:
    CATEGORY = "Kimodo"
    FUNCTION = "generate"
    RETURN_TYPES = ()
    OUTPUT_NODE = True

    def __init__(self):
        self.model = self.model_name = None

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"arrangement": ("STRING", {"default": "", "multiline": True})}}

    @classmethod
    def VALIDATE_INPUTS(cls, arrangement):
        try:
            validate(json.loads(arrangement) if arrangement else {})
            return True
        except (ValueError, TypeError, AttributeError, KeyError) as error:
            return str(error)

    def generate(self, arrangement):
        if not arrangement:
            raise ValueError("请先在新导演台的时间线上写动作描述。")
        req = json.loads(arrangement)
        texts, lengths = validate(req)
        root = run_folder(req["workspace"], req["id"])
        digest = hashlib.sha256(json.dumps(req, ensure_ascii=False, allow_nan=False, sort_keys=True).encode()).hexdigest()
        def progress(stage, done=0, total=0):
            from server import PromptServer
            server = PromptServer.instance
            if server.client_id:
                server.send_sync("kimodo.director.progress", dict(workspace=req["workspace"], id=req["id"],
                                 stage=stage, done=done, total=total), server.client_id)

        if not root.is_dir():
            progress("prepare")
            if self.model_name != req["model"]:
                self.model = load_model(req["model"], text_cache=workspace_root() / "缓存")
                self.model_name = req["model"]
            if self.model.fps != req["fps"]:
                raise ValueError("所选模型的帧率与时间线不同。")
            progress("text")
            text = encode_segments(self.model, texts, lengths)
            conditions = TimelineConditions(req["conditions"], role_bind(req["target"])) if req["conditions"] else None
            opts = req["sampling"]
            progress("sample", 0, opts["diffusion_steps"] * len(texts))
            motion = sample_motion(self.model, text, opts["seed"], opts["num_samples"],
                                   opts["diffusion_steps"], conditions, opts.get("text_cfg", 2), opts.get("constraint_cfg", 2),
                                   req.get("transitionFrames", 5), on_progress=progress)
            root.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=root.parent, prefix=".building-") as work:
                ready = Path(work) / "ready"
                ready.mkdir()
                progress("bake", 0, motion.batch_size)
                takes = bake_candidates(ready, motion, req["target"], progress)
                receipt = dict(workspace=req["workspace"], id=req["id"], target=req["target"],
                               digest=digest, sampling=opts, takes=takes)
                (ready/"timeline.json").write_text(json.dumps(receipt), "utf8")
                try:
                    os.rename(ready, root)
                except OSError:
                    if not root.is_dir():
                        raise
        receipt = json.loads((root/"timeline.json").read_text("utf8"))
        if receipt["digest"] != digest:
            raise ValueError("生成时的编排已改变，请重新提交。")
        return {"ui": {"kimodo_director": [receipt]}, "result": ()}
