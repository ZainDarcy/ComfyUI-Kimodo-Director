/* 纯前端编排。场景用米，XYZ 分别为前、右、上，帧从 1 开始。 */
window.KimodoPlan = (() => {
  const fps = 30;
  const id = () => window.kimodoDirectorId();
  const copy = (value) => structuredClone(value);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
  const mix = (a, b, t) => a + (b - a) * t;
  const parts = {
    body: "全身",
    pelvis: "胯",
    spine_05: "胸",
    head: "头",
    upperarm_l: "左上臂",
    lowerarm_l: "左小臂",
    hand_l: "左手",
    upperarm_r: "右上臂",
    lowerarm_r: "右小臂",
    hand_r: "右手",
    thigh_l: "左大腿",
    calf_l: "左小腿",
    foot_l: "左脚",
    thigh_r: "右大腿",
    calf_r: "右小腿",
    foot_r: "右脚",
  };
  const ends = ["hand_l", "hand_r", "foot_l", "foot_r"];
  const curves = { free: "由模型决定", hold: "保持", linear: "匀速", ease: "缓入缓出" };
  function randomSeed(previous) {
    const value = new Uint32Array(1);
    do {
      crypto.getRandomValues(value);
    } while (value[0] === previous);
    return value[0];
  }
  const blank = () => ({
    name: "未命名编排",
    frames: 60,
    text: [{ id: id(), f: 1, text: "" }],
    tracks: {},
    objects: [],
    settings: {
      count: 1,
      fixed: false,
      seed: randomSeed(),
      steps: 100,
      guidance: 2,
      constraintGuidance: 2,
      transition: 5,
    },
  });
  function keys(plan, lane) {
    return plan.tracks[lane]?.keys || [];
  }
  function keyAt(plan, lane, f) {
    return keys(plan, lane).find((k) => k.f === f);
  }
  // 总轨是各姿势轨的索引。这里持有原键的引用，不再保存一套帧号或姿势。
  function poseFrames(plan) {
    const frames = new Map();
    for (const [lane, track] of Object.entries(plan.tracks)) {
      if (!lane.startsWith("pose:")) continue;
      for (const key of track.keys) {
        if (!frames.has(key.f)) frames.set(key.f, []);
        frames.get(key.f).push({ lane, key });
      }
    }
    return frames;
  }
  function ensure(plan, lane) {
    return (plan.tracks[lane] ||= { keys: [], links: [] });
  }
  function prune(track) {
    track.keys.sort((a, b) => a.f - b.f);
    track.links = track.links.filter((link) => {
      const i = track.keys.findIndex((k) => k.id === link.from);
      return i >= 0 && track.keys[i + 1]?.id === link.to;
    });
  }
  function put(plan, lane, frame, value, source, newId, pelvisGround = null) {
    const f = clamp(Math.round(frame), 1, plan.frames);
    if (lane === "heading" && value.basis === "route" && routeAngle(plan,f) === null)
      throw Error("第 " + f + " 帧没有连续路线，请先连接路点或选择相对世界。");
    const track = ensure(plan, lane);
    const held = track.keys.find((k) => k.f < f && k.end >= f);
    if (held) throw Error("第 " + f + " 帧已在保持区间内。先在时间线上缩短这段保持。");
    let key = keyAt(plan, lane, f);
    const left = track.keys.findLast((k) => k.f < f),
      right = track.keys.find((k) => k.f > f);
    const before = track.links.find((l) => l.from === left?.id && l.to === (key || right)?.id);
    const after = track.links.find((l) => l.from === key?.id && l.to === right?.id);
    const following = key ? after : before;
    if (
      (before && before.mode !== "hold" && !continuous(left, { value }, lane)) ||
      (following && following.mode !== "hold" && !continuous({ value }, right, lane))
    )
      throw Error("这段过渡使用了另一种参照。请先在两帧之间选「由模型决定」，再更换目标。");
    if (!key) {
      key = { id: newId || id(), f };
      track.keys.push(key);
      if (before) {
        const first = { ...before, to: key.id },
          second = { ...before, from: key.id };
        const start = left.end || left.f,
          t = (f - start) / (right.f - start),
          phase = progress(before, t);
        if (before.mode === "ease" || before.mode === "custom") {
          first.mode = second.mode = "custom";
          first.knots = trimTiming(before, 0, t);
          second.knots = trimTiming(before, t, 1);
        }
        if (lane === "route" && before.shape === "arc") {
          const a = left.value,
            b = right.value,
            c = arcControl(a, b, before),
            u = arcParameter(a, b, before, phase),
            mid = arcPoint(a, b, before, u);
          first.bend = a.map((v, i) => mix(v, c[i], u) - (v + mid[i]) / 2);
          second.bend = b.map((v, i) => mix(c[i], v, u) - (v + mid[i]) / 2);
        }
        if (lane === "heading" && before.laps) {
          const travel = Math.abs(
            yawDelta(left.value.angle, right.value.angle, before.turn, before.laps),
          );
          first.laps = Math.floor((travel * phase) / 360);
          second.laps = Math.floor((travel * (1 - phase)) / 360);
        }
        track.links.push(first, second);
      }
    }
    const same = key.source && !source && JSON.stringify(key.value) === JSON.stringify(value);
    key.value = copy(value);
    if (lane === "pose:body") {
      if (pelvisGround) key.pelvisGround = [...pelvisGround];
      else delete key.pelvisGround;
    }
    if (source) key.source = copy(source);
    else if (!same) delete key.source;
    prune(track);
    return key;
  }
  function putRoute(plan, frame, value, draw, newId) {
    const f = clamp(Math.round(frame), 1, plan.frames);
    const existing = keyAt(plan, "route", f);
    if (!draw && !existing && frameValue(plan, "route", f) !== null)
      throw Error("第 " + f + " 帧已经在路线内。可用「画路线」插入路点；要单设到达点，请先断开或缩短原路段。");
    const key = put(plan, "route", f, value, null, newId);
    if (existing || !draw) return key;
    const track = plan.tracks.route, i = track.keys.indexOf(key);
    for (const [left, right] of [[track.keys[i - 1], key], [key, track.keys[i + 1]]]) {
      if (!left || !right) continue;
      if (!track.links.some(l => l.from === left.id && l.to === right.id))
        curve(plan, "route", left, right, "linear");
    }
    return key;
  }
  function curveKnots(link) {
    if (link.mode === "custom") return link.knots;
    const slope = link.mode === "ease" ? 0 : 1;
    return [{x:0,y:0,slope}, {x:1,y:1,slope}];
  }
  function progress(link, t) {
    if (link.mode === "ease") return t * t * (3 - 2 * t);
    if (link.mode !== "custom") return t;
    const knots = link.knots;
    const i = knots.findIndex(k => k.x >= t);
    if (i <= 0) return i === 0 ? knots[0].y : knots.at(-1).y;
    const a = knots[i - 1], b = knots[i], width = b.x - a.x;
    const u = (t - a.x) / width, v = 1 - u;
    return clamp(v*v*(1+2*u)*a.y + u*u*(3-2*u)*b.y +
      width*u*v*(v*a.slope-u*b.slope), 0, 1);
  }
  // Keep the authored timing on each side when a new spatial key divides a curve.
  function trimTiming(link, start, end) {
    const knots = curveKnots(link), y0 = progress(link, start), y1 = progress(link, end);
    const span = end - start, travel = y1 - y0;
    if (Math.abs(travel) < 1e-9) return curveKnots({mode:"linear"});
    function boundary(x) {
      const found = knots.find(k => k.x === x);
      if (found) return found;
      const h = Math.min(.00001, x, 1-x);
      return {x, y:progress(link,x), slope:(progress(link,x+h)-progress(link,x-h))/(2*h)};
    }
    return [boundary(start), ...knots.filter(k => k.x > start && k.x < end), boundary(end)]
      .map(k => ({x:(k.x-start)/span, y:(k.y-y0)/travel, slope:k.slope*span/travel}));
  }
  function remove(plan, lane, keyId) {
    const track = plan.tracks[lane];
    if (!track) return;
    const i = track.keys.findIndex((k) => k.id === keyId);
    if (i < 0) return;
    const left = track.keys[i - 1], right = track.keys[i + 1];
    if (left && right) {
      const incoming = track.links.find(l => l.from === left.id && l.to === keyId);
      const outgoing = track.links.find(l => l.from === keyId && l.to === right.id);
      if (incoming && outgoing) {
        if (incoming.mode !== "hold" && !continuous(left, right, lane))
          throw Error("前后关键帧使用了不同参照。请先将一侧过渡设为「由模型决定」，再删除此帧。");
        track.links.push({ ...incoming, to: right.id });
      }
    }
    track.keys.splice(i, 1);
    prune(track);
    if (!track.keys.length) delete plan.tracks[lane];
  }
  function bounds(plan, lane, key) {
    const list = keys(plan, lane),
      i = list.indexOf(key),
      prev = list[i - 1];
    return [prev ? (prev.end || prev.f) + 1 : 1, (list[i + 1]?.f || plan.frames + 1) - 1];
  }
  function retime(plan, lane, key, f) {
    const [lo, hi] = bounds(plan, lane, key),
      span = (key.end || key.f) - key.f;
    key.f = clamp(Math.round(f), lo, hi - span);
    if (span) key.end = key.f + span;
  }
  function hold(plan, lane, key, f) {
    const end = clamp(Math.round(f), key.f, bounds(plan, lane, key)[1]);
    if (end > key.f) key.end = end;
    else delete key.end;
  }
  function curve(plan, lane, a, b, mode, turn = "short", laps = 0) {
    const track = plan.tracks[lane],
      i = track?.keys.indexOf(a);
    if (i == null || i < 0 || track.keys[i + 1] !== b) return;
    const previous = track.links.find((l) => l.from === a.id && l.to === b.id);
    track.links = track.links.filter((l) => l.from !== a.id);
    if (mode !== "free") track.links.push({ ...previous, from: a.id, to: b.id, mode, turn, laps });
  }
  function yawDelta(from, to, turn, laps = 0) {
    const pos = (((to - from) % 360) + 360) % 360;
    if (turn === "right") return pos + 360 * laps;
    if (turn === "left") return (pos ? pos - 360 : 0) - 360 * laps;
    return pos > 180 ? pos - 360 : pos;
  }
  function blendQuat(a, b, t) {
    let dot = a.reduce((n, v, i) => n + v * b[i], 0);
    const sign = dot < 0 ? -1 : 1;
    dot = Math.min(1, Math.abs(dot));
    const angle = Math.acos(dot),
      sin = Math.sin(angle);
    const x = sin < 1e-5 ? 1 - t : Math.sin((1 - t) * angle) / sin;
    const y = sin < 1e-5 ? t : Math.sin(t * angle) / sin;
    const out = a.map((v, i) => x * v + y * b[i] * sign),
      norm = Math.hypot(...out);
    return out.map((v) => v / norm);
  }
  function arcControl(a, b, link) {
    const offset = link.bend || [(a[1] - b[1]) * 0.25, (b[0] - a[0]) * 0.25, 0];
    return a.map((v, i) => (v + b[i]) / 2 + offset[i]);
  }
  function arcPoint(a, b, link, u) {
    const c = arcControl(a, b, link);
    return a.map((n, i) => (1 - u) * (1 - u) * n + 2 * (1 - u) * u * c[i] + u * u * b[i]);
  }
  // 按弧长行进，让“匀速”在弯路上也保持相同的米/秒。
  function arcParameter(a, b, link, t) {
    const lengths = [0];
    let prev = a;
    for (let j = 1; j <= 32; j++) {
      const p = arcPoint(a, b, link, j / 32);
      lengths.push(lengths[j - 1] + Math.hypot(...p.map((n, i) => n - prev[i])));
      prev = p;
    }
    const s = t * lengths[32],
      i = Math.max(
        1,
        lengths.findIndex((n) => n >= s),
      );
    return (i - 1 + (s - lengths[i - 1]) / Math.max(1e-12, lengths[i] - lengths[i - 1])) / 32;
  }
  function blend(lane, a, b, t, link) {
    if (lane === "route" && link.shape === "arc")
      return arcPoint(a, b, link, arcParameter(a, b, link, t));
    if (lane === "heading")
      return { ...a, angle: a.angle + yawDelta(a.angle, b.angle, link.turn, link.laps) * t };
    if (lane.endsWith(":r")) return blendQuat(a, b, t);
    if (lane === "pose:body")
      return a.map((v, i) => [
        ...v.slice(0, 3).map((x, j) => mix(x, b[i][j], t)),
        ...blendQuat(v.slice(3), b[i].slice(3), t),
      ]);
    return a.map((v, i) => mix(v, b[i], t));
  }
  function frameSpan(plan, lane, f) {
    const track = plan.tracks[lane];
    if (!track) return null;
    const i = track.keys.findLastIndex((k) => k.f <= f);
    if (i < 0) return null;
    const a = track.keys[i],
      b = track.keys[i + 1],
      end = a.end || a.f;
    if (f <= end) return {a};
    const link = b && track.links.find((l) => l.from === a.id && l.to === b.id);
    if (!link) return null;
    if (link.mode === "hold") return {a};
    return {a, b, link, t:(f - end) / (b.f - end)};
  }
  function frameValue(plan, lane, f) {
    const span = frameSpan(plan, lane, f);
    if (!span) return null;
    const {a, b, link, t} = span;
    return b ? blend(lane, a.value, b.value, progress(link, t), link) : a.value;
  }
  function pelvisGroundAt(plan, f) {
    const span = frameSpan(plan, "pose:body", f);
    if (!span?.a.pelvisGround) return null;
    if (!span.b) return span.a.pelvisGround;
    if (!span.b.pelvisGround) return null;
    const t = progress(span.link, span.t);
    return span.a.pelvisGround.map((v, i) => mix(v, span.b.pelvisGround[i], t));
  }
  function routeGuide(plan, f) {
    const authored = frameValue(plan, "route", f);
    if (authored) return authored;
    const pelvis = frameValue(plan, "pose:pelvis:p", f) || pelvisGroundAt(plan, f);
    return pelvis ? [pelvis[0], pelvis[1], 0] : [0, 0, 0];
  }
  function routeAngle(plan, f) {
    const list = keys(plan, "route");
    // At a shared waypoint prefer the outgoing tangent, then the incoming one.
    for (let i = list.length - 2; i >= 0; i--) {
      const a = list[i], b = list[i + 1], start = a.end || a.f;
      if (f < start || f > b.f) continue;
      const link = plan.tracks.route.links.find(l => l.from === a.id && l.to === b.id);
      if (!link || link.mode === "hold") continue;
      let dx = b.value[0] - a.value[0], dy = b.value[1] - a.value[1];
      if (link.shape === "arc") {
        const c = arcControl(a.value, b.value, link);
        const u = arcParameter(a.value, b.value, link, progress(link, (f-start)/(b.f-start)));
        const x = mix(c[0]-a.value[0], b.value[0]-c[0], u);
        const y = mix(c[1]-a.value[1], b.value[1]-c[1], u);
        if (Math.hypot(x,y) > 1e-9) { dx = x; dy = y; }
      }
      if (Math.hypot(dx,dy) > 1e-9) return Math.atan2(dy,dx) * 180 / Math.PI;
    }
    return null;
  }
  function yaw(plan, f, v = frameValue(plan, "heading", f)) {
    if (!v) return null;
    if (v.basis !== "route") return v.angle;
    const tangent = routeAngle(plan, f);
    return tangent === null ? null : tangent + v.angle;
  }
  function objectAt(plan, obj, f) {
    return {
      p: frameValue(plan, "object:" + obj.id + ":p", f) || obj.p,
      r: frameValue(plan, "object:" + obj.id + ":r", f) || obj.r,
    };
  }
  function rotate(v, q) {
    const [x, y, z] = v,
      [a, b, c, w] = q,
      tx = 2 * (b * z - c * y),
      ty = 2 * (c * x - a * z),
      tz = 2 * (a * y - b * x);
    return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
  }
  function quatMul(a, b) {
    const [x, y, z, w] = a,
      [i, j, k, l] = b;
    return [
      w * i + x * l + y * k - z * j,
      w * j - x * k + y * l + z * i,
      w * k + x * j - y * i + z * l,
      w * l - x * i - y * j - z * k,
    ];
  }
  const invQuat = (q) => [-q[0], -q[1], -q[2], q[3]];
  function handle(plan, obj, side, f) {
    const grip = obj.grips?.find((g) => g.id === side);
    if (!grip) return null;
    const transform = objectAt(plan, obj, f),
      v = rotate(grip.offset, transform.r);
    return transform.p.map((n, i) => n + v[i]);
  }
  function resolved(plan, lane, f, value = frameValue(plan, lane, f)) {
    if (!value?.object) return value;
    const obj = plan.objects.find((o) => o.id === value.object);
    if (!obj) return null;
    if (lane.endsWith(":r")) return quatMul(objectAt(plan, obj, f).r, value.offset);
    return handle(plan, obj, value.side, f);
  }
  function continuous(a, b, lane) {
    return !(
      a.value?.object ||
      b.value?.object ||
      (lane === "heading" && a.value.basis !== b.value.basis)
    );
  }
  function textAt(plan, f) {
    return plan.text.findLast((k) => k.f <= f);
  }
  function textRange(plan, i) {
    return {from:plan.text[i].f, to:(plan.text[i+1]?.f ?? plan.frames+1)-1};
  }
  function maxTransition(plan) {
    return Math.min(45, ...plan.text.map((cue, i) => textRange(plan,i).to - cue.f + 1));
  }
  function evaluate(plan, f) {
    const values = {}, issues = [];
    for (const lane of Object.keys(plan.tracks)) {
      if (lane.startsWith("object:")) continue;
      const authored = frameValue(plan,lane,f);
      if (authored === null) continue;
      const value = lane === "heading" ? yaw(plan, f, authored) : resolved(plan, lane, f, authored);
      if (value !== null) values[lane] = value;
      else issues.push({lane, message: "第 " + f + " 帧" + (lane === "heading"
        ? "的朝向需要连续路线。请连接路点或改用相对世界。"
        : "引用的握点不存在，请重新选择目标。")});
    }
    return {values, issues};
  }
  const inputs = (plan, f) => evaluate(plan, f).values;
  return {
    fps,
    id,
    copy,
    clamp,
    parts,
    ends,
    curves: { ...curves, custom: "自定义曲线" },
    curveKnots,
    progress,
    putRoute,
    randomSeed,
    blank,
    keys,
    keyAt,
    poseFrames,
    put,
    remove,
    bounds,
    retime,
    hold,
    curve,
    arcPoint,
    arcControl,
    frameValue,
    pelvisGroundAt,
    routeGuide,
    routeAngle,
    yaw,
    objectAt,
    rotate,
    quatMul,
    invQuat,
    handle,
    resolved,
    continuous,
    textAt,
    textRange,
    maxTransition,
    evaluate,
    inputs,
  };
})();
