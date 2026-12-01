"""Read bind characters and the newly generated records of one timeline node."""
import asyncio
import hashlib
import json
import os
import re
import shutil
from types import SimpleNamespace
import tempfile
from pathlib import Path

import folder_paths
from aiohttp import web

from .director_runtime import installed_models, model_frame_rate
from .rig_paths import installed_roles, role_file
from .director_node import integer, role_bind, run_folder


routes = web.RouteTableDef()


@routes.get("/kimodo-director/config")
async def config(request):
    models = installed_models()
    rates = {name: model_frame_rate(path) for name, path in models.items()}
    return web.json_response({"models": list(models), "roles": installed_roles(), "frameRates": rates})


@routes.get("/kimodo-director/character/{kind:bind|mesh}")
async def character(request):
    try:
        target = request.query.get("target")
        if request.match_info["kind"] == "mesh":
            return web.FileResponse(role_file(target))
        return web.json_response(await asyncio.to_thread(role_bind, target))
    except (ValueError, OSError) as error:
        return web.json_response({"error": str(error)}, status=400)


@routes.post("/kimodo-director/character/pose")
async def transfer_character_pose(request):
    from .timeline_conditions import transfer_pose
    try:
        data = await request.json()
        source, target = await asyncio.gather(*(asyncio.to_thread(role_bind, data[key]) for key in ("source", "target")))
        if not isinstance(data.get("values"), list) or not data["values"] or not isinstance(data.get("lane"), str):
            raise ValueError("请先选择要放置的姿势。")
        values = await asyncio.to_thread(transfer_pose, source, target, data["lane"], data["values"])
        return web.json_response(values)
    except (KeyError, TypeError, ValueError, OSError) as error:
        return web.json_response({"error": str(error)}, status=400)


@routes.post("/kimodo-director/character")
async def import_character(request):
    if not request.query.get("name", "").lower().endswith(".fbx"):
        return web.json_response({"error": "请选择 FBX 角色文件。"}, status=400)
    root = Path(folder_paths.get_input_directory())/"kimodo-director"/"characters"
    root.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(dir=root, prefix=".upload-") as work:
            path = Path(work)/"character.fbx"
            digest = hashlib.sha256()
            with path.open("wb") as file:
                async for chunk in request.content.iter_chunked(1024*1024):
                    if file.tell()+len(chunk) > 128*1024**2:
                        raise ValueError("角色文件超过 128 MB。")
                    digest.update(chunk)
                    file.write(chunk)
            name = digest.hexdigest()
            from .director_node import read_bind
            await asyncio.to_thread(read_bind, path, path.stat().st_size, path.stat().st_mtime_ns)
            target = root/name/"character.fbx"
            target.parent.mkdir(exist_ok=True)
            if not target.exists():
                os.replace(path, target)
        return web.json_response({"name": Path(request.query["name"]).stem, "value": "input/kimodo-director/characters/"+name+"/character.fbx"})
    except (OSError, ValueError) as error:
        return web.json_response({"error": str(error)}, status=400)


def stored_run(request):
    root = run_folder(request.match_info["scope"], request.match_info["job"])
    if not (root/"timeline.json").is_file():
        raise web.HTTPNotFound(text="找不到这次生成记录。")
    return root, json.loads((root/"timeline.json").read_text("utf8"))


@routes.get("/kimodo-director/run/{scope}/{job}")
async def receipt(request):
    try:
        return web.json_response(stored_run(request)[1])
    except ValueError as error:
        return web.json_response({"error": str(error)}, status=400)


def character_take(root, info, number, target):
    from .native_motion import load_motion
    from .skeleton_adapter import for_export
    from .character_export import bake_character

    take = next((row for row in info["takes"] if row["number"] == number), None)
    if take is None:
        raise ValueError("找不到这条动作。")
    source = root / str(number)
    if target == info["target"]:
        return source, take["clips"]
    role_file(target)
    key = hashlib.sha256(target.encode()).hexdigest()[:24]
    parent = root / "角色预览" / key
    destination = parent / str(number)
    if not destination.is_dir():
        data, skeleton = load_motion(source / "native.npz")
        fps = 30  # The timeline's model timebase.
        motion = SimpleNamespace(output_dict={k:v[None] for k,v in data.items()},
                                 joint_names=list(skeleton.bone_order_names), skeleton=skeleton,
                                 neutral_joints=skeleton.neutral_joints.cpu().numpy(), fps=fps)
        parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=parent) as temp:
            ready = Path(temp) / "ready"
            # The Windows FBX SDK opens relative output names in its working directory.
            with tempfile.TemporaryDirectory(prefix="kimodo-rig-") as scratch:
                clips = bake_character(Path(scratch), for_export(motion), 0, target)
                shutil.copytree(scratch, ready)
            (ready / "clips.json").write_text(json.dumps(clips), "utf8")
            try:
                os.rename(ready, destination)
            except OSError:
                if not destination.is_dir():
                    raise
    return destination, json.loads((destination / "clips.json").read_text("utf8"))


@routes.get("/kimodo-director/run/{scope}/{job}/{number:\\d+}/poses")
async def poses(request):
    try:
        root, info = stored_run(request)
        number = int(request.match_info["number"])
        directory, clips = await asyncio.to_thread(character_take, root, info, number, request.query.get("target"))
        origin = await asyncio.to_thread(native_preview, root / str(number), info["target"], origin_only=True)
        return web.FileResponse(directory / "poses.bin", headers={
            "X-Kimodo-Clips": json.dumps(clips),
            "X-Kimodo-Origin": json.dumps(origin),
        })
    except (ValueError, OSError, RuntimeError) as error:
        return web.json_response({"error": str(error)}, status=400)


def native_preview(directory, target, *, origin_only=False):
    from .native_motion import load_motion
    from .timeline_conditions import model_space

    data, skeleton = load_motion(directory / "native.npz")
    rig = role_bind(target)
    _, to_plan, mapping = model_space(rig, skeleton)
    names = list(skeleton.bone_order_names)
    roles = {role: names.index(native) for role, bone in rig["soma_map"].items()
             if (native := mapping.get(bone)) in names}
    if origin_only:
        start = (data["smooth_root_pos"][0] if "smooth_root_pos" in data else
                 data["posed_joints"][0, roles.get("pelvis", skeleton.joint_parents.tolist().index(-1))])
        x, y, _ = to_plan @ start
        return [float(x), float(y), 0]
    result = dict(names=names, parents=skeleton.joint_parents.tolist(), roles=roles,
                  joints=(data["posed_joints"] @ to_plan.T).round(6).tolist())
    if "smooth_root_pos" in data:
        result["route"] = (data["smooth_root_pos"] @ to_plan.T).round(6).tolist()
    return result


@routes.get("/kimodo-director/run/{scope}/{job}/{number:\\d+}/native")
async def native(request):
    root, info = stored_run(request)
    number = int(request.match_info["number"])
    directory = root / str(number)
    if not any(s["number"] == number for s in info["takes"]) or not (directory / "native.npz").is_file():
        raise web.HTTPNotFound(text="这条动作没有保存 Kimodo 原片。")
    return web.json_response(await asyncio.to_thread(native_preview, directory, info["target"]))


def export_take(root, info, number, mode, changes, character, character_name):
    take = next((s for s in info["takes"] if s["number"] == number), None)
    if not take or mode not in ("RM", "IP") or mode not in take["clips"]:
        raise ValueError("请选择要导出的动作和播放版本。")
    directory, clips = character_take(root, info, number, character)
    source = directory / "fbx" / ("motion_"+mode+".fbx")
    parent = Path(folder_paths.get_output_directory())/"Kimodo 导演台"/info["id"]
    role_name = next((role["name"] for role in installed_roles() if role["value"]==character), None)
    if role_name is None:
        label = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(character_name or "导入角色")[:48]).strip(" .")
        role_name = f"{label or '导入角色'} ({role_file(character).parent.name[:10]})"
    parent = parent / role_name
    filename = f"动作{number:02d}_{mode}"
    if changes:
        if not isinstance(changes, list) or len(changes)>2000:
            raise ValueError("局部修改数据无效。")
        suffix = hashlib.sha256(json.dumps(changes, allow_nan=False, sort_keys=True).encode()).hexdigest()[:12]
        filename += "_修改_"+suffix
    target = parent/(filename+".fbx")
    parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        with tempfile.TemporaryDirectory(dir=parent, prefix=".export-") as temp:
            ready = Path(temp)/target.name
            if changes:
                from .timeline_edits import bake
                bake(source, ready, role_bind(character), clips[mode]["frames"], changes)
            else:
                shutil.copyfile(source, ready)
            os.replace(ready, target)
    return {"filename": target.name, "subfolder": parent.relative_to(folder_paths.get_output_directory()).as_posix()}


@routes.post("/kimodo-director/run/{scope}/{job}/export")
async def export(request):
    try:
        root, info = stored_run(request)
        body = await request.json()
        number = integer(body.get("number"), 1, 16, "候选编号")
        result = await asyncio.to_thread(export_take, root, info, number, body.get("mode"), body.get("changes", []), body.get("target"), body.get("characterName"))
        return web.json_response(result)
    except (ValueError, OSError) as error:
        return web.json_response({"error": str(error)}, status=400)
