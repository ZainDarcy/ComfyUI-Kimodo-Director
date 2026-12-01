"""Own the ComfyUI generation inputs and bind local weights to the private NVIDIA runtime."""
from collections import OrderedDict
from dataclasses import dataclass
import json
import os
from pathlib import Path
from threading import RLock

def model_directories():
    import folder_paths
    roots = list(folder_paths.folder_names_and_paths.get("Kimodo", ([],))[0])
    if os.environ.get("CHECKPOINT_DIR"):
        roots.insert(0, os.environ["CHECKPOINT_DIR"])
    roots.append(Path(folder_paths.models_dir) / "Kimodo")
    return roots


def installed_models():
    return {config.parent.name: config.parent for root in reversed(model_directories())
            for config in sorted(Path(root).glob("*/config.yaml"))}


def model_frame_rate(path):
    from omegaconf import OmegaConf
    from omegaconf.errors import OmegaConfBaseException
    from yaml import YAMLError

    try:
        config = OmegaConf.load(path / "config.yaml")
        fps = OmegaConf.select(config, "denoiser.motion_rep.fps")
    except (OSError, UnicodeError, YAMLError, OmegaConfBaseException):
        return None
    return fps if type(fps) in (int, float) and 0 < fps < float("inf") else None


@dataclass(frozen=True)
class EncoderWeights:
    preset: str
    base: Path
    adapter: Path | None


def text_encoder_weights():
    import folder_paths
    roots = [Path(root) for root in folder_paths.get_folder_paths("text_encoders")]
    if os.environ.get("TEXT_ENCODERS_DIR"):
        roots.insert(0, Path(os.environ["TEXT_ENCODERS_DIR"]))
    pretrained = "McGill-NLP/LLM2Vec-Meta-Llama-3-8B-Instruct-mntp"
    presets = {"llm2vec-nf4": ("Aero-Ex/KIMODO-Meta3_llm2vec_NF4", None),
               "llm2vec-fp16": ("Aero-Ex/KIMODO-Meta3_llm2vec_FP16", None),
               "llm2vec": (pretrained, pretrained + "-supervised"),
               "llm2vec-bnb-4bit": (pretrained, pretrained + "-supervised")}
    preferred = os.environ.get("TEXT_ENCODER", "").strip()
    if preferred and preferred not in presets:
        raise ValueError(f"未知的 Kimodo 文本编码器 {preferred}。可用配置为 {', '.join(presets)}。")
    for name in [preferred] if preferred else presets:
        base_name, adapter_name = presets[name]
        base = next((root / base_name for root in roots if (root / base_name / "config.json").is_file()), None)
        adapter = next((root / adapter_name for root in roots if (root / adapter_name / "adapter_config.json").is_file()),
                       None) if adapter_name else None
        if base and (adapter_name is None or adapter):
            return EncoderWeights(name, base, adapter)
    raise FileNotFoundError(f"ComfyUI 的 text_encoders 目录缺少 {preferred or 'Kimodo'} 文本编码器。"
                            "可安装预合并 NF4、FP16，或完整的 LLM2Vec 基座和 supervised 适配器。")


class LocalTextEncoder:
    """Cache small CPU vectors per model. ComfyUI owns device residency of the encoder weights."""

    def __init__(self, device, cache_directory):
        self.device = device
        self.cache_directory = cache_directory
        self.patcher = None
        self.vectors = OrderedDict()
        self.store = None
        self.lock = RLock()

    def _load(self, weights):
        import torch
        import comfy.model_management as mm
        from comfy.model_patcher import ModelPatcher
        from .nv_runtime.kimodo.model.llm2vec.llm2vec import LLM2Vec

        if self.patcher is None:
            weight_size = sum(p.stat().st_size for p in weights.base.glob("*.safetensors"))
            mm.free_memory(weight_size + 512 * 1024**2, self.device)
            options = {}
            # Preserve the established compute precision for non-quantized layers.
            # The prepacked NF4 file carries its own bitsandbytes quantization config.
            dtype = torch.float16 if weights.preset == "llm2vec-fp16" else torch.bfloat16
            if weights.preset == "llm2vec-bnb-4bit":
                from transformers import BitsAndBytesConfig
                options["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=dtype,
                                                                     bnb_4bit_use_double_quant=True,
                                                                     bnb_4bit_quant_type="nf4")
            encoder = LLM2Vec.from_pretrained(
                base_model_name_or_path=str(weights.base),
                peft_model_name_or_path=str(weights.adapter) if weights.adapter else None,
                torch_dtype=dtype, device_map={"": str(self.device)}, local_files_only=True, **options,
            ).eval()
            encoder.requires_grad_(False)
            self.patcher = ModelPatcher(encoder, self.device, mm.text_encoder_offload_device())
        mm.load_models_gpu([self.patcher], force_full_load=True)
        return self.patcher.model

    def prepare(self, texts):
        import torch
        import comfy.model_management as mm
        from .text_vectors import TextVectorStore, encoder_fingerprint

        prepared = {}
        with self.lock, torch.inference_mode():
            encoder = None
            weights = None
            for text in dict.fromkeys(texts):
                mm.throw_exception_if_processing_interrupted()
                if text not in self.vectors:
                    if self.store is None:
                        weights = text_encoder_weights()
                        width = json.loads((weights.base / "config.json").read_text("utf8"))["hidden_size"]
                        self.store = TextVectorStore(self.cache_directory, encoder_fingerprint(weights, self.device), width)
                    cached = self.store.read(text)
                    if cached is None:
                        from .nv_runtime.kimodo.model.llm2vec.llm2vec import batch_to_device

                        if encoder is None:
                            encoder = self._load(weights or text_encoder_weights())
                        sentence = encoder.prepare_for_tokenization(encoder._convert_to_str("", text))
                        batch = batch_to_device(encoder.tokenize([sentence]), self.device)
                        vector = encoder(batch).detach().float().cpu()
                        self.store.write(text, vector.numpy())
                    else:
                        vector = torch.from_numpy(cached)
                    self.vectors[text] = vector
                self.vectors.move_to_end(text)
                prepared[text] = self.vectors[text]
                if len(self.vectors) > 256:
                    self.vectors.popitem(last=False)
        return prepared


class PreparedText:
    """NVIDIA calls this interface once per segment. Candidate batches reuse CPU vectors."""

    def __init__(self, vectors):
        self.vectors = vectors

    def __call__(self, texts):
        import torch
        return torch.stack([self.vectors[text] for text in texts]), [1] * len(texts)


@dataclass
class Conditioning:
    texts: list
    timeline_frames: list
    encoder: PreparedText


class LoadedModel:
    def __init__(self, model, device, text_cache):
        import torch
        import comfy.model_management as mm
        from comfy.model_patcher import ModelPatcher

        self.model = model
        self.fps = model.fps
        self.patcher = ModelPatcher(model, device, mm.unet_offload_device())
        encoder_device = os.environ.get("TEXT_ENCODER_DEVICE", "auto").strip().lower()
        self.encoder = LocalTextEncoder(device if encoder_device in ("", "auto") else torch.device(encoder_device), text_cache)
        self.lock = RLock()
        self.stats_format = None

    def for_sampling(self):
        import torch
        import comfy.model_management as mm
        from .nv_runtime.kimodo.motion_rep.stats import Stats
        mm.load_models_gpu([self.patcher], force_full_load=True)
        # Kimodo caches the normalization divisor at registration. Compute it on
        # the sampling device so a CPU-loaded checkpoint matches native GPU math.
        device = self.patcher.load_device
        dtype = torch.get_default_dtype()  # Kimodo creates its sampling noise with this dtype.
        if self.stats_format != (device, dtype):
            for stats in self.model.modules():
                if isinstance(stats, Stats) and stats.is_loaded():
                    stats.register_from_tensors(stats.mean.to(device, dtype), stats.std.to(device, dtype))
            self.stats_format = (device, dtype)
        return self.model


def local_config_targets(value):
    """Resolve official checkpoint class names inside this node's private Python package."""
    if isinstance(value, dict):
        result = {k: local_config_targets(v) for k, v in value.items()}
        if "_target_" in result:
            target = result["_target_"]
            if not isinstance(target, str) or not target.startswith("kimodo."):
                raise ValueError(f"Kimodo 模型配置包含不支持的类型 {target!r}。")
            result["_target_"] = f"{__package__}.nv_runtime.{target}"
        return result
    if isinstance(value, list):
        return [local_config_targets(v) for v in value]
    return value


def load_model(model, *, text_cache):
    import comfy.model_management as mm
    from omegaconf import OmegaConf
    from .nv_runtime.kimodo.model.common import instantiate_from_dict

    path = installed_models().get(model)
    if path is None:
        raise FileNotFoundError(f"ComfyUI 的 Kimodo 模型目录中找不到 {model} 的 config.yaml。")
    config = OmegaConf.load(path / "config.yaml")
    config.checkpoint_dir = path.as_posix()
    values = OmegaConf.to_container(config, resolve=True)
    values.pop("checkpoint_dir")
    values["text_encoder"] = None
    raw = instantiate_from_dict(local_config_targets(values), {"device": str(mm.unet_offload_device())})
    return LoadedModel(raw.eval(), mm.get_torch_device(), text_cache)


def encode_segments(model, texts, frame_counts):
    from .nv_runtime.kimodo.sanitize import sanitize_texts
    # Kimodo normalizes the lookup key again when it requests prepared vectors.
    # Encode the authored text, including decimals, then index by that public callback's keys.
    keys = sanitize_texts(texts)
    if len(set(zip(keys, texts))) != len(set(keys)):
        raise ValueError("两句提示词在模型内部使用了同一个文本索引，请调整其中一句的措辞。")
    vectors = model.encoder.prepare(texts)
    return Conditioning(texts, frame_counts, PreparedText({key: vectors[text] for key, text in zip(keys, texts)}))
