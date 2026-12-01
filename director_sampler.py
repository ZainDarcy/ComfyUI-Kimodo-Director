"""Generate director candidates with NVIDIA Kimodo and the selected authored controls."""
import copy
import math
from types import SimpleNamespace

import torch

def progress_steps(total, on_progress):
    import comfy.model_management as mm
    from comfy.utils import ProgressBar

    progress = ProgressBar(total)
    last_percent = -1

    def watch(indices):
        nonlocal last_percent
        for index in indices:
            mm.throw_exception_if_processing_interrupted()
            yield index
            progress.update(1)
            percent = progress.current * 100 // total
            if on_progress and percent != last_percent:
                on_progress("sample", progress.current, total)
                last_percent = percent
        mm.throw_exception_if_processing_interrupted()
    return watch


def guidance_weight(value, label):
    if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 10:
        raise ValueError(f"{label}须为 0 到 10 之间的数值。")
    return float(value)


def sampling_options(mode, counts, text_cfg, constraint_cfg, transition_frames):
    """Translate per-clip controls to the active model's public guidance contract."""
    options = {}
    if len(counts) > 1:
        if type(transition_frames) is not int or transition_frames < 1:
            raise ValueError("句间过渡须为至少 1 个模型帧的整数。")
        options["num_transition_frames"] = min(transition_frames, min(counts))

    if mode == "separated":
        options["cfg_weight"] = [guidance_weight(text_cfg, "文本引导强度"),
                                 guidance_weight(constraint_cfg, "空间引导强度")]
    elif mode == "regular":
        options["cfg_weight"] = guidance_weight(text_cfg, "联合引导强度")
    return options


def sample_motion(model, conditioning, seed, num_samples, diffusion_steps,
                  constraints, text_cfg, constraint_cfg, transition_frames, on_progress):
    texts = conditioning.texts
    counts = conditioning.timeline_frames
    multi = len(texts) > 1
    with model.lock, torch.inference_mode():
        raw = model.for_sampling()
        controls, heading = [], None
        if constraints is not None:
            features, heading = constraints.for_model(raw)
            controls.append(features)
        options = sampling_options(raw.denoiser.cfg_type_default, counts,
                                   text_cfg, constraint_cfg, transition_frames)
        request = copy.copy(raw)
        request._modules = raw._modules.copy()
        request.text_encoder = conditioning.encoder
        request.sampling_generator = torch.Generator(device=raw.device).manual_seed(seed)
        output = request(texts if multi else texts[0], counts if multi else counts[0], multi_prompt=multi,
                         num_samples=num_samples, num_denoising_steps=diffusion_steps, constraint_lst=controls,
                         first_heading_angle=heading, **options,
                         post_processing=False, return_numpy=True, progress_bar=progress_steps(diffusion_steps * len(texts), on_progress))
        if output["posed_joints"].shape[:2] != (num_samples, sum(counts)):
            raise RuntimeError("模型返回的候选数或动作帧数与导演台编排不符。")
        rig = raw.output_skeleton
        motion = SimpleNamespace(
            output_dict=output, fps=raw.fps, batch_size=num_samples, joint_names=list(rig.bone_order_names),
            neutral_joints=rig.neutral_joints.detach().cpu().numpy(), skeleton=raw.skeleton,
        )
    return motion
