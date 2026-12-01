"""Measure support-frame motion in centimetres in the travelling character's world."""
import numpy as np


def foot_channels(values):
    flags = np.asarray(values) > .5
    if flags.shape[1] == 6:
        lh, lt, lend, rh, rt, rend = flags.T
        return np.column_stack((lh, lt|lend, rh, rt|rend))
    if flags.shape[1] != 4:
        raise ValueError("支撑检查需要左右各一组脚跟和前脚掌标记。")
    return flags


def inspect_support(marks_cm, heights_cm, flags, up, fps, *, lift_cm=1.0, slide_cm_s=5.0):
    """A speed belongs to the landing end of a step between two supported frames."""
    report = {"lift_limit_cm": lift_cm, "slide_limit_cm_s": slide_cm_s, "sides": {}}
    count = len(flags)
    for side, cols in (("left", slice(0, 2)), ("right", slice(2, 4))):
        contact = flags[:, cols]
        supported = contact.any(axis=1)
        if not supported.any():
            continue
        side_report = {"support_frames": int(supported.sum()), "events": []}
        report["sides"][side] = side_report
        def record(key, values, valid, limit):
            if not valid.any():
                return
            worst = int(np.argmax(np.where(valid, values, -np.inf)))
            side_report[key] = {"frame": worst + 1, "value": round(float(values[worst]), 4)}
            bad = valid & (values > limit)
            boundaries = np.flatnonzero(np.diff(np.r_[False, bad, False]))
            for a, b in boundaries.reshape(-1, 2):
                top = a + int(np.argmax(values[a:b]))
                side_report["events"].append({"kind": key, "first": int(a+1), "last": int(b),
                                              "frame": int(top+1), "value": round(float(values[top]), 4)})
        if marks_cm is not None and count>1:
            delta = np.diff(marks_cm[:, cols], axis=0)
            distance = np.linalg.norm(delta - (delta @ up)[..., None]*up, axis=-1)
            sustained = contact[:-1] & contact[1:]
            speed = np.r_[0., np.where(sustained, distance*fps, 0.).max(axis=1)]
            record("speed_cm_s", speed, np.r_[False, sustained.any(axis=1)], slide_cm_s)
            drift = np.zeros(count)
            for marker in range(2):
                edges = np.flatnonzero(np.diff(np.r_[False, contact[:, marker], False]))
                for first, stop in edges.reshape(-1, 2):
                    d = marks_cm[first:stop, cols][:, marker] - marks_cm[first, cols][marker]
                    span = np.linalg.norm(d - (d @ up)[:, None]*up, axis=1)
                    drift[first:stop] = np.maximum(drift[first:stop], span)
            peak = int(np.argmax(np.where(supported, drift, -np.inf)))
            side_report["drift_cm"] = {"frame": peak+1, "value": round(float(drift[peak]), 4)}
        record("lift_cm", np.maximum(0., heights_cm[:, 0 if side=="left" else 1]), supported, lift_cm)
        side_report["events"].sort(key=lambda item: (item["first"], item["kind"]))
    return report
