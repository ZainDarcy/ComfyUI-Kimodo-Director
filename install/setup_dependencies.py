"""Install and verify the director's Windows dependencies in the host ComfyUI."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
from importlib import metadata
from importlib.machinery import PathFinder
from pathlib import Path


INSTALL = Path(__file__).resolve().parent
NODE = INSTALL.parent
MOTION = "nvidia/Kimodo-SOMA-RP-v1"
ENCODER = "Aero-Ex/KIMODO-Meta3_llm2vec_NF4"
MIRROR = "https://hf-mirror.com"
# Also accept the verified Transformers 4.x spelling of these two NF4 configs.
COMPATIBLE = {
    "config.json": "5f2b0e6f39fa871d12bddfee9fdf893095d70c07",
    "tokenizer_config.json": "0ae793bb7687cc80e42c2252f314abb5f7a3a099",
}


def probe_packages():
    # The node also runs Autodesk's bindings in a short-lived worker: fbxsdkpy
    # can crash during interpreter finalization after a successful operation.
    subprocess.run([sys.executable, "-B", "-c",
                    "import os,fbx; m=fbx.FbxManager.Create(); m.Destroy(); os._exit(0)"], check=True)
    script = ("import sys; sys.path.insert(0,sys.argv[1]); "
              "import accelerate,bitsandbytes,einops,hydra,omegaconf; "
              "from scipy.spatial.transform import Rotation; "
              "from nv_runtime.kimodo.model.llm2vec.llm2vec import LLM2Vec; "
              "LLM2Vec._get_model_class('LlamaConfig', enable_bidirectional=True)")
    subprocess.run([sys.executable, "-B", "-c", script, str(NODE)], check=True)


def ensure_packages(check):
    from pip._vendor.packaging.requirements import Requirement

    requirements = NODE / "requirements.txt"
    missing = []
    for line in requirements.read_text("utf-8-sig").splitlines():
        if not line.strip() or line.startswith(("#", "-")):
            continue
        req = Requirement(line)
        try:
            if metadata.version(req.name) in req.specifier:
                continue
        except metadata.PackageNotFoundError:
            pass
        missing.append(req.name)
    if not missing:
        try:
            probe_packages()
            print("Python 依赖已就绪（含 FBX 和文本编码）。")
            return
        except subprocess.CalledProcessError:
            if check:
                raise RuntimeError("Python 依赖加载失败，请双击补全并查看上方报错。")
            print("已安装的 Python 依赖加载失败，正在检查其配套依赖。")
    else:
        print("需安装或调整的 Python 包：" + "、".join(missing))
        if check:
            raise RuntimeError("请双击「一键补全依赖」安装上述依赖。")
    # Keep the host's CUDA wheels when pip resolves transitive dependencies.
    pins = ["torch==" + metadata.version("torch")]
    for name in ("torchvision", "torchaudio"):
        try:
            pins.append(name + "==" + metadata.version(name))
        except metadata.PackageNotFoundError:
            pass
    if "transformers" in missing:
        pins.append("transformers==4.57.1")
    with tempfile.TemporaryDirectory() as tmp:
        constraints = Path(tmp) / "constraints.txt"
        constraints.write_text("\n".join(pins), "utf-8")
        subprocess.run([sys.executable, "-m", "pip", "--disable-pip-version-check",
                        "install", "-c", str(constraints), "-r", str(requirements)], check=True)
    probe_packages()
    print("Python 依赖已就绪（含 FBX 和文本编码）。")


def matches(path, name, spec, repo):
    if not path.is_file():
        return False
    size = path.stat().st_size
    expected = spec["digest"]
    if len(expected) == 64:  # LFS SHA-256
        if size != spec["size"]:
            return False
        digest = hashlib.sha256()
        with path.open("rb") as stream:
            for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b""):
                digest.update(chunk)
        return digest.hexdigest() == expected
    # Git blob id. Windows Git checkouts may have converted text to CRLF.
    if size > spec["size"] * 2 + 100:
        return False
    data = path.read_bytes().replace(b"\r\n", b"\n")
    digest = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
    return digest == expected or (repo == ENCODER and digest == COMPATIBLE.get(name))


def existing_files(roots, models):
    names = {Path(name).name for model in models.values() for name in model["files"]}
    sizes = {spec["size"] for model in models.values() for spec in model["files"].values()}
    result = {}
    visited = set()
    for root in roots:
        for folder, dirs, files in os.walk(root):
            real = Path(folder).resolve()
            if real in visited:
                dirs.clear()
                continue
            visited.add(real)
            dirs[:] = [d for d in dirs if d not in {".git", ".cache", ".locks"}]
            for filename in files:
                if filename not in names and not filename.endswith(".safetensors") and len(filename) not in (40, 64):
                    continue
                path = Path(folder) / filename
                try:
                    size = path.stat().st_size
                except OSError:
                    continue
                if size in sizes or filename in COMPATIBLE or filename in names and size < 65536:
                    result.setdefault(size, []).append(path)
                    result.setdefault(filename, []).append(path)
    return result


def download(url, partial, size):
    if partial.exists() and partial.stat().st_size >= size:
        partial.unlink()
    command = ["curl.exe", "--noproxy", "*", "--proxy", "", "--fail", "--location",
               "--show-error", "--progress-bar", "--retry", "2", "--connect-timeout", "15",
               "--speed-limit", "128", "--speed-time", "90", "--output", str(partial)]
    if partial.exists():
        status = subprocess.run(command + ["--continue-at", "-", url]).returncode
        if status == 0:
            return
        if status != 33:  # the server cannot resume
            raise RuntimeError(f"国内镜像下载中断（curl {status}），重新双击可继续。")
    status = subprocess.run(command + [url]).returncode
    if status:
        raise RuntimeError(f"国内镜像下载失败（curl {status}），重新双击可重试。")


def publish(source, target):
    if target.exists():
        backup = target.with_name(target.name + ".kimodo-backup-" + uuid.uuid4().hex[:8])
        try:
            os.link(target, backup)
        except OSError:
            shutil.copy2(target, backup)
        print("原文件已保留：" + str(backup))
    os.replace(source, target)


def repair(repo, model, directory, index, check):
    from filelock import FileLock

    missing = [(name, spec) for name, spec in model["files"].items()
               if not matches(directory / name, name, spec, repo)]
    print(f"{repo}：{directory}，需补全 {len(missing)} 个文件。")
    if check and missing:
        raise RuntimeError("缺少或校验未通过：" + "、".join(name for name, _ in missing))
    for name, spec in missing:
        target = directory / name
        target.parent.mkdir(parents=True, exist_ok=True)
        cache = directory / ".cache" / "kimodo-director" / Path(name).parent
        cache.mkdir(parents=True, exist_ok=True)
        partial = cache / (target.name + "." + model["revision"][:10] + ".part")
        with FileLock(str(partial) + ".lock", timeout=120):
            if matches(target, name, spec, repo):
                continue
            if not matches(partial, name, spec, repo):
                files = index()
                candidates = dict.fromkeys(files.get(spec["size"], []) + files.get(target.name, []))
                source = next((p for p in candidates if p != target and matches(p, name, spec, repo)), None)
                if source is not None:
                    print(f"复用 {source}")
                    partial.unlink(missing_ok=True)
                    try:
                        os.link(source, partial)
                    except OSError:
                        shutil.copyfile(source, partial)
                else:
                    print(f"从国内镜像下载 {name}（{spec['size']:,} 字节）")
                    download(f"{MIRROR}/{repo}/resolve/{model['revision']}/{name}", partial, spec["size"])
                if not matches(partial, name, spec, repo):
                    partial.unlink(missing_ok=True)
                    raise RuntimeError(f"{name} 内容校验失败。请稍后重新双击。")
            publish(partial, target)


def select_directory(roots, relative, config):
    candidates = [Path(root) / relative for root in roots]
    # Use the same first configured model as the director even if it is incomplete.
    for marker in (config, "model.safetensors"):
        for candidate in candidates:
            if (candidate / marker).is_file():
                return candidate
    return candidates[0]


def prepare_nf4_configs(directory, check):
    if metadata.version("transformers").split(".")[0] != "4":
        return
    for name in COMPATIBLE:
        path = directory / name
        values = json.loads(path.read_bytes())
        if name == "config.json" and "rope_theta" not in values:
            values["rope_theta"] = values["rope_parameters"]["rope_theta"]
        elif name == "tokenizer_config.json" and values.get("tokenizer_class") == "TokenizersBackend":
            values["tokenizer_class"] = "PreTrainedTokenizerFast"
        else:
            continue
        if check:
            raise RuntimeError(f"{name} 需要适配 Transformers 4.x，请双击补全。")
        with tempfile.NamedTemporaryFile(mode="wb", dir=directory, delete=False) as tmp:
            tmp.write((json.dumps(values, indent=2, ensure_ascii=False) + "\n").encode())
        try:
            publish(Path(tmp.name), path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def verify_encoder(weights):
    from safetensors import safe_open
    from transformers import AutoConfig, AutoTokenizer

    AutoConfig.from_pretrained(str(weights.base), local_files_only=True)
    AutoTokenizer.from_pretrained(str(weights.base), local_files_only=True)
    for folder, stem in [(weights.base, "model"), (weights.adapter, "adapter_model")]:
        if folder is None:
            continue
        idx = folder / (stem + ".safetensors.index.json")
        shards = set(json.loads(idx.read_bytes())["weight_map"].values()) if idx.is_file() else {stem + ".safetensors"}
        if not shards:
            raise ValueError(f"权重索引为空：{idx}")
        for shard in shards:
            with safe_open(str(folder / shard), framework="pt", device="cpu") as f:
                if not f.keys():
                    raise ValueError(f"权重文件为空：{folder / shard}")


def run(args):
    core = NODE.parent.parent
    if not (core / "folder_paths.py").is_file() or not (NODE / "__init__.py").is_file():
        raise RuntimeError("请把工具放进 ComfyUI/custom_nodes 下已安装的导演台目录。")
    if PathFinder.find_spec("director_runtime", [str(NODE)]) is None:
        raise RuntimeError("当前 Python 找不到匹配的导演台核心。请确认节点包解压完整，并选用 Windows x64 CPython 3.12 的 ComfyUI 环境。")
    sys.path[:0] = [str(NODE), str(core)]
    print("使用 ComfyUI 的 Python：" + sys.executable)
    os.environ.setdefault("USE_TF", "0")
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("此 Python 的 PyTorch 无法使用 NVIDIA GPU，请检查所选环境和显卡驱动。")
    ensure_packages(args.check)

    import folder_paths
    import director_runtime as runtime
    from utils.extra_config import load_extra_path_config
    if args.models_dir:
        # The standalone checker must use the same default folder paths as the host.
        old = Path(folder_paths.models_dir)
        folder_paths.models_dir = str(args.models_dir.resolve())
        for key, (paths, extensions) in folder_paths.folder_names_and_paths.items():
            folder_paths.folder_names_and_paths[key] = ([
                str(args.models_dir.resolve() / Path(p).relative_to(old)) if Path(p).is_relative_to(old) else p
                for p in paths], extensions)
    config = core / "extra_model_paths.yaml"
    if config.is_file():
        load_extra_path_config(str(config))
    for config in args.extra_model_paths_config:
        load_extra_path_config(str(config))
    models = json.loads((INSTALL / "setup_models.json").read_text("utf-8-sig"))
    motion_roots = runtime.model_directories()
    encoder_roots = list(folder_paths.get_folder_paths("text_encoders"))
    if os.environ.get("TEXT_ENCODERS_DIR"):
        encoder_roots.insert(0, os.environ["TEXT_ENCODERS_DIR"])
    from huggingface_hub.constants import HF_HUB_CACHE
    search_roots = [*args.reuse, folder_paths.models_dir, *motion_roots, *encoder_roots]
    for key in ("diffusion_models", "checkpoints"):
        search_roots.extend(folder_paths.get_folder_paths(key))
    for repo in models:
        search_roots.append(Path(HF_HUB_CACHE) / ("models--" + repo.replace("/", "--")))
    from functools import lru_cache

    @lru_cache(maxsize=1)
    def index():
        print("正在现有模型目录和 Hugging Face 缓存中查找可复用文件……")
        return existing_files(search_roots, models)

    motion_name = MOTION.split("/")[1]
    motion_path = select_directory(motion_roots, motion_name, "config.yaml")
    repair(MOTION, models[MOTION], motion_path, index, args.check)
    try:
        weights = runtime.text_encoder_weights()
    except FileNotFoundError:
        weights = None
    preferred = os.environ.get("TEXT_ENCODER", "").strip()
    if weights is not None and weights.preset != "llm2vec-nf4":
        try:
            verify_encoder(weights)
        except (OSError, ValueError, KeyError, RuntimeError) as error:
            if preferred or args.check:
                raise RuntimeError(f"{weights.preset} 文件不完整：{error}") from error
            print(f"已有 {weights.preset} 文件不完整，将补全默认 NF4 编码器。")
            weights = None
    if weights is None or weights.preset == "llm2vec-nf4":
        if preferred and preferred != "llm2vec-nf4":
            raise RuntimeError(f"当前指定的 {preferred} 编码器缺失。恢复默认 NF4 设置后可自动安装。")
        directory = select_directory(encoder_roots, ENCODER, "config.json")
        repair(ENCODER, models[ENCODER], directory, index, args.check)
        prepare_nf4_configs(directory, args.check)
        weights = runtime.text_encoder_weights()
        verify_encoder(weights)
    print(f"检查文本编码器：{weights.preset}，{weights.base}")
    if runtime.installed_models().get(motion_name) != motion_path or not runtime.model_frame_rate(motion_path):
        raise RuntimeError("导演台未能识别刚检查的动作模型，请检查模型路径配置。")
    print("依赖已就绪。请通过启动器打开或重启 ComfyUI，刷新画布后即可使用。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只检查")
    parser.add_argument("reuse", nargs="*", type=Path, help="额外查找已有文件的目录")
    parser.add_argument("--models-dir", type=Path, help="与 ComfyUI 启动参数一致的模型目录")
    parser.add_argument("--extra-model-paths-config", action="append", default=[], type=Path)
    try:
        run(parser.parse_args())
    except Exception as error:
        print(f"补全未完成：{error}", file=sys.stderr)
        sys.exit(1)
