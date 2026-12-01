window.startKimodoDirector = async function (deps, pack) {
  "use strict";
  const P = window.KimodoPlan,
    Records = window.KimodoRecords,
    $ = (id) => document.getElementById(id);
  const compactView = matchMedia("(max-width:520px)");
  compactView.addEventListener("change",()=>render());
  const glyphs = {
    pencil: "M4 16 15 5l4 4L8 20l-5 1z M13 7l4 4",
    curve: "M3 17c8 0 6-11 17-11 M3 14v5h4 M16 3h5v5",
    back: "M20 12H4m6-6-6 6 6 6",
    layers: "M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4",
    film: "M3 5h18v14H3z M7 5v14 M17 5v14 M3 9h4m-4 6h4m10-6h4m-4 6h4",
    sliders: "M3 6h7m5 0h6M3 12h12m4 0h2M3 18h3m5 0h10 M10 4v4m5 2v4m-9 2v4",
    spark: "M12 3l2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6z",
    cursor: "M5 3l13 9-6 1-3 6z",
    route: "M4 17c4-10 10 1 16-12 M3 18h3v3H3z M18 3h3v3h-3z",
    heading: "M5 19l6-15 8 15-8-4z",
    rig: "M10 4a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M12 7v7m-7-5 7 2 7-2m-7 5-4 7m4-7 4 7",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
    frame: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
    search: "M14 14l6 6 M4 9a5 5 0 1 0 10 0A5 5 0 1 0 4 9",
    zoom: "M15 15l6 6 M3 10a7 7 0 1 0 14 0A7 7 0 1 0 3 10 M7 10h6",
    library: "M3 4h5v16H3z M10 4h4v16h-4z M15 6l4-1 3 14-4 1z",
    file: "M5 3h10l4 4v14H5z M14 3v5h5 M9 14h6m-3-3v6",
    bookmark: "M6 3h12v18l-6-4-6 4z",
    sequence: "M3 5h18v4H3z M3 12h12v3H3z M6 18h13",
    prev: "M6 5v14m12-14-9 7 9 7z",
    next: "M18 5v14M6 5l9 7-9 7z",
    play: "M7 4l13 8-13 8z",
    pause: "M7 5h3v14H7z M14 5h3v14h-3z",
    undo: "M9 4L3 10l6 6m-6-6h11a6 6 0 0 1 0 12",
    redo: "M15 4l6 6-6 6m6-6H10a6 6 0 0 0 0 12",
    target: "M2 12h5m10 0h5M12 2v5m0 10v5M6 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
    plus: "M12 5v14M5 12h14",
    trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
    key: "M12 3l9 9-9 9-9-9z",
    magnet: "M5 4v9a7 7 0 0 0 14 0V4h-4v9a3 3 0 0 1-6 0V4z M5 8h4m6 0h4",
    move: "M12 2v20M2 12h20M9 5l3-3 3 3 M9 19l3 3 3-3 M5 9l-3 3 3 3m14-6 3 3-3 3",
    rotate: "M20 11a8 8 0 1 1-3-6m0-3v5h5",
  };
  const characterName = pack.rig.displayName;
  const ns = "http://www.w3.org/2000/svg";
  function icon(name) {
    const svg = document.createElementNS(ns, "svg"),
      path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "icon");
    path.setAttribute("d", glyphs[name]);
    svg.append(path);
    return svg;
  }
  document.querySelectorAll("[data-icon]").forEach((e) => e.replaceWith(icon(e.dataset.icon)));
  function node(tag, cls, txt) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (txt != null) el.textContent = txt;
    return el;
  }
  function button(txt, fn, opts = {}) {
    const b = node("button", opts.cls, txt);
    b.type = "button";
    if (opts.icon) b.prepend(icon(opts.icon));
    if (opts.title) {
      b.title = opts.title;
      b.setAttribute("aria-label", opts.title);
    }
    if (opts.pressed != null) b.setAttribute("aria-pressed", opts.pressed);
    b.onclick = fn;
    return b;
  }
  function select(label, items, value, onchange) {
    const el = node("select");
    el.setAttribute("aria-label", label);
    el.title = label;
    for (const [val, txt] of items) el.add(new Option(txt, val));
    el.value = value;
    el.onchange = () => onchange(el.value);
    return el;
  }
  function num(label, v, min, max, fn) {
    const n = node("input");
    n.type = "number";
    n.value = v;
    n.min = min;
    n.max = max;
    n.step = 1;
    n.setAttribute("aria-label", label);
    n.title = label;
    n.onchange = () => {
      if (n.value !== "" && n.checkValidity()) fn(n.valueAsNumber);
      else n.value = v;
    };
    return n;
  }
  function labeled(txt, el) {
    const l = node("label", "", txt);
    l.append(el);
    return l;
  }
  const sep = () => node("span", "groupSep");
  const destination = node("label", "saveDestination");
  const projectName = node("span");
  const projectSelect = node("select");
  projectSelect.setAttribute("aria-label", "编排和新动作的归档项目");
  destination.append(icon("library"), projectName, projectSelect);
  $("store").after(destination);
  const units = ["X 前", "Y 右", "Z 上"],
    worldAxes = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  const defaultStore = () => ({
    plan: P.blank(),
    records: [],
    jobs: [],
    guides: { grid: true, origin: false, body: false, root: false, path: true, skin: "mesh" },
  });
  const db = { ...defaultStore(), ...deps.workflow.read() };
  let opening = 0;
  let plan = db.plan,
    preview = null,
    scene = null,
    raf = 0,
    playing = false,
    frameDraft = false;
  let mode = deps.workflow.libraryOpen ? "take" : "plan",
    planFrame = P.clamp(deps.workflow.authorFrame || 1,1,plan.frames),
    takeFrame = 1,
    take = null,
    takePeers = [],
    variant = "RM",
    overlay = null,
    tool = "select",
    part = "hand_r",
    object = null;
  let transform = "move",
    coordinate = "world",
    numbersMode = "delta",
    axis = 0,
    routeDraw = true,
    headingBasis = "world",
    sceneKey = false,
    activeGrip = null,
    pickingGrip = false;
  const scopes = ["body", "pelvis", "hand_l", "hand_r", "foot_l", "foot_r"];
  let joint = "pelvis",
    poseExpanded = false;
  let validateInputs = false;
  let selection = null,
    between = null,
    editingText = null, cueInput = null,
    autoOpenResult = null,
    takeRange = null,
    captureLane = "pose:hand_r:p",
    captureAt = 1;
  let pendingPose = null,
    shelfOpen = !matchMedia("(max-width:720px)").matches,
    nativeMotion = null, wantsNative = false, nativeLoad = 0, showGoals = true,
    stored = true;
  let zoom = 1,
    drag = null,
    undoStack = [],
    redoStack = [],
    playStart = 0,
    playOrigin = 1,
    snap = false;
  const currentFrame = () => (mode === "plan" ? planFrame : takeFrame);
  const precisionBar = node("div", "precisionChip");
  precisionBar.id = "precisionBar";
  precisionBar.hidden = true;
  $("view").append(precisionBar);
  const duration = () =>
    mode === "plan"
      ? plan.frames
      : take
        ? nativeMotion ? nativeMotion.joints.length : (lengthOf(take.id, variant) || 1)
        : 1;
  const activePlan = () => preview || plan;
  const durationField = $("duration");
  let durationDraft = false;
  const durationNotice = deps.bindFlyout(durationField, $("durationNotice"), {
    width:275, align:"end", dismissOutside:false, onClose() {
      if (durationField.getAttribute("aria-invalid") === "true") resetDuration();
    },
  });
  let showReference = false,
    waitingId = null;

  // An action message belongs to the revision or playback view that produced it.
  // Keep the footer useful after a restore, a correction, or a change of source.
  const statusScope = () => mode === "plan" ? plan : [take?.id || waitingId || "", variant, wantsNative, Boolean(finish.draft())].join("|");
  let messageScope, messageFrame;
  function say(text) {
    messageScope = statusScope();
    messageFrame = planFrame;
    $("status").textContent = text;
  }
  function refreshMessage() {
    if (messageScope === statusScope() && (mode !== "plan" || messageFrame === planFrame)) return;
    say(mode === "plan" ? (stored ? "编排随 ComfyUI 工作流保存" : "工作流暂时无法保存。")
      : take ? (nativeMotion ? "正在查看 Kimodo 原片 · " : "当前动作 · ") + take.name : "");
  }

  const versionName = (v) => (v === "IP" ? "原地播放" : "随动作移动");
  const finish = window.createKimodoFinish({
    drafts:deps.workflow.editDrafts, displayRole:deps.workflow.displayRole,
    P,
    node,
    button,
    select,
    num,
    labeled,
    scene: () => scene,
    render,
    redraw: () => scene?.invalidate(),
    seek: (n) => setFrame(n),
    stop,
    say,
    current: () => ({
      take: mode === "take" ? take : null,
      variant,
      f: takeFrame,
      range: takeRange,
      playing,
      frames: take ? lengthOf(take.id, variant) : 0,
    }),
    storedChanges: values=>deps.workflow.convertChanges(values,true),
    save: (entry) => {
      if (!scene.playback.register(entry.id, entry.recipe)) return false;
      if (!appendRecord(entry)) return false;
      const parent = take;
      openSample(entry, false, takeFrame, entry.variant, [parent, entry]);
      say("已保存新版本 · " + entry.name);
      return true;
    },
  });
  function lengthOf(sample, v) {
    return scene?.playback.frameCount(sample, v) || pack.takes.find(t => t.id === sample)?.clips[v]?.frames || 0;
  }
  function persist() {
    db.plan = plan;
    try {
      deps.workflow.write(db);
      stored = true;
      return true;
    } catch {
      stored = false;
      say("工作流暂时无法保存。");
      return false;
    }
  }
  function pushUndo() {
    undoStack.push(plan);
    if (undoStack.length > 60) undoStack.shift();
    redoStack = [];
  }
  function edit(fn, msg) {
    if (mode !== "plan") return false;
    try {
      const draft = P.copy(plan);
      fn(draft);
      pushUndo();
      autoOpenResult = null;
      plan = draft;
      preview = null;

      persist();
      if (msg && stored) say(msg);
      return true;
    } catch (e) {
      preview = null;

      say(e.message);
      scene?.invalidate();
      return false;
    }
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(raf);
    $("play").replaceChildren(icon("play"));
    $("play").setAttribute("aria-label", "播放");
  }
  function clearPlanSelection() {
    selection = null;
    between = null;
    editingText = null;
    pickingGrip = false;
  }
  function resetTools() {
    pendingPose = null;
    clearPlanSelection();
    preview = null;
    tool = "select";
    object = null;
    activeGrip = null;
    sceneKey = false;
    headingBasis = "world";
    transform = "move";
    axis = 0;
  }
  function restore(p) {
    if (deps.workflow.displayRole!==deps.workflow.role && take) {deps.workflow.restoreSource(take.id); return;}
    deps.workflow.editThisRole();
    stop();
    resetDuration();
    drag = null;
    pushUndo();
    plan = P.copy(p);

    mode = "plan";
    overlay = null;
    planFrame = 1;
    resetTools();
    persist();
    render();
  }
  function undo(redo = false) {
    if (mode === "take") return finish.undo(redo);
    const stack = redo ? redoStack : undoStack;
    if (!stack.length) return;
    stop();
    resetDuration();
    (redo ? undoStack : redoStack).push(plan);
    plan = stack.pop();
    mode = "plan";
    planFrame = Math.min(planFrame, plan.frames);
    preview = null;
    clearPlanSelection();
    if (tool === "object") {
      const obj = plan.objects.find((o) => o.id === object);
      if (!obj) resetTools();
      else if (!obj.grips?.some((g) => g.id === activeGrip)) activeGrip = null;
    }
    persist();
    render();
    say(redo ? "已重做。" : "已撤销。");
  }
  function activeLane() {
    if (tool === "route" || tool === "heading") return tool;
    if (tool === "pose")
      return part === "body" ? "pose:body" : "pose:" + part + ":" + (transform === "move" ? "p" : "r");
    if (tool === "object" && object)
      return "object:" + object + ":" + (transform === "move" ? "p" : "r");
    return "";
  }
  function laneTitle(lane) {
    if (lane === "route") return "路线";
    if (lane === "heading") return "整体朝向";
    if (lane === "pose:body") return "全身姿势";
    const [kind, id, prop] = lane.split(":"),
      name = kind === "object" ? plan.objects.find((o) => o.id === id)?.name : P.parts[id];
    return (name || "目标") + " · " + (prop === "p" ? "位置" : "旋转");
  }
  function setTool(k) {
    stop();
    if (mode !== "plan") return;
    preview = null;
    clearPlanSelection();
    tool = k;
    activeGrip = null;
    transform =
      k === "heading"
        ? "rotate"
        : k === "pose" && !hasPos(part === "body" ? joint : part)
          ? "rotate"
          : "move";
    axis = k === "heading" ? 2 : 0;
    coordinate = "world";
    selectCurrentPose();
    if (k === "heading")
      headingBasis =
        P.frameValue(plan, "heading", planFrame)?.basis ||
        (P.routeAngle(plan, planFrame) !== null ? "route" : "world");
    render();
  }
  function chooseLane(lane) {
    activeGrip = null;
    if (lane === "route" || lane === "heading") {
      if (coordinate === "local") coordinate = "world";
      tool = lane;
      if (lane === "heading") headingBasis = P.frameValue(plan, lane, planFrame)?.basis ||
        (P.routeAngle(plan, planFrame) !== null ? "route" : "world");
      transform = lane === "route" ? "move" : "rotate";
      axis = lane === "route" ? 0 : 2;
    } else if (lane.startsWith("pose:")) {
      if (coordinate === "route") coordinate = "world";
      tool = "pose";
      [, part] = lane.split(":");
      transform = lane.endsWith(":r") ? "rotate" : "move";
      axis = 0;
    } else if (lane.startsWith("object:")) {
      if (coordinate === "route") coordinate = "world";
      tool = "object";
      [, object] = lane.split(":");
      sceneKey = true;
      transform = lane.endsWith(":r") ? "rotate" : "move";
      axis = 0;
    }
  }
  function setFrame(n, clear = true) {
    n = P.clamp(Math.round(n), 1, duration());
    if (mode === "plan") {
      planFrame = n;
      if (coordinate === "route" && P.routeAngle(plan,n) === null) coordinate = "world";
      if (tool === "heading") headingBasis = P.frameValue(plan, "heading", n)?.basis ||
        (P.routeAngle(plan, n) !== null ? headingBasis : "world");
      preview = null;
      if (clear) clearPlanSelection();
      selectCurrentPose();
    } else {
      takeFrame = n;
      if (clear) takeRange = null;
    }
    render();
  }
  function selectCurrentPose() {
    if (mode !== "plan" || tool !== "pose") return;
    const lane = activeLane(),
      key = P.keyAt(plan, lane, planFrame);
    selection = key ? { lane, id: key.id } : null;
  }
  function focusKey(lane, key, reveal = false, group = false) {
    stop();
    mode = "plan";
    chooseLane(lane);
    planFrame = key.f;
    clearPlanSelection();
    selection = { lane, id: key.id, group };
    if (lane === "heading") headingBasis = key.value.basis;
    if (lane === "pose:body") {
      joint = key.handle?.joint || joint;
      transform = key.handle?.property === "r" || !hasPos(joint) ? "rotate" : "move";
    }
    render();
    if (reveal) revealKey(lane, key);
  }
  const routeSnapshots = new WeakMap();
  function reviewPlan() {
    const p=take?.plan;
    if (!p || !Object.values(p.tracks).some(t=>t.keys.length)) return null;
    if (deps.workflow.displayRole===deps.workflow.role) return p;
    // World route targets also apply to another character. Bone targets belong to the authored rig.
    if (!p.tracks.route?.keys.length) return null;
    if (!routeSnapshots.has(p)) routeSnapshots.set(p,{...p,tracks:{route:p.tracks.route}});
    return routeSnapshots.get(p);
  }
  function state() {
    if (mode === "take")
      return {
        mode,
        take: take ? { id: nativeMotion ? take.id : finish.media() } : null,
        native: nativeMotion,
        nativeView: wantsNative && !finish.draft(),
        lineup: comparison.actors(), groupSize:comparison.groupSize(), fitReady:comparison.allVisibleReady(),
        selected: take?.id,
        cameraGroup: take?.batch || take?.recipe?.base || take?.id,
        baseSample: take?.recipe?.base ?? take?.id,
        targetPlan: showGoals ? reviewPlan() : null,
        finishEdit: !nativeMotion && finish.editableFrame(),
        finishBone: finish.draft()?.bone,
        snap,
        variant,
        f: takeFrame,
        guides: db.guides,
      };
    return {
      mode,
      plan: activePlan(),

      f: planFrame,
      overlay,
      tool,
      part,
      joint,
      object,
      activeGrip,
      toolMode: transform,
      headingBasis,
      snap,
      between,
      sel: selection?.id,
      pickingGrip,
      guides: db.guides,
    };
  }
  const hasPos = (name) => Boolean(scene?.author.canTranslate(name));
  function target() {
    if (mode === "take") return scene && !nativeMotion ? finish.target() : null;
    if (!scene || mode !== "plan" || playing || tool === "select") return null;
    const bodyJoint = tool === "pose" && part === "body" ? joint : null,
      bone = bodyJoint || part;
    const p = activePlan(),
      f = planFrame,
      lane = activeLane();
    if (!lane) return null;
    let value,
      point,
      orientation = [0, 0, 0, 1],
      visibleAxes = [0, 1, 2],
      linked = false,
      gripParent = null;
    if (tool === "route") {
      point = P.routeGuide(p, f);
      value = point;
      visibleAxes = [0, 1];
    }
    if (tool === "heading") {
      point = [...P.routeGuide(p, f).slice(0, 2), 0.065];
      const v = P.frameValue(p, lane, f);
      const basisYaw = headingBasis === "route" ? P.routeAngle(p, f) : 0;
      value = { angle: v?.basis === headingBasis ? v.angle : (P.yaw(p, f) ?? 0) - (basisYaw ?? 0), basis: headingBasis };
      visibleAxes = [2];
    }
    if (tool === "pose") {
      const body = bodyJoint ? scene.author.bodyJoint(p, f, bone) : null;
      orientation = body ? body.rotation : scene.author.rotation(p, f, bone);
      const raw = P.frameValue(p, lane, f);
      linked = !bodyJoint && Boolean(raw?.object);
      const authored = bodyJoint ? null : P.resolved(p, "pose:" + bone + ":p", f);
      point = authored || (body ? body.position : scene.author.position(p, f, bone));
      value = transform === "move" ? point : orientation;
    }
    if (tool === "object") {
      const obj = p.objects.find((o) => o.id === object);
      if (!obj) return null;
      const sample = activeGrip || sceneKey ? P.objectAt(p, obj, f) : obj;
      if (activeGrip) gripParent = sample;
      point = activeGrip ? P.handle(p, obj, activeGrip, f) : sample.p;
      if (!point) return null;
      orientation = sample.r;
      value = transform === "move" ? point : orientation;
    }
    const angle = ((coordinate === "route" ? P.routeAngle(p, f) : P.yaw(p, f)) * Math.PI) / 360;
    let q = [0, 0, 0, 1];
    if (coordinate === "local") q = orientation;
    else if (coordinate !== "world") q = [0, 0, Math.sin(angle), Math.cos(angle)];
    let rotationReference = q;
    if (coordinate === "local") {
      rotationReference =
        tool === "pose"
          ? scene.author.parentRotation(p, f, bone)
          : (sceneKey ? p.objects.find((o) => o.id === object)?.r : null) || [0, 0, 0, 1];
      if (numbersMode === "absolute") q = rotationReference;
    }
    let origin = [0, 0, 0];
    if (coordinate === "character") origin = P.routeGuide(p, f);
    if (coordinate === "route") origin = P.keys(p, "route").findLast((k) => k.f < f)?.value || origin;
    if (coordinate === "local")
      origin =
        tool === "pose"
          ? scene.author.parentPosition(p, f, bone)
          : (sceneKey && p.objects.find((o) => o.id === object)?.p) || origin;
    if (gripParent && coordinate === "local") {
      q = gripParent.r;
      origin = gripParent.p;
    }
    return {
      lane,
      f,
      grip: gripParent ? activeGrip : null,
      tool: transform,
      value: P.copy(value),
      p: point,
      origin,
      rotationReference,
      axes: worldAxes.map((a) => P.rotate(a, q)),
      visibleAxes,
      linked,
      bodyJoint,
      tentative: tool !== "object" && P.frameValue(plan, lane, f) === null,
      base: tool === "object" && !sceneKey,
    };
  }
  function bend(mark, point, final) {
    if (mode !== "plan") return;
    function write(p) {
      const t = p.tracks.route,
        link = t.links.find((l) => l.from === mark.a && l.to === mark.b),
        a = t.keys.find((k) => k.id === mark.a),
        b = t.keys.find((k) => k.id === mark.b);
      link.shape = "arc";
      link.bend = [
        point[0] - (a.value[0] + b.value[0]) / 2,
        point[1] - (a.value[1] + b.value[1]) / 2,
        0,
      ];
    }
    if (final) {
      edit(write);
      render();
    } else {
      preview = P.copy(plan);
      write(preview);

      scene.invalidate();
    }
  }
  const round = (n) => {
    const rounded = Math.round(n * 100000) / 100000;
    return rounded === 0 ? 0 : rounded;
  };
  function change(t, value, final) {
    if (t?.finish) {
      finish.rotate(t, value, final);
      return;
    }
    if (mode !== "plan" || !t || t.linked || t.f !== planFrame) return;
    if (Array.isArray(value)) {
      value = value.map(round);
      if (t.tool === "rotate") {
        const length = Math.hypot(...value);
        value = value.map((v) => v / length);
      }
    } else value = { ...value, angle: round(value.angle) };
    const id = P.keyAt(activePlan(), t.lane, t.f)?.id;
    let key;
    function write(p) {
      if (t.base) {
        const [, id, attr] = t.lane.split(":");
        const obj = p.objects.find((o) => o.id === id);
        if (t.grip) {
          const carrier = P.objectAt(p, obj, t.f);
          obj.grips.find((g) => g.id === t.grip).offset = P.rotate(
            value.map((n, i) => n - carrier.p[i]),
            P.invQuat(carrier.r),
          );
        } else obj[attr] = value;
      } else {
        const property = t.tool === "move" ? "p" : "r";
        const authored = t.bodyJoint
          ? scene.author.editedBody(p, t.f, t.bodyJoint, property, value)
          : value;
        let ground = t.bodyJoint ? P.pelvisGroundAt(p, t.f) : null;
        if (t.bodyJoint === "pelvis" && property === "p" &&
            (value[0] !== round(t.p[0]) || value[1] !== round(t.p[1]))) ground = value.slice(0, 2);
        key = t.lane === "route" ? P.putRoute(p, t.f, authored, routeDraw, id) : P.put(p, t.lane, t.f, authored, null, id, ground);
        if (t.bodyJoint) key.handle = { joint: t.bodyJoint, property };
      }
    }
    if (!final) {
      try {
        preview = P.copy(plan);
        write(preview);

        if (t.lane.startsWith("pose:")) {
          rows();
          scopeContext();
        }
        scene?.invalidate();
      } catch (e) {
        preview = null;

        rows();
        scopeContext();
        scene?.invalidate();
        say(e.message);
      }
      return;
    }
    if (edit(write)) {
      planFrame = t.f;
      if (key) selection = { lane: t.lane, id: key.id };
      between = null;
      say((t.base ? "已摆放场景物体" : laneTitle(t.lane) + " · 第 " + t.f + " 帧") + "。");
    }
    render();
    if (key && !id) {
      if (t.lane === "route" && routeDraw) selectNewSegment(key);
      revealKey(t.lane, key);
    }
  }
  function cancel() {
    if (mode === "take") {
      finish.cancelDrag();
      return;
    }
    if (mode !== "plan") return;
    preview = null;
    rows();
    scopeContext();

    scene?.draw();
    say("已取消本次拖动。");
  }
  function pick(m) {
    stop();
    if (mode === "take" && m.type === "finishJoint") {
      finish.pick(m.name);
      return;
    }
    if (mode !== "plan") return;
    if (m.type === "grip" && !(pickingGrip && tool === "pose" && part.startsWith("hand"))) return;
    clearPlanSelection();
    if (m.type === "route") {
      tool = "route";
      transform = "move";
      planFrame = m.frame;
      const key = P.keyAt(plan, "route", m.frame);
      if (key) selection = { lane: "route", id: key.id };
    } else if (m.type === "joint") {
      activeGrip = null;
      tool = "pose";
      if (part === "body") {
        part = "body";
        if (joint !== m.name) transform = hasPos(m.name) ? "move" : "rotate";
        joint = m.name;
      } else {
        if (part !== m.name) transform = hasPos(m.name) ? "move" : "rotate";
        part = m.name;
      }
      selectCurrentPose();
    } else if (m.type === "gripEdit") {
      tool = "object";
      object = m.id;
      activeGrip = m.side;
      sceneKey = false;
      transform = "move";
    } else if (m.type === "object") {
      activeGrip = null;
      if (object !== m.id || tool !== "object") {
        sceneKey = false;
        transform = "move";
      }
      object = m.id;
      tool = "object";
    } else if (m.type === "grip") {
      const lane = "pose:" + part + ":p";
      let key;
      if (
        edit((p) => {
          key = P.put(p, lane, planFrame, { object: m.id, side: m.side });
        })
      ) {
        transform = "move";
        selection = { lane, id: key.id };
        say(P.parts[part] + "已在本帧引用握点。拖长保持区间可延续跟随。");
      }
    }
    render();
    scene?.draw();
  }
  function axisPick(i, focus = true) {
    axis = i;
    if (focus) {
      const field = $("axisValue" + i);
      field?.focus({ preventScroll: true });
      field?.select();
    }
  }
  function keyHere(lane = activeLane(), frame = planFrame) {
    stop();
    if (!scene || mode !== "plan" || !lane) return;
    let value;
    if (lane === "pose:body") value = scene.author.capture(plan, frame);
    else if (lane === "route") value = P.routeGuide(plan, frame);
    else if (lane === "heading") {
      value = P.frameValue(plan, lane, frame) ?? { angle: 0, basis: headingBasis };
      if (value.basis === "route" && P.routeAngle(plan, frame) === null) {
        say("本帧需要连续路线才能使用路线朝向。"); return;
      }
    }
    else if (lane.startsWith("object:")) {
      const [, id, a] = lane.split(":");
      value = P.objectAt(
        plan,
        plan.objects.find((o) => o.id === id),
        frame,
      )[a];
      sceneKey = true;
    } else {
      const [, name, a] = lane.split(":");
      value =
        P.frameValue(plan, lane, frame) ??
        (a === "p"
          ? scene.author.position(plan, frame, name)
          : scene.author.rotation(plan, frame, name));
    }
    let key;
    if (
      edit((p) => {
        key = lane === "route" ? P.putRoute(p, frame, value, routeDraw) : P.put(p, lane, frame, value, null, null, lane === "pose:body" && P.pelvisGroundAt(p, frame));
      })
    )
      { focusKey(lane, key, true); if (lane === "route" && routeDraw) selectNewSegment(key); }
  }
  function selectNewSegment(key) {
    const list = P.keys(plan, "route"), index = list.indexOf(key);
    if (list.length < 2) return;
    chooseGap("route", list[Math.max(0,index-1)], list[index || 1]);
  }
  function selectedKey() {
    return (
      mode === "plan" && selection && P.keys(plan, selection.lane).find((k) => k.id === selection.id)
    );
  }
  const keyMenu = node("div", "keyMenu");
  keyMenu.hidden = true;
  keyMenu.setAttribute("role", "group");
  keyMenu.setAttribute("aria-label", "关键帧操作");
  document.body.append(keyMenu);
  function removeKeys(items) {
    if (
      !items.length ||
      !edit(
        (p) => {
          for (const { lane, key } of items) P.remove(p, lane, key.id);
        },
        "已删除第 " + items[0].key.f + " 帧的" + items.map((i) => laneTitle(i.lane)).join("、") + "。",
      )
    )
      return;
    keyMenu.hidden = true;
    clearPlanSelection();
    render();
    $("sheet").focus({ preventScroll: true });
  }
  function keyActions(items, x, y) {
    if (!items.length) return;
    keyMenu.replaceChildren(node("strong", "", "第 " + items[0].key.f + " 帧"));
    for (const item of items)
      keyMenu.append(
        button("删除" + laneTitle(item.lane), () => removeKeys([item]), {
          icon: "trash",
          cls: "danger",
        }),
      );
    if (items.length > 1)
      keyMenu.append(
        button("删除本帧全部 " + items.length + " 项姿势", () => removeKeys(items), { cls: "danger" }),
      );
    showKeyMenu(x, y);
  }
  function showKeyMenu(x, y) {
    keyMenu.hidden = false;
    keyMenu.style.left = P.clamp(x, 4, innerWidth - keyMenu.offsetWidth - 5) + "px";
    keyMenu.style.top = P.clamp(y, 4, innerHeight - keyMenu.offsetHeight - 5) + "px";
    keyMenu.querySelector("button").focus({ preventScroll: true });
  }
  function deleteKey() {
    if (mode === "take") return finish.remove();
    const key = selectedKey();
    if (!key) return;
    if (selection.group) {
      const box = $("deleteKey").getBoundingClientRect();
      keyActions(P.poseFrames(plan).get(key.f), box.left, box.bottom);
    } else removeKeys([{ lane: selection.lane, key }]);
  }
  function fmt(v) {
    return Number(v.toFixed(3)).toString();
  }
  function segments(label, items, selected, choose) {
    const group = node("div", "segments");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label);
    for (const [id, name] of items)
      group.append(button(name, () => choose(id), { pressed: id === selected }));
    return group;
  }
  function snapButton(hint) {
    const b = button(
      "吸附",
      () => {
        snap = !snap;
        render();
      },
      { icon: "magnet", pressed: snap },
    );
    b.title = hint;
    return b;
  }
  function transformBar(bar) {
    const t = target();
    if (!t) return;
    const dock = $("transformTools");
    const bone = part === "body" ? joint : part;
    const obj = tool === "object" && plan.objects.find((o) => o.id === object);
    const move = tool === "route" || tool === "object" || (tool === "pose" && hasPos(bone));
    const rotate = tool === "heading" || tool === "pose" || (obj?.grips?.length && !activeGrip);
    dock.hidden = false;
    function addMode(id, text, hint) {
      const b = button(
        text,
        () => {
          transform = id;
          clearPlanSelection();
          selectCurrentPose();
          render();
        },
        { icon: id, pressed: transform === id },
      );
      b.dataset.transform = id;
      b.title = hint;
      b.setAttribute("aria-label", text);
      dock.append(b);
    }
    if (move)
      addMode("move", tool === "pose" && P.ends.includes(bone) ? "移动 IK" : "移动", "W · 拖动位置手柄");
    if (rotate) addMode("rotate", tool === "pose" ? "旋转 FK" : "旋转", "E · 拖动旋转环");
    if (t.linked) {
      bar.append(node("small", "meta", "位置跟随握点"));
      return;
    }
    dock.append(snapButton("拖动吸附 · 5 厘米 / 5 度"));
    const head = node("div", "precisionHead");
    if (tool !== "heading") {
      const spaces = [
        ["world", "世界"],
        ["character", "角色"],
      ];
      if (tool === "route" && P.routeAngle(plan, planFrame) !== null) spaces.push(["route", "路线"]);
      if (tool === "pose" || tool === "object")
        spaces.push(["local", tool === "pose" ? "骨骼" : "物体"]);
      head.append(
        segments("变换坐标系", spaces, coordinate, (space) => {
          coordinate = space;
          render();
        }),
      );
    }
    head.append(
      segments(
        "数值输入方式",
        [
          ["delta", "增量"],
          ["absolute", "设为"],
        ],
        numbersMode,
        (mode) => {
          numbersMode = mode;
          context();
        },
      ),
    );
    const widget = node("form", "axisValues");
    const fields = [];
    if (!t.visibleAxes.includes(axis)) axis = t.visibleAxes[0];
    const absolute = numbersMode === "absolute";
    const rotation =
      t.tool === "rotate" && t.lane !== "heading"
        ? scene.euler(P.quatMul(P.invQuat(t.rotationReference), t.value))
        : null;
    for (const i of t.visibleAxes) {
      const name = t.lane === "heading" ? "朝向" : coordinate === "world" ? units[i] : "XYZ"[i];
      const current =
        t.lane === "heading"
          ? t.value.angle
          : rotation
            ? rotation[i]
            : t.value.reduce((sum, n, j) => sum + (n - t.origin[j]) * t.axes[i][j], 0);
      const cell = node("label", "axisCell"),
        input = node("input");
      cell.dataset.axis = i;
      input.id = "axisValue" + i;
      input.type = "text";
      input.inputMode = "text";
      input.autocomplete = "off";
      input.setAttribute("aria-label", name + (absolute ? "设为" : "增量"));
      input.placeholder = absolute ? fmt(current) : "±0";
      input.title = t.tool === "move" ? "可输入米或厘米，回车应用" : "输入角度，回车应用";
      input.onfocus = () => {
        axis = i;
      };
      input.oninput = () => {
        input.setCustomValidity("");
        apply.disabled = !fields.some((f) => f.input.value.trim());
      };
      cell.append(node("b", "", name), input, node("small", "", t.tool === "move" ? "m" : "°"));
      widget.append(cell);
      fields.push({ i, input });
    }
    const apply = node("button", "applyAxes", "✓");
    apply.type = "submit";
    apply.disabled = true;
    apply.title = "应用数值（回车）";
    apply.setAttribute("aria-label", "应用数值");
    widget.append(apply);
    widget.onsubmit = (e) => {
      e.preventDefault();
      const changes = [];
      for (const { i, input } of fields) {
        if (!input.value.trim()) continue;
        const amount = scene.amount(input.value, t.tool);
        if (amount === null) {
          input.setCustomValidity(
            t.tool === "move" ? "请输入米或厘米，例如 -13cm" : "请输入角度，例如 -15°",
          );
          input.reportValidity();
          return;
        }
        changes.push([i, amount]);
      }
      if (!changes.length) return;
      let value = t.value;
      if (absolute && rotation) {
        for (const [i, amount] of changes) rotation[i] = amount;
        value = P.quatMul(t.rotationReference, scene.rotationFromEuler(rotation));
      } else {
        for (const [i, amount] of changes)
          value = scene.transformTarget({ ...t, value }, i, amount, absolute);
      }
      change(t, value, true);
      $("axisValue" + axis)?.focus({ preventScroll: true });
    };
    precisionBar.hidden = false;
    precisionBar.append(head, widget);
  }
  function context() {
    const bar = $("contextBar");
    bar.replaceChildren();
    $("transformTools").hidden = true;
    $("transformTools").replaceChildren();
    precisionBar.hidden = true;
    precisionBar.replaceChildren();
    if (mode === "take") {
      if (!take) return;
      if (nativeMotion) {
        if (take.plan) bar.append(button("恢复此次编排",()=>restore(take.plan)));
        return;
      }
      if (finish.draft()) {
        finish.controls(bar, precisionBar);
        if (finish.draft().bone && finish.editableFrame()) {
          $("transformTools").hidden = false;
          $("transformTools").append(snapButton("拖动旋转环时吸附到 5 度"));
        }
        return;
      }
      bar.append(
        button(
          "修改动作",
          () => {
            showReference = false;
            finish.begin();
          },
          { icon: "rotate" },
        ),
        button(
          showReference ? "收起参考工具" : "取作参考",
          () => {
            showReference = !showReference;
            render();
          },
          { icon: "rig", pressed: showReference },
        ),
      );
      if (take.plan)
        bar.append(
          button("恢复此次编排", () => {
            restore(take.plan);
            say("已恢复来源编排，可修改后再生成。");
          }),
        );
      if (!showReference) return;
      const sourceOptions = [
        ["pose:body", "全身姿势"],
        ...["hand_r", "hand_l", "foot_r", "foot_l", "pelvis"].flatMap((n) => [
          ["pose:" + n + ":p", P.parts[n] + "位置"],
          ["pose:" + n + ":r", P.parts[n] + "旋转"],
        ]),
      ];
      bar.append(
        sep(),
        select("取参考的部位和属性", sourceOptions, captureLane, (v) => (captureLane = v)),
        labeled(
          "放到"+deps.workflow.authorName+"编排第",
          num("参考目标起始帧", captureAt, 1, deps.workflow.targetPlan().frames, (v) => (captureAt = v)),
        ),
        node("span", "meta", "帧"),
        button(takeRange && takeRange[0] !== takeRange[1] ? "取所选帧" : "取此帧", capture),
        button("保存姿势", () => saveAsset("pose"), { title: "保存所选部位的当前姿势" }),
        sep(),
        button("叠加到编排", overlayTake),
      );
      return;
    }
    if (tool === "select") return;
    if (tool === "route") {
      const span = between?.lane === "route" && between;
      const connected = span ? plan.tracks.route.links.some(l => l.from === span.a && l.to === span.b) : routeDraw;
      bar.append(
        segments(span ? "选中路段的作用" : "新路点的作用", [["draw","画路线"],["point","只定到达点"]], connected ? "draw" : "point", v => {
          routeDraw = v === "draw";
          if (span && connected !== routeDraw) edit(p => {
            const keys = P.keys(p, "route");
            P.curve(p, "route", keys.find(k => k.id === span.a), keys.find(k => k.id === span.b), routeDraw ? "linear" : "free");
          });
          render();
        }),
        button(validateInputs && missingStand(plan, planFrame) ? "在第 " + planFrame + " 帧定站位" : "＋ 本帧路点", () => keyHere("route", planFrame),
          { cls: validateInputs && missingStand(plan, planFrame) ? "fixStand" : "" }),
      );
    }
    if (tool === "heading")
      bar.append(
        node("strong", "", "整体朝向"),
        segments(
          "朝向参照",
          [
            ["world", "相对世界"],
            ["route", "相对路线"],
          ],
          headingBasis,
          (v) => {
            const f = planFrame,
              old = P.keyAt(plan, "heading", f);
            if (v === "route" && P.routeAngle(plan, f) === null) {
              say("本帧没有连续路线，无法参照路线方向。"); return;
            }
            headingBasis = v;
            if (old)
              change(
                target(),
                { angle: (P.yaw(plan, f) ?? old.value.angle) - (v === "route" ? P.routeAngle(plan, f) : 0), basis: v },
                true,
              );
            else render();
          },
        ),
        button("记此帧", () => keyHere()),
      );
    if (tool === "pose") {
      bar.append(
        select(
          "姿势部位",
          scopes.filter((k) => k === "body" || scene?.joints.includes(k)).map((k) => [k, P.parts[k]]),
          part,
          (v) => {
            part = v;
            transform = hasPos(v === "body" ? joint : v) ? "move" : "rotate";
            clearPlanSelection();
            selectCurrentPose();
            axis = 0;
            render();
          },
        ),
      );
      if (part === "body")
        bar.append(
          select("全身姿势的编辑关节", Object.entries(scene?.jointLabels || {}), joint, (v) => {
            joint = v;
            transform = hasPos(v) ? "move" : "rotate";
            selectCurrentPose();
            render();
          }),
        );
      if (part.startsWith("foot") && transform === "move" && scene) {
        const t = target();
        if (t && !t.linked) {
          const lift = scene.ankleAboveGround(part);
          const height = node("input");
          height.type = "number"; height.step = ".01"; height.value = fmt(t.p[2] - lift);
          height.setAttribute("aria-label", "台面参考高度（米）");
          height.title = "按角色站姿换算为踝部目标，单位米";
          height.onchange = () => {
            if (Number.isFinite(height.valueAsNumber)) change(t, [t.p[0], t.p[1], height.valueAsNumber + lift], true);
          };
          bar.append(labeled("台面参考高度 m", height));
        }
      }
      if (part.startsWith("hand") && transform === "move")
        bar.append(button("新建握点", createGrip, { icon: "target", title: "在手的位置新建场景握点" }));
      if (part.startsWith("hand") && plan.objects.some((o) => o.grips?.length)) {
        const pos = P.frameValue(plan, "pose:" + part + ":p", planFrame);
        if (pos?.object)
          bar.append(
            button(
              "掌心随握点",
              () => {
                const obj = plan.objects.find((o) => o.id === pos.object),
                  t = P.objectAt(plan, obj, planFrame),
                  lane = "pose:" + part + ":r";
                let key;
                if (
                  edit((p) => {
                    key = P.put(p, lane, planFrame, {
                      ...pos,
                      offset: P.quatMul(P.invQuat(t.r), scene.author.rotation(plan, planFrame, part)),
                    });
                  })
                )
                  focusKey(lane, key);
              },
              { title: "单独记录掌心随握点旋转" },
            ),
          );
        else
          bar.append(
            button(
              pickingGrip ? "点选握点…" : "引用握点",
              () => {
                pickingGrip = !pickingGrip;
                render();
              },
              { pressed: pickingGrip },
            ),
          );
      }
    }
    if (tool === "object") {
      const obj = plan.objects.find((o) => o.id === object);
      if (!obj) return;
      const grip = obj.grips?.find((g) => g.id === activeGrip);
      if (grip) {
        bar.append(
          button(
            "返回整体",
            () => {
              activeGrip = null;
              render();
            },
            { icon: "back" },
          ),
          node("strong", "", grip.name),
          node("small", "meta", "随参考物移动和旋转"),
        );
        transformBar(bar);
        bar.append(button("移除握点", removeObject, { cls: "danger" }));
        return;
      }
      bar.append(
        node("strong", "", obj.name),
        node("span", "meta", obj.grips?.length ? "场景握点" : "仅供摆位"),
        select(
          "物体变换范围",
          [
            ["base", "场景摆放"],
            ["key", "本帧关键"],
          ],
          sceneKey ? "key" : "base",
          (v) => {
            sceneKey = v === "key";
            clearPlanSelection();
            render();
          },
        ),
      );
      if (obj.grips?.length)
        bar.append(
          button("添加握点", () => addGrip(obj), { icon: "plus", title: "在同一参考物上添加握点" }),
        );
      if (sceneKey) bar.append(button("记此帧", () => keyHere(), { icon: "key" }));
    }
    transformBar(bar);
    if (tool === "pose")
      bar.append(button("保存姿势", () => saveAsset("pose"), { title: "保存所选部位的当前姿势" }));
    if (tool === "object")
      bar.append(
        button("移除物体", () => removeObject(), {
          cls: "danger",
          icon: "trash",
          title: "移除选中的场景物体",
        }),
      );
  }
  function afterDraw(issues) {

    const note = $("notice");
    note.hidden = !issues.length;
    if (issues.length)
      note.textContent =
        "第 " + planFrame + " 帧 · 全身姿势与" + issues.map((n) => P.parts[n]).join("、") + "目标冲突";
    for (const key of $("rows").querySelectorAll(".conflict")) key.classList.remove("conflict");
    if (issues.length) {
      $("rows").querySelector(".poseSummary")?.classList.add("conflict");
      $("rows")
        .querySelector('[data-pose-frame="' + planFrame + '"]')
        ?.classList.add("conflict");
    }
    if (issues.length)
      for (const rail of $("rows").querySelectorAll(".lane")) {
        const lane = rail.dataset.lane;
        if (lane !== "pose:body" && !issues.includes(lane.split(":")[1])) continue;
        if (P.frameValue(plan, lane, planFrame) == null) continue;
        rail.parentElement.classList.add("conflict");
        const k = P.keys(plan, lane).findLast((v) => v.f <= planFrame);
        if (k) rail.querySelector("[data-key='" + k.id + "']")?.classList.add("conflict");
      }
  }
  function trackColor(k) {
    if (k === "text" || k === "take") return "var(--action-track)";
    if (k === "route") return "var(--route)";
    if (k === "heading") return "var(--heading)";
    if (k.startsWith("pose") || k.startsWith("finish:")) return "var(--pose)";
    return k.startsWith("object:") ? "var(--object)" : "var(--dim)";
  }
  const pct = (f, n = duration()) => (100 * (f - 0.5)) / n + "%";
  let rowBatch;
  function row(lane, title, add, selectRow) {
    const el = node("div", "seqrow" + (activeLane() === lane && mode === "plan" ? " active" : ""));
    el.style.setProperty("--track", trackColor(lane));
    const missing = validateInputs && mode === "plan" && missingStand(plan, planFrame);
    if (missing && ["route", "poses", ...missing].includes(lane)) el.classList.add("missingStand");
    const head = node("div", "trackTitle"),
      mark = node("i", "mark");
    head.append(mark);
    const label = selectRow ? button(title, selectRow, { title }) : node("span", "trackCaption", title);
    label.style.flex = "1";
    label.style.justifyContent = "flex-start";
    head.append(label);
    if (add)
      head.append(
        button("＋", add, {
          cls: "addKey",
          title: lane === "text" ? "从当前帧开始新片段" : "在当前帧添加" + title,
        }),
      );
    const rail = node("div", lane === "ruler" ? "ruler" : "lane");
    rail.dataset.lane = lane;
    el.append(head, rail);
    rowBatch.append(el);
    return rail;
  }
  function drawRuler(n) {
    const lane = row("ruler", "帧", null);
    lane.parentElement.classList.add("rulerRow");
    lane.tabIndex = 0;
    lane.setAttribute("aria-label", "时间标尺");
    const width = Math.max(100, $("needleLayer").getBoundingClientRect().width),
      raw = (n * 66) / width;
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 240, 600, 1200].find((v) => v >= raw) || 2400;
    const minor = Math.max(1, Math.floor(step / 5));
    $("sheet").style.setProperty("--tick", (100 * step) / n + "%");
    $("sheet").style.setProperty("--half", (-0.5 / n) * 100 + "%");
    for (let f = 1; f <= n; f++) {
      const major = f === 1 || f === n || f % step === 0,
        far = ((f - 1) * width) / n > 32 && ((n - f) * width) / n > 32;
      if (!major && f % minor !== 0) continue;
      const el = node(
        "i",
        "tick" + (major ? " major" : "") + (f === 1 ? " first" : f === n ? " last" : ""),
      );
      el.style.left = pct(f, n);
      if (major && (f === 1 || f === n || far)) el.append(node("span", "", f));
      lane.append(el);
    }
  }
  function boundsItem(el, start, end, n) {
    el.style.left = (100 * (start - 1)) / n + "%";
    el.style.width = (100 * (end - start + 1)) / n + "%";
  }
  function textRows() {
    const lane = row("text", "动作描述", splitText, () => openText(P.textAt(plan, planFrame).id));
    lane.classList.add("promptLane");
    const shown = drag?.kind === "edge"
      ? {...plan, text:plan.text.map(c => c.id === drag.edge ? {...c, f:drag.now} : c)}
      : plan;
    for (const [i, p] of shown.text.entries()) {
      const {from,to} = P.textRange(shown,i);
      const rangeLabel = "第 " + (i+1) + " 段 · " + from + "–" + to + " 帧";
      // An interior cut belongs to the cue that starts on this ruler tick.
      const left = i ? pct(from) : "0%";
      const right = i+1 < shown.text.length ? "calc(100% - " + pct(to+1) + ")" : "0%";
      if (editingText === p.id) {
        const input = cueInput?.dataset.cue===p.id ? cueInput : node("input","promptInput");
        if (input!==cueInput) input.value=p.text;
        cueInput=input;
        input.dataset.cue=p.id;
        input.onblur=null;
        input.type = "text";
        if (validateInputs && !p.text.trim()) input.setAttribute("aria-invalid", "true");
        input.oninput = () => input.setAttribute("aria-invalid", String(validateInputs && !input.value.trim()));
        input.placeholder = "输入这段动作，回车完成";
        input.setAttribute("aria-label", "编辑动作描述");
        Object.assign(input.style,{left,right,width:"auto"});
        lane.append(input);
        const finish = (save) => {
          if (editingText !== p.id) return;
          editingText = null;
          cueInput=null;
          if (save && input.value !== p.text)
            edit((d) => {
              d.text.find((t) => t.id === p.id).text = input.value;
            });
          render();
        };
        input.onkeydown = (e) => {
          if (e.isComposing) return;
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            input.onblur = null;
            finish(e.key === "Enter");
          }
        };
        input.onblur = () => finish(true);
        requestAnimationFrame(() => {
          if (input.isConnected) input.focus({ preventScroll: true });
        });
        continue;
      }
      const b = button("", () => openText(p.id), {
        cls: "promptBlock" + (p.text ? "" : " blank") + (validateInputs && !p.text.trim() ? " missingText" : ""),
        title: rangeLabel + " · " + (p.text || "写动作描述"),
      });
      b.append(node("span", "", p.text || (validateInputs ? "⚠ 填写动作描述" : "＋ 写动作描述")));
      b.dataset.textId = p.id;
      Object.assign(b.style,{left,right,width:"auto"});
      lane.append(b);
      if (i) {
        const edge = node("div", "promptEdge");
        edge.dataset.edge = p.id;
        edge.tabIndex = 0;
        edge.setAttribute("role", "slider");
        edge.setAttribute("aria-label", "调整第 " + (i + 1) + " 段起始帧");
        edge.setAttribute("aria-valuemin", shown.text[i-1].f+1);
        edge.setAttribute("aria-valuemax", to);
        edge.setAttribute("aria-valuenow", p.f);
        edge.title = "第 " + (i+1) + " 段从第 " + from + " 帧开始";
        edge.setAttribute("aria-valuetext", edge.title);
        edge.style.left = left;
        lane.append(edge);
      }
    }
  }
  function openText(id) {
    stop();
    selection = null;
    between = null;
    if (editingText!==id) cueInput=null;
    editingText = id;
    render();
  }
  function splitText() {
    stop();
    const existing = plan.text.find((p) => p.f === planFrame);
    if (existing) {
      openText(existing.id);
      say("当前片段从第 " + planFrame + " 帧开始。在其他帧可以添加下一段。");
      return;
    }
    const item = { id: P.id(), f: planFrame, text: "" };
    if (
      edit((p) => {
        p.text.push(item);
        p.text.sort((a, b) => a.f - b.f);
      })
    )
      openText(item.id);
  }
  function eventRow(lane, summaryRail = null) {
    const documentPlan = activePlan();
    const title = laneTitle(lane),
      rail =
        summaryRail ||
        row(
          lane,
          title,
          () => {
            if (lane !== activeLane()) chooseLane(lane);
            clearPlanSelection();
            render();
            keyHere(lane, planFrame);
          },
          () => {
            clearPlanSelection();
            chooseLane(lane);
            render();
          },
        );
    const list = P.keys(documentPlan, lane);
    if (!summaryRail && lane.startsWith("pose:") && list.length) {
      const header = rail.previousElementSibling;
      function actions(x, y) {
        keyMenu.replaceChildren(
          node("strong", "", title),
          button(
            "删除整条轨道（" + list.length + " 个关键帧）",
            () => {
              if (
                !edit(
                  (p) => {
                    delete p.tracks[lane];
                  },
                  "已删除" + title + "轨道，可撤销。",
                )
              )
                return;
              clearPlanSelection();
              keyMenu.hidden = true;
              render();
              sheet.focus({ preventScroll: true });
            },
            { icon: "trash", cls: "danger" },
          ),
        );
        showKeyMenu(x, y);
      }
      const menu = button(
        "⋯",
        () => {
          const box = menu.getBoundingClientRect();
          actions(box.left, box.bottom);
        },
        { cls: "laneMenu", title: title + "轨道操作" },
      );
      header.append(menu);
      header.oncontextmenu = (e) => {
        e.preventDefault();
        actions(e.clientX, e.clientY);
      };
    }
    for (const [i, k] of list.entries()) {
      const end = k.end || k.f,
        n = plan.frames,
        chosen = selection?.id === k.id,
        next = list[i + 1];
      if (next) {
        const link = documentPlan.tracks[lane].links.find((l) => l.from === k.id && l.to === next.id);
        const gap = button("", () => chooseGap(lane, k, next), {
          cls: "gap " + (link ? "linked" : "free") + (between?.a === k.id ? " selected" : ""),
          title: title + " " + k.f + "–" + next.f + " 帧 · " + P.curves[link?.mode || "free"],
        });
        gap.style.left = pct(end, n);
        gap.style.width = ((next.f - end) / n) * 100 + "%";
        gap.dataset.gap = k.id;
        if (link) {
          const curveSvg = document.createElementNS(ns, "svg"),
            path = document.createElementNS(ns, "path");
          curveSvg.setAttribute("viewBox", "0 0 40 12");
          path.setAttribute(
            "d",
            link.mode === "linear"
              ? "M1 10L39 2"
              : link.mode === "ease"
                ? "M1 10C19 10 21 2 39 2"
                : "M1 10H38V2",
          );
          curveSvg.append(path);
          gap.append(curveSvg);
        }
        if (lane === "route" && link) {
          gap.classList.add("routeBand");
          gap.replaceChildren(node("span", "", P.curves[link.mode] + " ∿"));
        }
        if (lane !== "route" || link) rail.append(gap);
      }
      if (end > k.f) {
        const hold = button("", () => focusKey(lane, k), {
          cls: "holdBar" + (chosen ? " selected" : ""),
          title: title + " 保持 · " + k.f + "–" + end + " 帧",
        });
        hold.style.left = pct(k.f, n);
        hold.style.width = (100 * (end - k.f)) / n + "%";
        rail.append(hold);
        const handle = node("button", "holdEnd");
        handle.dataset.end = k.id;
        handle.dataset.track = lane;
        handle.style.left = pct(end, n);
        handle.title = "拖动保持结束帧";
        handle.setAttribute("aria-label", title + "保持结束帧");
        rail.append(handle);
      } else if (chosen && k.f < (next?.f || n + 1) - 1) {
        const handle = node("button", "holdEnd newEnd");
        handle.dataset.end = k.id;
        handle.dataset.track = lane;
        handle.style.left = pct(k.f, n);
        handle.title = "向右拖出保持区间";
        handle.setAttribute("aria-label", title + "拖出保持区间");
        rail.append(handle);
      }
      if (summaryRail) continue;
      const key = button("", () => focusKey(lane, k), {
        cls: "key" + (chosen ? " selected" : ""),
        title: title + " 第 " + k.f + " 帧" + (k.source ? " · " + k.source.name : ""),
      });
      key.dataset.key = k.id;
      key.dataset.f = k.f;
      key.dataset.lane = lane;
      key.style.left = pct(k.f, n);
      rail.append(key);
    }
  }
  function poseLane() {
    return tool === "pose"
      ? activeLane()
      : part === "body"
        ? "pose:body"
        : "pose:" + part + (hasPos(part) ? ":p" : ":r");
  }
  function poseSummary() {
    const laneForAdd = poseLane();
    const rail = row(
      "poses",
      "关键姿势",
      () => {
        if (tool !== "pose") {
          setTool("pose");
          return;
        }
        keyHere(laneForAdd, planFrame);
      },
      () => {
        poseExpanded = !poseExpanded;
        render();
      },
    );
    rail.parentElement.classList.add("poseSummary");
    const label = rail.previousElementSibling.querySelector("button");
    label.setAttribute("aria-expanded", String(poseExpanded));
    rail.previousElementSibling
      .querySelector(".addKey")
      .setAttribute(
        "aria-label",
        tool === "pose" ? "在当前帧添加" + laneTitle(laneForAdd) : "选择要记录的姿势",
      );
    if (!poseExpanded && tool === "pose") eventRow(activeLane(), rail);
    const doc = activePlan();
    for (const [frame, items] of P.poseFrames(doc)) {
      const mark = button("", () => openPoseFrame(frame), {
        cls: "key poseKey" + (frame === planFrame && tool === "pose" ? " selected" : ""),
        title: "第 " + frame + " 帧 · " + items.map((i) => laneTitle(i.lane)).join("、"),
      });
      mark.dataset.poseFrame = frame;
      mark.style.left = pct(frame, doc.frames);
      if (items.length > 1) mark.classList.add("multiple");
      rail.append(mark);
    }
    if (poseExpanded) {
      const lanes = new Set(Object.keys(doc.tracks).filter((l) => l.startsWith("pose:")));
      for (const lane of lanes) if (P.keys(doc, lane).length) eventRow(lane);
    }
  }
  function openPoseFrame(f, preferred = null) {
    const items = P.poseFrames(plan).get(f);
    if (!items?.length) return;
    const item = items.find((v) => v.lane === (preferred || activeLane())) || items[0];
    focusKey(item.lane, item.key, false, !preferred && items.length > 1);
  }
  function revealKey(lane, key) {
    const rail = $("rows").querySelector('.lane[data-lane="' + CSS.escape(lane) + '"]');
    const mark =
      rail?.querySelector('[data-key="' + CSS.escape(key.id) + '"]') ||
      (lane.startsWith("pose:") && $("rows").querySelector('[data-pose-frame="' + key.f + '"]'));
    if (!mark) return;
    const sc = $("seqScroll"),
      box = sc.getBoundingClientRect(),
      r = mark.getBoundingClientRect();
    if (r.bottom > box.bottom) sc.scrollTop += r.bottom - box.bottom + 3;
    const top = box.top + $("rows").querySelector(".rulerRow").offsetHeight;
    if (r.top < top) sc.scrollTop += r.top - top;
    const left = box.left + mark.closest(".seqrow").firstChild.offsetWidth;
    if (r.left < left) sc.scrollLeft += r.left - left - 2;
    if (r.right > box.right) sc.scrollLeft += r.right - box.right + 2;
  }
  function groupFrame(d, frame) {
    let min = 1,
      max = plan.frames;
    for (const { lane, key } of d.items) {
      const [lo, hi] = P.bounds(plan, lane, key);
      min = Math.max(min, lo);
      max = Math.min(max, hi - ((key.end || key.f) - key.f));
    }
    return P.clamp(d.start + frame - d.frame, min, max);
  }
  function chooseGap(lane, a, b) {
    stop();
    clearPlanSelection();
    chooseLane(lane);
    between = { lane, a: a.id, b: b.id };
    render();
  }
  function scopeIdentity(glyph, title, detail) {
    const el = node("div", "scopeIdentity"), caption = node("span");
    caption.append(node("strong", "", title), node("small", "", detail));
    el.append(icon(glyph), caption);
    return el;
  }
  function scopeField(title, control) {
    const field = node("div", "scopeField");
    field.append(node("small", "", title), control);
    return field;
  }
  function scopeContext() {
    const bar = $("timeContext");
    const lane = editingText || drag?.kind === "edge" ? "text" : between?.lane || selection?.lane || "";
    bar.style.setProperty("--context-accent", trackColor(mode === "plan" ? lane : "take"));
    bar.replaceChildren();
    if (mode === "take") {
      if (finish.draft()) {
        finish.timeControls(bar);
        return;
      }
      if (!take) return;
      if (nativeMotion) {
        bar.append(node("strong", "", "Kimodo 原片"), sep(), node("span", "meta", "第 " + takeFrame + " 帧"));
        return;
      }
      bar.append(
        node("strong", "", "当前动作"),
        sep(),
        node(
          "span",
          "meta",
          takeRange ? "选区 " + takeRange[0] + "–" + takeRange[1] + " 帧" : "拖选要修改或取作参考的帧。",
        ),
      );
      return;
    }
    if (drag?.kind === "edge") {
      bar.append(node("strong", "", "第 " + (drag.index+1) + " 段从第 " + drag.now + " 帧开始"),
        node("span", "meta", "上一段结束于第 " + (drag.now-1) + " 帧"));
      return;
    }
    if (editingText) {
      const t = plan.text.find((p) => p.id === editingText),
        i = plan.text.indexOf(t);
      bar.append(scopeIdentity("sequence", "动作描述", t.f + " – " + P.textRange(plan,i).to + " 帧"));
      const presets = button("动作预设", () => {
        const draft = $("phraseDraft"), current = document.querySelector(".promptInput");
        draft.value = current?.value ?? t.text;
        if (current) {
          current.onblur = null;
          if (current.value !== t.text) edit(p => { p.text.find(c => c.id === t.id).text = current.value; });
        }
        draft.dispatchEvent(new Event("input"));
        $("applyPhrase").onclick = () => {
          edit(p => { p.text.find(c => c.id === t.id).text = draft.value; });
          $("phraseEditor").close(); editingText = null; render();
        };
        $("phraseEditor").onclose = () => {
          if (editingText) openText(t.id);
        };
        $("cancelPhrase").onclick = () => $("phraseEditor").close();
        $("phraseEditor").showModal();
      });
      presets.onpointerdown = e => e.preventDefault();
      bar.append(presets);
      if (i > 0) {
        const remove = button("移除这句", () => {
          edit((p) => {
            p.text = p.text.filter((v) => v.id !== t.id);
          });
          editingText = null;
          render();
        });
        remove.classList.add("danger");
        remove.prepend(icon("trash"));
        remove.onpointerdown = (e) => e.preventDefault();
        bar.append(remove);
      }
      return;
    }
    if (between) {
      const { lane, a, b } = between,
        arr = P.keys(plan, lane),
        left = arr.find((k) => k.id === a),
        right = arr.find((k) => k.id === b);
      if (!left || !right) {
        between = null;
        scopeContext();
        return;
      }
      const link = plan.tracks[lane].links.find((l) => l.from === a && l.to === b),
        mode = link?.mode || "free";
      const opts = Object.entries(P.curves).filter(
        ([k]) => (k !== "custom" || mode === "custom") && (P.continuous(left, right, lane) || k === "free" || k === "hold"),
      );
      function update(m = mode, dir = link?.turn || "short", laps = link?.laps || 0) {
        edit((p) => {
          const list = P.keys(p, lane);
          P.curve(
            p,
            lane,
            list.find((k) => k.id === a),
            list.find((k) => k.id === b),
            m,
            dir,
            laps,
          );
        });
        render();
      }
      bar.append(
        scopeIdentity(lane === "route" || lane === "heading" ? lane : "key",
          laneTitle(lane), left.f + " – " + right.f + " 帧"),
        ...(lane === "route" ? [] : [select("两帧之间", opts, mode, (v) => update(v))]),
      );
      if (lane === "route" || (link && mode !== "hold" && P.continuous(left, right, lane))) {
        const timing = button(link ? P.curves[mode] : "连接为连续路线", () => {
          if (!link) { update("linear"); return; }
          window.editRouteTiming($("timingEditor"), link, left.end || left.f, right.f, planFrame,
            (settings, frame, commit) => {
              const write = p => Object.assign(p.tracks[lane].links.find(l => l.from === a && l.to === b), settings);
              planFrame = frame;
              if (commit) { edit(write); render(); }
              else { preview = P.copy(plan); write(preview); scene.invalidate(); showPlayhead(frame); }
            }, () => { preview = null; render(); }, lane === "route" ? "行进曲线" : laneTitle(lane) + "过渡曲线", () => {
              undo();
              const keys = P.keys(plan, lane);
              chooseGap(lane, keys.find(k => k.id === a), keys.find(k => k.id === b));
              return plan.tracks[lane].links.find(l => l.from === a && l.to === b);
            });
        }, {icon:"curve", title:link ? "编辑曲线 · " + P.curves[mode] : "连接为连续路线"});
        bar.append(scopeField(lane === "route" ? "速度曲线" : "过渡曲线", timing));
      }
      if (lane === "route" && link && mode !== "hold") {
        bar.append(
          scopeField("路径形状", select(
            "路径形状",
            [
              ["line", "直线"],
              ["arc", "弧线"],
            ],
            link.shape || "line",
            (v) => {
              edit((p) => {
                p.tracks.route.links.find((l) => l.from === a).shape = v;
              });
              render();
            },
          )),
        );
      }
      if (lane === "heading" && link && mode !== "hold") {
        bar.append(
          select(
            "转向方向",
            [
              ["short", "最短转向"],
              ["left", "向左转"],
              ["right", "向右转"],
            ],
            link.turn,
            (v) => update(mode, v, v === "short" ? 0 : link.laps),
          ),
        );
        if (link.turn !== "short")
          bar.append(
            labeled(
              "额外整圈",
              num("额外整圈", link.laps, 0, 8, (v) => update(mode, link.turn, v)),
            ),
          );
      }
      return;
    }
    const key = selectedKey();
    if (key) {
      const { lane } = selection,
        [lo, hi] = P.bounds(plan, lane, key);
      const siblings = lane.startsWith("pose:") ? P.poseFrames(plan).get(key.f) : null;
      bar.append(
        siblings?.length > 1
          ? select(
              "本帧姿势条件",
              siblings.map((s) => [s.lane, laneTitle(s.lane)]),
              lane,
              (v) => openPoseFrame(key.f, v),
            )
          : node("strong", "", laneTitle(lane)),
        labeled(
          "第",
          num("关键帧时间", key.f, lo, hi - ((key.end || key.f) - key.f), (v) => {
            edit((p) => {
              const k = P.keys(p, lane).find((n) => n.id === key.id);
              P.retime(p, lane, k, v);
              planFrame = k.f;
            });
            render();
          }),
        ),
        node("span", "meta", "帧"),
        labeled(
          "保持至",
          num("保持结束帧", key.end || key.f, key.f, hi, (v) => {
            edit((p) =>
              P.hold(
                p,
                lane,
                P.keys(p, lane).find((k) => k.id === key.id),
                v,
              ),
            );
            render();
          }),
        ),
        node("span", "meta", "帧"),
      );
      const list = P.keys(plan, lane),
        i = list.indexOf(key);
      if (list[i + 1]) bar.append(button("到下一关键帧的过渡", () => chooseGap(lane, key, list[i + 1])));
      if (key.source)
        bar.append(
          node(
            "span",
            "meta",
            [key.source.name,key.source.variant && versionName(key.source.variant),
             key.source.f && "源帧 " + key.source.f].filter(Boolean).join(" · "),
          ),
        );
      if (key.value?.object)
        bar.append(
          node(
            "span",
            "meta",
            plan.objects.find((o) => o.id === key.value.object)?.name +
              " · " +
              (plan.objects
                .find((o) => o.id === key.value.object)
                ?.grips?.find((g) => g.id === key.value.side)?.name || "握点"),
          ),
        );
      return;
    }
    const authored = P.inputs(activePlan(), planFrame),
      names = Object.keys(authored).map((l) => laneTitle(l));
    if (plan.text.length > 1) {
      const i=plan.text.indexOf(P.textAt(plan,planFrame)), range=P.textRange(plan,i);
      names.unshift("第 " + (i+1) + " 段 · " + range.from + "–" + range.to + " 帧");
    }
    bar.append(
      node("strong", "", "第 " + planFrame + " 帧"),
      node(
        "span",
        "meta",
        names.length
          ? names.join(" · ")
          : P.textAt(plan, planFrame)?.text
            ? "仅动作描述"
            : "未指定动作条件",
      ),
    );
  }
  const reviewRanges = new WeakMap();
  function goalTracks(snapshot) {
    if (reviewRanges.has(snapshot)) return reviewRanges.get(snapshot);
    const lanes = new Map();
    for (let f=1; f<=snapshot.frames; f++) {
      for (const lane of Object.keys(P.inputs(snapshot,f))) {
        if (!lanes.has(lane)) lanes.set(lane,[]);
        const spans = lanes.get(lane), last = spans.at(-1);
        if (last && last[1]===f-1) last[1]=f;
        else spans.push([f,f]);
      }
    }
    reviewRanges.set(snapshot,lanes);
    return lanes;
  }
  function reviewRows(snapshot,n) {
    for (const [lane,spans] of goalTracks(snapshot)) {
      const rail = row(lane,laneTitle(lane));
      for (const [start,end] of spans) {
        if (start >= end || start > n) continue;
        const band = node("i","reviewBand");
        boundsItem(band,start,Math.min(n,end),n);
        rail.append(band);
      }
      for (const key of P.keys(snapshot,lane)) {
        if (key.f > n) continue;
        const mark = button("", () => { stop(); setFrame(key.f); }, {title:"查看第 "+key.f+" 帧的"+laneTitle(lane)});
        mark.className="key reviewKey"; mark.dataset.edit="review"; mark.style.left=pct(key.f,n);
        rail.append(mark);
      }
    }
  }
  function rows() {
    $("sheet").style.width = zoom * 100 + "%";
    rowBatch = document.createDocumentFragment();
    const n = duration();
    drawRuler(n);
    if (mode === "plan") {
      textRows();
      poseSummary();
      const tracks = new Set(["route", "heading", ...Object.keys(activePlan().tracks)]);
      if (activeLane() && !(tool === "object" && !sceneKey)) tracks.add(activeLane());
      for (const lane of tracks) if (!lane.startsWith("pose:")) eventRow(lane);
    } else if (take) {
      const rail = row("take", "当前动作", null);
      rail.classList.add("promptLane");
      const block = node("div", "promptBlock takeBlock", take.name + " · " + (nativeMotion ? "Kimodo 原片" : versionName(variant)));
      boundsItem(block, 1, n, n);
      rail.append(block);
      const selectedRange = finish.draft() ? [finish.draft().from, finish.draft().to] : takeRange;
      if (selectedRange && selectedRange[0] <= n) {
        const sel = node("div", "rangePick");
        boundsItem(sel, selectedRange[0], Math.min(n, selectedRange[1]), n);
        rail.append(sel);
      }
      if (showGoals && reviewPlan()) reviewRows(reviewPlan(),n);
      finish.tracks(row, boundsItem, n);
    }
    $("rows").replaceChildren(rowBatch);
    rowBatch = null;
    showPlayhead(currentFrame());
  }
  function showPlayhead(f) {
    $("needleLayer").style.setProperty("--playhead",pct(f));
    $("playheadFrame").textContent = f;
    if (!frameDraft) $("frame").value = f;
  }
  function frameFrom(e) {
    const rect = $("needleLayer").getBoundingClientRect();
    return P.clamp(Math.floor(((e.clientX - rect.left) / rect.width) * duration()) + 1, 1, duration());
  }
  const sheet = $("sheet");
  sheet.tabIndex = -1;
  sheet.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("input,.trackTitle") || !e.target.closest("[data-lane]"))
      return;
    const rail = e.target.closest(".lane,.ruler");
    if (!rail || e.target.closest("[data-edit]")) return;
    const element = e.target.closest("[data-key],[data-end],[data-edge],[data-pose-frame]"),
      lane = element?.dataset.track || rail.dataset.lane;
    if ((!element && ["text"].includes(lane)) || (!element && e.target.closest(".gap,.holdBar"))) return;
    const frame = frameFrom(e),
      keyId = element?.dataset.key || element?.dataset.end,
      key = keyId && P.keys(plan, lane).find((k) => k.id === keyId);
    stop();
    e.preventDefault();
    sheet.focus({ preventScroll: true });
    const poseFrame = Number(element?.dataset.poseFrame);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      frame,
      start: poseFrame,
      items: poseFrame ? P.poseFrames(plan).get(poseFrame) : null,
      kind: poseFrame
        ? "poseGroup"
        : element?.dataset.edge
          ? "edge"
          : element?.dataset.end
            ? "end"
            : key
              ? "key"
              : lane === "take"
                ? "range"
                : "scrub",
      lane,
      key,
      edge: element?.dataset.edge,
      now: frame,
      moved: false,
    };
    sheet.setPointerCapture(e.pointerId);
    if (drag.kind === "edge") {
      drag.index = plan.text.findIndex(c => c.id === drag.edge);
      drag.now = plan.text[drag.index].f;
      drag.originalFrame = planFrame;
      drag.threshold = Math.min(3, rail.getBoundingClientRect().width / (2 * duration()));
      setFrame(drag.now);
    }
    if (drag.kind === "scrub") {
      if (mode === "plan") clearPlanSelection();
      else takeRange = null;
      if (lane !== "ruler" && mode === "plan") chooseLane(lane === "poses" ? poseLane() : lane);
      setFrame(frame, false);
    }
    if (drag.kind === "range") {
      takeFrame = frame;
      takeRange = [frame, frame];
      finish.range(frame, frame, false);
      render();
    }
  });
  sheet.addEventListener("contextmenu", (e) => {
    const mark = e.target.closest("[data-key],[data-pose-frame]");
    if (!mark || mode !== "plan") return;
    e.preventDefault();
    const { lane, key, poseFrame } = mark.dataset;
    const items = poseFrame
      ? P.poseFrames(plan).get(+poseFrame)
      : [{ lane, key: P.keys(plan, lane).find((k) => k.id === key) }];
    if (!items?.[0]?.key) return;
    if (poseFrame) openPoseFrame(+poseFrame);
    else focusKey(lane, items[0].key);
    keyActions(items, e.clientX, e.clientY);
  });
  sheet.addEventListener("pointermove", (e) => {
    const d = drag;
    if (!d || d.id !== e.pointerId) return;
    const f = frameFrom(e);
    if (Math.abs(e.clientX - d.x) > (d.threshold ?? 3)) d.moved = true;
    if (d.kind === "edge") {
      if (d.moved) {
        const next = textEdgeFrame(d.index,f);
        if (next !== d.now) { d.now = next; setFrame(next); }
      }
      return;
    }
    d.now = f;
    if (d.kind === "scrub") {
      if (f !== currentFrame()) setFrame(f, false);
      return;
    }
    if (d.kind === "range") {
      takeRange = [Math.min(d.frame, f), Math.max(d.frame, f)];
      takeFrame = f;
      finish.range(...takeRange, false);
      render();
      return;
    }
    if (!d.moved) return;
    if (d.kind === "poseGroup") {
      const dest = groupFrame(d, f),
        mark = sheet.querySelector('[data-pose-frame="' + d.start + '"]');
      if (mark) mark.style.left = pct(dest);
      say("本帧的 " + d.items.length + " 项姿势条件移到第 " + dest + " 帧");
      return;
    }
    const key = d.key;
    if (key) {
      const [lo, hi] = P.bounds(plan, d.lane, key),
        span = (key.end || key.f) - key.f;
      const dest =
        d.kind === "end" ? P.clamp(f, key.f, hi) : P.clamp(key.f + (f - d.frame), lo, hi - span);
      const attr = d.kind === "end" ? "end" : "key",
        mark = sheet.querySelector("[data-" + attr + "='" + key.id + "']");
      if (mark) mark.style.left = pct(dest);
      say((d.kind === "end" ? "保持至 " : "移到 ") + dest + " 帧");
    }
  });
  function textEdgeFrame(i,f) {
    return P.clamp(f, plan.text[i-1].f + 1, P.textRange(plan,i).to);
  }
  function moveTextEdge(i,f) {
    const dest = textEdgeFrame(i,f), cue = plan.text[i];
    if (dest !== cue.f) edit(p => { p.text[i].f = dest; });
    setFrame(dest);
    sheet.querySelector('[data-edge="' + CSS.escape(cue.id) + '"]')?.focus({preventScroll:true});
  }
  sheet.addEventListener("pointerup", (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    drag = null;
    if (d.kind === "poseGroup") {
      const dest = d.moved ? groupFrame(d, d.now) : d.start;
      if (dest !== d.start)
        edit((p) => {
          for (const { lane, key } of d.items) P.retime(p, lane, P.keyAt(p, lane, key.f), dest);
        });
      openPoseFrame(dest);
      return;
    }
    if (d.kind === "key" || d.kind === "end") {
      if (d.moved || d.kind === "end") {
        if (d.moved)
          edit((p) => {
            const k = P.keys(p, d.lane).find((n) => n.id === d.key.id);
            if (d.kind === "end") P.hold(p, d.lane, k, d.now);
            else P.retime(p, d.lane, k, k.f + d.now - d.frame);
          });
      }
      focusKey(
        d.lane,
        P.keys(plan, d.lane).find((n) => n.id === d.key.id),
      );
      return;
    }
    if (d.kind === "edge") moveTextEdge(d.index, d.moved ? frameFrom(e) : d.now);
  });
  function cancelTimelineDrag() {
    const restore = drag?.originalFrame;
    drag = null;
    if (restore !== undefined) setFrame(restore);
    else render();
  }
  sheet.addEventListener("pointercancel", cancelTimelineDrag);
  sheet.addEventListener("keydown", (e) => {
    const edge = e.target.closest("[data-edge]");
    if (!edge || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
    const i = plan.text.findIndex(p => p.id === edge.dataset.edge);
    moveTextEdge(i, plan.text[i].f + (e.key === "ArrowRight" ? 1 : -1));
  });
  sheet.addEventListener("dblclick", (e) => {
    const rail = e.target.closest(".lane");
    if (!rail || e.target.closest("button,input") || mode !== "plan") return;
    const l = rail.dataset.lane === "poses" ? poseLane() : rail.dataset.lane;
    if (l !== "text") {
      chooseLane(l);
      clearPlanSelection();
      planFrame = frameFrom(e);
      render();
      keyHere(l, planFrame);
    }
  });
  function currentRecord(id) {
    for (const record of db.records) {
      if (record.id===id) return record;
      if (record.takes?.some(c=>c.id===id)) return Records.candidates(record).find(c=>c.id===id);
    }
    return null;
  }
  function writeRecords(records) {
    const previous = db.records;
    db.records = records;
    if (persist()) {
      if (take) {take = currentRecord(take.id) || take; comparison.refreshPeers(pickList());}
      refreshRunStatus();
      return true;
    }
    db.records = previous;
    return false;
  }
  const library = window.createKimodoLibrary({
    $,
    node,
    icon,
    button,
    select,
    records: () => deps.workflow.allRecords(db.records),
    owner: deps.workflow.owner, openRecord: deps.workflow.openRecord,
    projects: () => deps.workflow.projects(),
    addProject: name => deps.workflow.addProject(name),
    write: rows=>writeRecords(deps.workflow.changeRecords(rows,deps.workflow.allRecords(db.records))),
    current: () => take,
    changed: render,
    collapse: ()=>{shelfOpen=false; render();},
    removed: (item, next, peers) => {
      if (take?.id !== item.id && !item.takes?.some(c=>c.id===take?.id)) return;
      opening++; nativeLoad++; nativeMotion=null; take=null; takePeers=[]; stop(); comparison.reset();
      if (next && !deps.workflow.openRecord(next,next)) openSample(next,true,takeFrame,variant,peers);
    },
    openTake: (a,peers) => openSample(a,true,takeFrame,variant,peers),
    restore: r => restore(r.plan),
    place: stagePose,
  });
  projectSelect.onchange = () => library.chooseProject(projectSelect, plan.project || "", name => {
    edit(p => { if (name) p.project = name; else delete p.project; });
    render();
  });
  async function displaySource(native) {
    const request = ++nativeLoad;
    wantsNative = native;
    if (!native || !take) {
      nativeMotion = null; render();
      $("takeTabs").querySelector(".sourceSwitch button")?.removeAttribute("aria-busy");
      if (take) say("当前动作 · " + take.name);
      return;
    }
    const selected = take;
    const tab = $("takeTabs").querySelector(".sourceSwitch button");
    tab?.setAttribute("aria-busy","true");
    say("正在读取 Kimodo 原片…");
    try {
      const data = await scene.playback.nativeFor(selected.recipe?.base ?? selected.id);
      if (request !== nativeLoad || take?.id !== selected.id || mode !== "take") return;
      nativeMotion = data; showReference = false; render(); say("正在查看 Kimodo 原片 · " + selected.name);
    } catch(error) {
      if(request !== nativeLoad || mode !== "take") return;
      wantsNative=false; nativeMotion=null; render();
      $("takeTabs").querySelector(".sourceSwitch button")?.removeAttribute("aria-busy");
      say(error.message);
    }
  }
  function pickList() {
    if (!take) return [];
    if (take.parent) {
      const parent = db.records.find((r) => r.type === "样片" && r.id === take.parent.id) || take.parent;
      return [take, { ...parent, variant: take.variant, plan: take.plan }];
    }
    const batch = db.records.find(
      (r) => r.type === "生成记录" && (r.id === take.batch || r.takes.some((c) => c.id === take.id)),
    );
    if (batch) return Records.candidates(batch).map((c) => (c.id === take.id ? take : c));
    if (takePeers.length && !takePeers.some((c) => c.id === take.id)) return [take, ...takePeers];
    if (takePeers.length > 1) return takePeers;
    return [take];
  }
  let resultMenuSignature = "";
  function renderTakeChoices() {
    const bar = $("takeTabs");
    if (mode !== "take" || !take) {
      if (bar.childElementCount) bar.replaceChildren();
      resultMenuSignature = "";
      return;
    }
    const peers = pickList();
    const versions = ["RM", "IP"].filter(
      (v) => (!take.variant || take.variant === v) && lengthOf(take.id, v),
    );
    const signature = JSON.stringify([peers.map((c) => [c.id, c.name]), versions, Boolean(nativeMotion), Boolean(finish.draft()), Boolean(reviewPlan()), characterName]);
    if (signature !== resultMenuSignature) {
      resultMenuSignature = signature;
      bar.replaceChildren();
      const sources = segments("动作来源", [["native","Kimodo 原片"],["role","角色回放"]],
        nativeMotion ? "native":"role", key=>displaySource(key==="native"));
      sources.classList.add("sourceSwitch");
      sources.lastElementChild.title="查看 "+characterName+" 的回放";
      if (finish.draft()) sources.querySelector("button").disabled=true;
      bar.append(sources);
      const format = select(
        "回放版本",
        versions.map((v) => [v, versionName(v)]),
        variant,
        (v) => {
          stop();
          const old = variant;
          variant = v;

          takeRange = null;
          takeFrame = P.clamp(takeFrame, 1, duration());
          render();
        },
      );
      format.className = "motionVersion";
      format.disabled = versions.length < 2;
      format.hidden=Boolean(nativeMotion);
      bar.append(format);
      if (reviewPlan()) {
        const targets=button("编排目标",()=>{showGoals=!showGoals; render();},{title:"显示编排目标", pressed:showGoals});
        targets.dataset.reviewGoals=""; bar.append(targets);
      }
    }
    bar.querySelector(".motionVersion").value = variant;
    bar.querySelector("[data-review-goals]")?.setAttribute("aria-pressed", String(showGoals));
  }
  const comparison = window.createKimodoComparison({
    $, playback:()=>scene?.playback, render, say, sampleColor:deps.sampleColor,
    current:()=>({review:mode==="take",take,variant,native:wantsNative,draft:Boolean(finish.draft())}),
    choose:(c,peers,continuePlayback)=>openSample(c,true,takeFrame,variant,peers,true,continuePlayback),
    clear:()=>{opening++;nativeLoad++;stop();take=null;nativeMotion=null;takeRange=null;showReference=false;},
  });
  function appendRecord(record) {
    if (!writeRecords([...db.records, record])) return false;
    library.refresh();
    return true;
  }
  function saveRecord(entry) {
    if (!appendRecord({ ...entry, id: P.id(), createdAt: Date.now(), starred: false })) return false;
    say("已保存到动作库 · " + entry.name);
    return true;
  }
  function placementUI() {
    const bar = $("placeAsset");
    bar.hidden = !pendingPose || mode !== "plan";
    bar.replaceChildren();
    if (bar.hidden) return;
    const handle = node("span", "placeHandle", pendingPose.name);
    handle.prepend(icon("rig"));
    handle.draggable = true;
    handle.title = "拖到所需帧";
    handle.ondragstart = (e) => {
      e.dataTransfer.setData("application/x-kimodo-asset", pendingPose.id);
      e.dataTransfer.effectAllowed = "copy";
    };
    bar.append(
      handle,
      button(
        "放到第 " + planFrame + " 帧",
        () => {
          if (placePose(pendingPose, planFrame)) {
            pendingPose = null;
            placementUI();
          }
        },
        { cls: "primary" },
      ),
      button("取消放置", () => {
        pendingPose = null;
        placementUI();
      }),
    );
  }
  async function stagePose(asset) {
    if (deps.workflow.returnToAuthor({poseId:asset.id})) return;
    switchMode("plan");
    const visit = opening;
    pendingPose=null;
    const source=deps.workflow.owner(asset.id);
    try {
      const [value]=await deps.workflow.transferPose(source, asset.lane, [asset.value]);
      if (opening!==visit || mode!=="plan") return;
      pendingPose={...asset,value,source:asset.source || {id:asset.id,name:asset.name,target:source}};
      render();
    } catch(error) { if (opening===visit) {render();say(error.message);} }
  }
  let resumeView=null;
  function openSample(
    a,
    keepVariant = false,
    seek = 1,
    chosenVariant = null,
    peers = [],
    keepComparison = false,
    continuePlayback = false,
  ) {
    const visit = ++opening;
    nativeLoad++;
    const targetVersion = a?.variant || chosenVariant || (keepVariant ? variant : "RM");
    if (!a || !lengthOf(a.id, targetVersion)) {
      say("该记录的样片当前不可用。");
      return;
    }
    if (!scene.playback.isLoaded(a.id)) {
      say("正在读取动作…");
      scene.playback.load(a.id).then(() => {
        if (opening === visit) openSample(a, keepVariant, seek, chosenVariant, peers, keepComparison,continuePlayback);
      }).catch(e => { if (opening === visit) say(e.message); });
      return;
    }
    const resume=continuePlayback && playing;
    if (continuePlayback) seek=takeFrame;
    stop();
    drag = null;
    preview = null;
    takeRange = null;
    waitingId = null;

    take = a;
    nativeMotion = null;
    takePeers = peers;
    variant = targetVersion;
    showReference = false;
    mode = "take";
    comparison.group(pickList(),a,keepComparison,resumeView?.visible);
    takeFrame = P.clamp(seek, 1, duration());
    captureAt = deps.workflow.libraryOpen ? deps.workflow.authorFrame : planFrame;
    render();
    if (resumeView) {
      if(resumeView.camera) scene.setCamera(resumeView.camera);
      if(resumeView.native)wantsNative=true;
      resumeView=null;
    }
    say("当前动作 · " + a.name);
    if (resume) playback();
    if (wantsNative && !finish.draft()) void displaySource(true);
  }
  function createGrip() {
    if (mode !== "plan") return;
    stop();
    let ordinal = 1;
    while (plan.objects.some((o) => o.name === "握点 " + ordinal)) ordinal++;
    const item = {
      id: P.id(), name: "握点 " + ordinal, p: scene.author.position(plan, planFrame, part),
      r: [0, 0, 0, 1], grips: [{ id: "origin", offset: [0, 0, 0] }],
    };
    if (!edit((p) => p.objects.push(item), "已放入场景参考。")) return;
    clearPlanSelection();
    tool = "object";
    object = item.id;
    activeGrip = null;
    sceneKey = false;
    transform = "move";
    coordinate = "world";
    axis = 0;
    render();
  }
  function addGrip(obj) {
    let number = 2;
    while (obj.grips.some((g) => g.name === "握点 " + number)) number++;
    const id = P.id(),
      name = "握点 " + number;
    if (!edit((p) => p.objects.find((o) => o.id === obj.id).grips.push({ id, name, offset: [0, 0, 0] })))
      return;
    clearPlanSelection();
    activeGrip = id;
    sceneKey = false;
    transform = "move";
    coordinate = "local";
    render();
  }
  function removeObject() {
    const id = object;
    const users = Object.entries(plan.tracks).filter(([, v]) =>
      v.keys.some((k) => k.value?.object === id && (!activeGrip || k.value.side === activeGrip)),
    );
    if (users.length) {
      say(
        "这个握点还有" +
          users.map(([l]) => laneTitle(l)).join("、") +
          "在跟随。请先移除这些跟随关键帧。",
      );
      return;
    }
    if (
      edit((p) => {
        if (activeGrip) {
          const obj = p.objects.find((o) => o.id === id);
          obj.grips = obj.grips.filter((g) => g.id !== activeGrip);
          return;
        }
        p.objects = p.objects.filter((o) => o.id !== id);
        for (const key of Object.keys(p.tracks))
          if (key.startsWith("object:" + id + ":")) delete p.tracks[key];
      })
    ) {
      if (activeGrip) activeGrip = null;
      else resetTools();
      render();
    }
  }
  function placePose(a, f) {
    if (!scene) return;
    stop();
    mode = "plan";
    clearPlanSelection();
    const lane = a.lane;
    let k;
    if (
      edit((p) => {
        k = P.put(p, lane, f, a.value, a.source, null, a.pelvisGround);
      })
    ) {
      focusKey(lane, k);
      return true;
    }
    return false;
  }
  for (const host of [$("sheet"), $("view")]) {
    host.addEventListener("dragover", (e) => {
      if (e.dataTransfer.types.includes("application/x-kimodo-asset")) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }
    });
    host.addEventListener("drop", (e) => {
      const id = e.dataTransfer.getData("application/x-kimodo-asset"),
        a = pendingPose?.id===id ? pendingPose : null;
      if (!a) return;
      e.preventDefault();
      const planDest = host === sheet && mode === "plan" ? frameFrom(e) : planFrame;
      if (mode === "plan" && placePose(a, planDest)) {
        pendingPose = null;
        placementUI();
      }
    });
  }
  function saveAsset(kind = mode === "take" ? "take" : "plan") {
    if (!scene || (mode === "take" && !take)) return;
    let entry;
    if (kind === "plan") {
      entry = { type: "编排", name: Records.title(plan), plan: P.copy(plan) };
    } else if (kind === "take") {
      library.update(take.id,{starred:!take.starred});
      return;
    } else {
      const ref = mode === "take",
        lane = ref ? captureLane : activeLane(),
        f = currentFrame();
      if (!lane?.startsWith("pose:")) return;
      const [, bone, attr] = lane.split(":");
      const value = ref
        ? scene.playback.sourceValue(take.id, variant, f, lane)
        : bone === "body"
          ? scene.author.capture(plan, f)
          : attr === "p"
            ? scene.author.position(plan, f, bone)
            : scene.author.rotation(plan, f, bone);
      const source = ref ? { id: take.id, name: take.name, variant, f, target:deps.workflow.displayRole } : null;
      entry = {
        name: laneTitle(lane) + " · 第 " + f + " 帧",
        type: "姿势",
        meta: laneTitle(lane),
        lane,
        value,
        source,
      };
      const ground = !ref && lane === "pose:body" && P.pelvisGroundAt(plan, f);
      if (ground) entry.pelvisGround = [...ground];
    }
    if(kind==="pose" && deps.workflow.displayRole!==deps.workflow.role){
      deps.workflow.saveTargetPose({...entry,id:P.id(),createdAt:Date.now()});
      library.refresh();say("姿势已保存到 "+characterName);return;
    }
    if (mode === "plan" && plan.project) entry.project = plan.project;
    saveRecord(entry);
  }
  async function capture() {
    if (mode !== "take" || !scene || !take) return;
    stop();
    const [a, b] = takeRange || [takeFrame, takeFrame],
      f = captureAt,
      lane = captureLane,
      src = take;
    if (f + b - a > deps.workflow.targetPlan().frames) {
      say("参考选区超出编排末帧，可缩短选区或调早目标起始帧。");
      return;
    }
    const visit=opening, values = [];
    const source={id:src.id,name:src.name,variant,f:a,target:deps.workflow.displayRole};
    try {
      for (let i = a; i <= b; i++) values.push(scene.playback.sourceValue(src.id, variant, i, lane));
      const transferred=await deps.workflow.transferPose(source.target,lane,values);
      if (opening!==visit || mode!=="take" || take?.id!==src.id) return;
      const capture={lane,source,frame:f,values:transferred};
      if (!deps.workflow.returnToAuthor({capture})) applyCapture(capture);
    } catch (e) {
      say(e.message);
    }
  }
  function applyCapture({lane,source,frame,values}) {
    const previous=mode;
    mode = "plan";
    let first;
    if (
      edit((p) => {
        for (let i=0; i<values.length; i++) {
          const k=P.put(p,lane,frame+i,values[i],{...source,f:source.f+i});
          if (!first) first = k;
        }
      })
    ) {
      focusKey(lane, first);
      say(
        "已取 " +
          source.name +
          " 的 " +
          laneTitle(lane) +
          "，放到编排第 " +
          frame +
          (values.length>1 ? "–" + (frame+values.length-1) : "") +
          " 帧。",
      );
    } else {
      mode = previous;
      render();
    }
  }
  function overlayTake() {
    if (deps.workflow.displayRole!==deps.workflow.authorRole) {
      say("请先把回放角色切换为"+deps.workflow.authorName+"，再叠加到该角色的编排。");
      return;
    }
    const item={id:take.id,name:take.name,variant};
    const media=pack.takes.find(m=>m.id===(take.recipe?.base || take.id));
    const recipe=take.recipe && {...take.recipe,changes:deps.workflow.convertChanges(take.recipe.changes)};
    if (deps.workflow.returnToAuthor({overlay:item,media,recipe})) return;
    overlay=item; switchMode("plan"); say("已叠加只读参考。");
  }
  function switchMode(next) {
    opening++;
    stop();
    drag = null;
    preview = null;
    mode = next;
    if (next === "plan") { waitingId=null; autoOpenResult=null; }
    if (next === "take") {
      captureAt = deps.workflow.libraryOpen ? deps.workflow.authorFrame : planFrame;
      if (!take && !waitingId) {
        const latest = db.records.findLast((r) =>
          Records.candidates(r).some((c) => lengthOf(c.id, c.variant || "RM")),
        );
        take = latest
          ? Records.candidates(latest).find((c) => lengthOf(c.id, c.variant || "RM"))
          : null;
        variant = take?.variant || "RM";
      }
      if (take && !scene.playback.isLoaded(take.id)) {
        const selected = take;
        take = null;
        openSample(selected, false, takeFrame, variant);
      } else if (take) takeFrame = P.clamp(takeFrame, 1, duration());
    }
    render();
  }
  function missingStand(p, frame, values=P.inputs(p,frame)) {
    if (values.route || values["pose:pelvis:p"] || P.pelvisGroundAt(p, frame)) return null;
    const lanes = P.ends.map(bone => "pose:" + bone + ":p").filter(lane => values[lane]);
    return lanes.length ? lanes : null;
  }
  function inputIssue(p, poseIssues) {
    const model=deps.generation.modelProblem(), rate=deps.generation.frameRate();
    if (model) return {kind:"model",message:model};
    if (rate && rate!==P.fps) return {kind:"model",message:"所选模型使用 "+rate+" fps，当前时间线支持 "+P.fps+" fps。"};
    const empty=p.text.find(cue=>!cue.text.trim());
    if (empty) return {kind:"text",frame:empty.f,id:empty.id,message:"先写第 "+empty.f+" 帧开始的动作描述。"};
    if (p.frames<15 || p.frames>900) return {kind:"duration",message:"动作时长需要在 0.5 到 30 秒之间，可以在时间线上修改。"};
    const partial=Object.keys(p.tracks).filter(l=>l.startsWith("pose:") && l!=="pose:body");
    for (let frame=1; frame<=p.frames; frame++) {
      const {values,issues}=P.evaluate(p,frame);
      if (issues.length) return {...issues[0],frame};
      if (values["pose:body"] && partial.some(l=>l in values)) {
        const bone=poseIssues(p,frame)[0];
        if (bone) return {frame,lane:"pose:"+bone+(values["pose:"+bone+":p"] ? ":p" : ":r"),
          message:"第 "+frame+" 帧的全身姿势与"+P.parts[bone]+"目标不一致。请在时间线上选择要保留的要求。"};
      }
      const route=values.route, pelvis=values["pose:pelvis:p"], hips=P.pelvisGroundAt(p,frame);
      if (route && hips && [0,1].some(i=>Math.abs(route[i]-hips[i])>.002)) return {frame,lane:"pose:body",
        message:"第 "+frame+" 帧的全身姿势把胯移到了路点以外，请调整胯的位置或路点。"};
      if (route && pelvis && [0,1].some(i=>Math.abs(route[i]-pelvis[i])>.002)) return {frame,lane:"pose:pelvis:p",
        message:"第 "+frame+" 帧的路点和胯指定了两个站位。请移动其中一个，使它们对齐。"};
      const missing=missingStand(p,frame,values);
      if (missing) return {frame,lane:"route",stand:true,
        message:"第 "+frame+" 帧的"+missing.map(l=>P.parts[l.split(":")[1]]).join("、")+"已摆好，请指定角色站位。"};
    }
    return null;
  }
  function showInputIssue(issue) {
    if (mode!=="plan") switchMode("plan");
    validateInputs=true;
    if (issue.frame) planFrame=issue.frame;
    if (issue.kind==="text") openText(P.textAt(plan,issue.frame).id);
    else if (issue.kind==="model") {
      if (!$("requestPanel").open) $("generationSettings").click();
      if (!$("model").disabled) $("model").focus({preventScroll:true});
    } else if (issue.kind==="duration") durationField.focus({preventScroll:true});
    else if (issue.lane) {
      clearPlanSelection(); chooseLane(issue.lane);
      if (issue.stand) routeDraw=false;
      if (issue.stand || issue.lane.startsWith("pose:")) poseExpanded=true;
      render();
    }
    say(issue.message);
  }
  function checkPlan() {
    stop();
    if (mode==="plan" && !commitDuration()) { durationField.focus({preventScroll:true}); return false; }
    if (editingText) document.activeElement?.blur();
    const issue=inputIssue(plan,(p,f)=>scene ? scene.author.sample(p,f).issues : deps.workflow.authorPoseIssues(p,f));
    if (issue) { showInputIssue(issue); return false; }
    validateInputs=false;
    return true;
  }
  const makeRequest = () => deps.workflow.authorRequest(plan);
  const submission = record => ({input:Records.generationInput(record,P), plan:record.plan});
  function generate() {
    if (!checkPlan()) return;
    const record = makeRequest();
    const submittedPlan = plan;

    db.jobs.push(record);
    if (!persist()) {
      db.jobs.pop();
      plan = submittedPlan;
      db.plan = submittedPlan;
      return;
    }
    autoOpenResult = record.id;
    void sendRequest(record.id);
  }
  function playback() {
    if (playing) {
      stop();
      render();
      return;
    }
    if (mode === "take" && !take) return;
    if (mode === "plan") clearPlanSelection();
    else takeRange = null;
    playing = true;
    playStart = performance.now();
    playOrigin = currentFrame() - 1;
    $("play").replaceChildren(icon("pause"));
    $("play").setAttribute("aria-label", "暂停");
    context();
    scopeContext();
    function tick(now) {
      if (!playing) return;
      const n = ((playOrigin + Math.floor(((now - playStart) * P.fps) / 1000)) % duration()) + 1;
      if (n !== currentFrame()) {
        if (mode === "plan") planFrame = n;
        else takeFrame = n;
        if (mode === "plan" && tool === "pose") {
          for (const mark of $("rows").querySelectorAll(".poseKey"))
            mark.classList.toggle("selected", Number(mark.dataset.poseFrame) === n);
        }
        showPlayhead(n);
        scopeContext();
        scene?.invalidate();
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    scene?.invalidate();
  }
  function jump(next) {
    stop();
    const target = mode === "plan" ? plan : showGoals ? reviewPlan() : null;
    const marks =
      target
        ? [
            1,
            duration(),
            ...target.text.map((k) => k.f),
            ...Object.values(target.tracks).flatMap((t) =>
              t.keys.flatMap((k) => (k.end ? [k.f, k.end] : [k.f])),
            ),
          ]
        : [1, duration()];
    marks.sort((a, b) => a - b);
    setFrame(
      next
        ? marks.find((f) => f > currentFrame()) || duration()
        : marks.findLast((f) => f < currentFrame()) || 1,
    );
  }
  function settingsUI() {
    const s = plan.settings;
    $("takeCount").value = s.count;
    $("seed").value = s.seed;
    $("fixedSeed").checked = s.fixed;
    $("steps").value = s.steps;
    $("guidance").value = s.guidance;
    $("constraintRow").hidden = !Object.keys(plan.tracks).some(
      (lane) => !lane.startsWith("object:") && P.keys(plan, lane).length,
    );
    $("constraintGuidance").value = s.constraintGuidance ?? 2;
    $("transitionRow").hidden = plan.text.length < 2;
    $("transition").max = P.maxTransition(plan);
    $("transition").value = Math.min(s.transition ?? 5, P.maxTransition(plan));
  }
  function modeLabel() {
    if (mode === "plan") return stored ? "编排 · 工作流草稿" : "编排 · 尚未保存";
    return finish.draft() ? "修改动作" : "动作库";
  }
  function render() {
    refreshMessage();
    destination.hidden = mode !== "plan";
    if (!destination.hidden) {
      const project = plan.project || "";
      if (projectSelect.value !== project || projectSelect.length !== deps.workflow.projects().length + 2)
        library.projectOptions(projectSelect, project, false);
      projectName.textContent = project || "未归入项目";
      destination.title = "编排和新动作保存到 · " + projectName.textContent;
    }
    library.show(mode === "take" && shelfOpen);
    $("libraryMode").hidden = mode !== "take";
    $("goalReadout").hidden = !(mode === "take" && showGoals && reviewPlan());
    $("workPage").dataset.mode = mode;
    $("workPage").dataset.empty = String(mode === "take" && !take && !comparison.hasGroup());
    $("resultTools").hidden = mode !== "take";
    const host = mode === "take" ? $("resultTools") : $("view");
    if ($("contextBar").parentElement !== host) host.append($("contextBar"));
    $("viewMode").textContent =
      mode === "plan" ? "编排视窗" : finish.draft() ? "正在修改" : nativeMotion ? "回放来源" : "回放角色";
    $("character").hidden = mode !== "plan";
    const roleHost=compactView.matches && mode==="take" ? $("compactRole") : $("viewMode").parentElement;
    if($("reviewCharacter").parentElement!==roleHost)roleHost.append($("reviewCharacter"));
    $("reviewCharacter").hidden = mode!=="take" || !take || Boolean(nativeMotion);
    $("reviewCharacter").disabled = Boolean(finish.draft());
    $("actorName").hidden = mode==="plan" || !nativeMotion;
    $("actorName").textContent = mode === "take" && take && nativeMotion ? "Kimodo 原片" : characterName;
    $("viewState").textContent = !scene
      ? "正在载入角色…"
      : mode === "plan"
        ? overlay
          ? "编排 + 只读参考"
          : "第 " + planFrame + " 帧 · 编排"
        : take
          ? (finish.draft()
              ? finish.draft().original
                ? "原动作"
                : "修改预览"
              : "当前动作") +
            " · " +
            (nativeMotion ? "Kimodo 原片" : versionName(variant))
          : "";
    $("planMode").setAttribute("aria-pressed", mode === "plan");
    $("takeMode").setAttribute("aria-pressed", mode === "take");
    refreshRunStatus();
    $("toolTabs").hidden = mode !== "plan";
    for (const b of $("toolTabs").children) b.setAttribute("aria-pressed", tool === b.dataset.tool);
    $("takeTabs").hidden = mode !== "take";
    renderTakeChoices();
    comparison.panel();
    resultMessage();
    $("overlayBadge").hidden = mode !== "plan" || !overlay;
    if (overlay)
      $("overlayBadge").textContent = "参考 · " + overlay.name + " " + overlay.variant + "　×";
    $("overlayBadge").title = "移除只读叠加";
    $("takeGuides").hidden = mode !== "take" || !take;
    $("showBody").parentElement.hidden = $("showRoot").parentElement.hidden = wantsNative;
    $("roleSurface").hidden = mode==="take" && wantsNative;
    $("sequenceName").textContent =
      mode === "plan"
        ? plan.name === "未命名编排"
          ? "时间线"
          : plan.name
        : finish.draft()
          ? "修改时间线"
          : "动作时间线";
    $("frame").max = duration();
    $("lastFrame").textContent = duration();
    const playbackTime = mode === "take";
    $("durationControl").hidden = playbackTime;
    $("clipDuration").hidden = !playbackTime;
    $("durationLabel").textContent = playbackTime ? "成片时长" : "总时长";
    if (playbackTime) {
      if (durationDraft) resetDuration();
      $("clipDuration").textContent = take ? secondsText(duration()) + " 秒" : "—";
    } else if (!durationDraft) durationField.value = secondsText(plan.frames);
    const selected = selectedKey();
    $("deleteKey").disabled = !(mode === "take" ? finish.draft()?.selected : selected);
    $("deleteKey").title =
      mode === "take"
        ? "删除选中的局部修改"
        : selected
          ? "删除第 " + selected.f + " 帧的" + (selection.group ? "姿势…" : laneTitle(selection.lane))
          : "先选择时间线上的关键帧";
    $("deleteKey").setAttribute(
      "aria-label",
      mode === "take" ? "删除选中的局部修改" : "删除选中的关键帧",
    );
    for (const [id, label] of [
      ["prev", mode === "plan" || showGoals && reviewPlan() ? "上一个关键帧" : "跳到第一帧"],
      ["next", mode === "plan" || showGoals && reviewPlan() ? "下一个关键帧" : "跳到最后一帧"],
    ]) {
      $(id).title = label;
      $(id).setAttribute("aria-label", label);
    }
    $("undo").disabled = !(mode === "plan" ? undoStack.length : finish.draft()?.back.length);
    $("redo").disabled = !(mode === "plan" ? redoStack.length : finish.draft()?.forward.length);
    $("footerMode").textContent = modeLabel();
    $("play").disabled = mode === "take" && !take;
    const draft = finish.draft(), already = take?.starred;
    $("generate").hidden = mode !== "plan";
    $("generationSettings").hidden = mode !== "plan";
    const saveLabel =
      mode === "plan" ? "保存编排" : draft ? "保存新版本" : already ? "已收藏" : "收藏动作";
    $("store").classList.toggle("primary", Boolean(draft));
    $("store").classList.toggle("saved", Boolean(already && !draft));
    $("store").hidden = mode === "take" && !take;
    $("newPlan").hidden = mode !== "plan";
    $("store").querySelector("span").textContent = saveLabel;
    $("store").setAttribute("aria-label", saveLabel);
    $("store").title = saveLabel;
    $("store").disabled =
      !scene || (mode === "take" && (!take || (draft && !draft.edits.length)));
    const busy = Boolean(autoOpenResult && db.jobs.some(job => job.id === autoOpenResult && !job.error));
    $("generate").disabled = !scene || busy;
    $("generate").querySelector("span").textContent = busy ? "正在生成…" : "生成动作";
    $("export").hidden = mode !== "take" || !take || Boolean(finish.draft()) || Boolean(nativeMotion);
    const exportLabel=take ? "导出 "+take.name+" · "+characterName+" · "+variant : "导出 FBX";
    $("export").title=exportLabel;
    $("export").setAttribute("aria-label",exportLabel);
    $("export").textContent=compactView.matches && take ? "导出 "+variant : exportLabel;
    $("prev").disabled =
      $("next").disabled =
        mode === "take" && !take;
    $("home").disabled=$("display").disabled=mode==="take" && !take && !comparison.hasGroup();
    rows();
    scene?.draw();
    context();
    scopeContext();
    placementUI();
    if ($("requestPanel").open) settingsUI();
  }
  function goToMode(next) {
    if (next === "plan" && deps.workflow.returnToAuthor()) return;
    switchMode(next);
  }
  $("planMode").onclick = () => goToMode("plan");
  $("takeMode").onclick = () => {
    const latest = latestRun();
    const newest=deps.workflow.allRecords(db.records).filter(r=>r.type==="生成记录").sort((a,b)=>b.createdAt-a.createdAt)[0];
    if(mode!=="take" && newest && (!latest || newest.createdAt>latest.createdAt) && deps.workflow.openRecord(newest,Records.candidates(newest)[0]))return;
    if (!finish.draft() && latest && latest.id !== seenRun && (mode !== "take" || !take))
      openLatestRequest();
    else goToMode("take");
  };
  $("toolTabs").onclick = (e) => {
    const b = e.target.closest("[data-tool]");
    if (b) setTool(b.dataset.tool);
  };
  $("overlayBadge").onclick = () => {
    overlay = null;
    render();
  };
  for (const [id, key] of [
    ["takeCount", "count"],
    ["seed", "seed"],
    ["steps", "steps"],
    ["guidance", "guidance"],
    ["constraintGuidance", "constraintGuidance"],
    ["transition", "transition"],
  ])
    $(id).onchange = (e) => {
      const el = e.target;
      if (el.value !== "" && el.checkValidity())
        edit((p) => {
          p.settings[key] = Number(el.value);
        });
      settingsUI();
    };
  $("fixedSeed").onchange = (e) => {
    edit((p) => {
      p.settings.fixed = e.target.checked;
    });
    settingsUI();
  };
  const runStatus = button("", openLatestRequest, { cls: "runStatus" });
  runStatus.id = "runStatus";
  runStatus.hidden = true;
  $("footerMode").before(runStatus);
  let seenRun = null;
  function latestRun() {
    return [...db.jobs, ...db.records.filter((r) => r.type === "生成记录" && r.sampling)].reduce(
      (last, r) => (!last || r.createdAt > last.createdAt ? r : last),
      null,
    );
  }
  function refreshRunStatus() {
    const run = latestRun();
    runStatus.hidden =
      !run || run.id === seenRun || (mode === "take" && (waitingId === run.id || take?.batch === run.id || take?.recipe?.base?.startsWith(run.id+"/")));
    if (!run) return;
    runStatus.textContent =
      run.type === "生成记录" ? "查看新动作" : run.error ? "生成未完成" : "查看生成进度";
    runStatus.classList.toggle("failed", Boolean(run.error));
  }
  function openLatestRequest() {
    const run = latestRun();
    if (!run) return;
    library.latest(run.id);
    if (run.type === "生成记录") {
      const peers = Records.candidates(run);
      seenRun = run.id;
      openSample(peers[0], false, 1, null, peers);
    } else showJob(run);
  }
  function showJob(job) {
    if($("displayPanel").matches(":popover-open"))setDisplayMenu(false);
    stop();
    comparison.reset();
    nativeLoad++; nativeMotion=null;
    waitingId = job.id;
    take = null;
    takePeers = [];
    takeRange = null;
    showReference = false;
    mode = "take";
    takeFrame = 1;
    render();
  }
  function paintProgress(p) {
    const title = $("generationStage"), meter = $("generationMeter");
    if (!title || !meter) return;
    const stages = {queued:"已排队，等待执行", executing:"正在执行导演台", prepare:"正在准备模型",
      text:"正在读取动作描述", sample:"正在生成动作", bake:"正在制作角色预览"};
    const name = p?.stage === "sample" && p.done === p.total ? "采样完成，正在整理结果" : stages[p?.stage] || "正在提交编排";
    if (title.textContent !== name) title.textContent = name;
    const step = p?.stage === "sample" ? 1 : p?.stage === "bake" ? 2 : 0;
    const phases = $("generationPhases");
    for (const [i, phase] of Array.from(phases.children).entries()) {
      phase.dataset.state = i === step ? "current" : i < step ? "done" : "pending";
    }
    const count = $("generationCount");
    count.textContent = p?.total ? p.done + " / " + p.total + (p.stage === "sample" ? " 步" : " 条") : "";
    if (p?.total) {meter.max=p.total; meter.value=p.done;}
    else meter.removeAttribute("value");
  }
  function resultMessage() {
    const box = $("resultMessage");
    box.hidden = mode !== "take" || Boolean(take) || comparison.hasGroup();
    if (box.hidden) {box.removeAttribute("data-job"); return;}
    const job = db.jobs.find(j => j.id===waitingId);
    const waiting = job && !job.error && (inFlight.has(job.id) || job.submitted);
    if (waiting && box.dataset.job===job.id) return;
    box.replaceChildren();
    delete box.dataset.job;
    if (waiting) {
      box.dataset.job=job.id;
      const card=node("div","generationCard");
      const motion=node("div","generationWave");motion.setAttribute("aria-hidden","true");
      for(let i=0;i<7;i++){const bar=node("i");bar.style.setProperty("--i",i);motion.append(bar);}
      const status=node("h2");status.id="generationStage";status.setAttribute("role","status");
      const count=node("span");count.id="generationCount";
      const phases=node("div","generationPhases");phases.id="generationPhases";phases.setAttribute("aria-hidden","true");
      for (const text of ["准备","生成动作","角色预览"]) phases.append(node("span","",text));
      const meter=node("progress");meter.id="generationMeter";meter.setAttribute("aria-labelledby","generationStage generationCount");
      const description=node("p","",job.name);
      description.title=job.name;
      const meta=[job.plan?.frames && (job.plan.frames/P.fps)+" 秒",job.sampling.num_samples+" 条候选"].filter(Boolean);
      const row=node("div","generationReadout");row.append(node("small","generationMeta",meta.join(" · ")),count);
      card.append(motion,status,description,phases,row,meter);
      box.append(card);
      paintProgress(deps.workflow.progress(job.id));
      return;
    }
    const title = !job ? "还没有动作结果" : job.error ? "这次生成未完成" : "上次生成尚未完成";
    box.append(icon(job ? "undo" : "film"), node("strong", "", title));
    if (job) {
      box.append(node("span", "", job.name));
      if (job.inputError) {
        box.append(button("回到编排调整", () => {
          goToMode("plan");
          const frame = job.error?.match(/第\s*(\d+)\s*帧/);
          if (frame) setFrame(Number(frame[1]));
          checkPlan();
        }, {cls:"primary", icon:"back"}));
      } else box.append(
          button(job.error ? "再试一次" : "继续生成", () => sendRequest(job.id), {
            icon: "play",
            cls: "primary",
          }),
        );
      if (job.error) {
        const details = node("details");
        details.append(node("summary", "", "查看失败原因"), node("p", "", job.error));
        box.append(details);
      }
    }
    else box.append(button("回到编排", () => goToMode("plan"), { icon: "back" }));
  }
  function updateRequest(id, patch) {
    const j = db.jobs.find((r) => r.id === id);
    if (!j) return false;
    const jobs = db.jobs,
      records = db.records,
      next = { ...j, ...patch };
    if (next.type === "生成记录") {
      db.jobs = jobs.filter((r) => r !== j);
      db.records = [...records, next];
    } else db.jobs = jobs.map((r) => (r === j ? next : r));
    if (!persist()) {
      db.jobs = jobs;
      db.records = records;
      return false;
    }
    library.refresh();
    const follow = autoOpenResult === id && mode === "plan";
    if (follow || waitingId === id && mode === "take") {
      if (next.type === "生成记录") {
        const peers = Records.candidates(next);
        seenRun = id;
        autoOpenResult = null;
        library.latest(next.id);
        openSample(peers[0], false, 1, null, peers);
      } else if (follow && next.error) { autoOpenResult = null; showJob(next); }
      else render();
    }
    refreshRunStatus();
    return true;
  }
  const inFlight = new Set();
  deps.workflow.attach({
    say,
    clearMessage() { messageScope = undefined; refreshMessage(); },
    frame: () => planFrame,
    selection:()=>take && {id:take.id,base:take.recipe?.base ?? take.id,bones:take.recipe?.changes?.map(c=>c.bone),variant,frame:takeFrame,native:wantsNative,visible:comparison.visible(),camera:scene.camera(),shelf:shelfOpen},

    build(showIssues,reviewingOtherRole) {
      if (!reviewingOtherRole && showIssues && !checkPlan()) throw Error($("status").textContent);
      const record=makeRequest();
      if (reviewingOtherRole) {
        const issue=inputIssue(record.plan,deps.workflow.authorPoseIssues);
        if (issue) {
          if (showIssues) deps.workflow.returnToAuthor({issue});
          throw Error(issue.message);
        }
      }
      return submission(record);
    },
    queued(request, snapshot) {
      if (!Records.queue(db, request, snapshot)) return;
      persist();
      if (mode==="plan" && !waitingId && request.sampling) showJob(db.jobs.find(j=>j.id===request.id));
      refreshRunStatus();
    },
    failed(id, error) { updateRequest(id, {submitted:false, error}); },
    external(request, snapshot, media) {
      this.queued(request, snapshot);
      const record=db.jobs.find(r=>r.id===request.id);
      if (record) updateRequest(record.id,{type:"生成记录", takes:Records.resultTakes(record,media),error:null});
    },
    updateProgress(progress) {
      if(waitingId===progress.id && mode==="take") paintProgress(progress);
    },
    refreshLibrary() { library.refresh(); },
    accepted(seed) {
      if (!plan.settings.fixed && plan.settings.seed === seed) {
        plan = {...plan, settings: {...plan.settings, seed: P.randomSeed(seed)}};
        persist(); settingsUI();
      }
    }
  });
  $("export").onclick = async () => {
    if (!take || finish.draft() || nativeMotion) return;
    const button = $("export");
    const source = statusScope();
    button.disabled = true;
    try {
      const file = await deps.generation.export(take, variant);
      if (source !== statusScope()) return;
      say("已导出至 output/" + file.path + "　");
      const link = node("a", "", "下载 FBX");
      link.href = file.url; link.download = file.name;
      $("status").append(link);
    }
    catch (error) { if (source === statusScope()) say(error.message); }
    finally { button.disabled = false; }
  };
  async function sendRequest(id) {
    const rec = db.jobs.find((r) => r.id === id);
    if (!rec || inFlight.has(id)) return;
    inFlight.add(id);
    showJob(rec);
    if (!updateRequest(id, { submitted: true, error: null })) {
      inFlight.delete(id);
      return;
    }
    try {
      await deps.generation.submit(submission(rec));
    } catch (e) {
      updateRequest(id, { error: e.message || "生成未完成。", inputError: Boolean(e.inputError) });
    } finally {
      inFlight.delete(id);
      library.refresh();
    }
  }
  refreshRunStatus();
  $("generate").querySelector("span").textContent = "生成动作";
  $("generate").onclick = generate;
  $("generationSettings").onclick = () => {
    settingsUI();
    $("settingsNote").textContent = "设置随编排保存";
    $("settingsPanel").querySelector("details").open = false;
    $("requestPanel").showModal();
  };
  $("closeRequest").onclick = $("doneSettings").onclick = () => $("requestPanel").close();
  const displayMenu=$("displayPanel"), displayButton=$("display");
  displayMenu.popover="manual";
  function placeDisplayMenu() {
    if(displayMenu.hidden)return;
    const rect=displayButton.getBoundingClientRect();
    const below=innerHeight-rect.bottom-8, above=rect.top-8;
    const down=below>=displayMenu.scrollHeight || below>=above;
    displayMenu.style.maxHeight=Math.max(48,down?below:above)+"px";
    displayMenu.style.left=Math.max(4,Math.min(innerWidth-displayMenu.offsetWidth-4,rect.right-displayMenu.offsetWidth))+"px";
    displayMenu.style.top=(down ? rect.bottom+3 : rect.top-displayMenu.offsetHeight-3)+"px";
  }
  function setDisplayMenu(open,focus=false) {
    displayButton.setAttribute("aria-expanded",String(open));
    if(open) {
      displayMenu.hidden=false;
      displayMenu.showPopover();
      placeDisplayMenu();
    } else {
      if(displayMenu.matches(":popover-open"))displayMenu.hidePopover();
      displayMenu.hidden=true;
      if(focus)displayButton.focus({preventScroll:true});
    }
  }
  displayButton.onclick=()=>setDisplayMenu(displayMenu.hidden);
  document.querySelectorAll("[data-close]").forEach(b=>{
    b.onclick=()=>{
      if(b.dataset.close==="displayPanel")setDisplayMenu(false,true);
      else $(b.dataset.close).hidden=true;
    };
  });
  window.addEventListener("resize",placeDisplayMenu);
  document.addEventListener("pointerdown",e=>{
    if(!keyMenu.contains(e.target))keyMenu.hidden=true;
    if(!displayMenu.hidden && !displayMenu.contains(e.target) && !displayButton.contains(e.target))setDisplayMenu(false);
  });
  for (const [id, key] of [
    ["showGrid", "grid"],
    ["showOrigin", "origin"],
    ["showBody", "body"],
    ["showRoot", "root"],
    ["showPath", "path"],
  ]) {
    $(id).checked = db.guides[key];
    $(id).onchange = (e) => {
      db.guides[key] = e.target.checked;
      persist();
      scene?.invalidate();
    };
  }
  $("skin").value = db.guides.skin;
  $("skin").onchange = (e) => {
    db.guides.skin = e.target.value;
    persist();
    scene?.invalidate();
  };
  $("home").onclick = () => { scene?.home(); setDisplayMenu(false,true); };
  const fullButton=$("fullscreen");
  fullButton.hidden=!document.fullscreenEnabled;
  fullButton.onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { say("浏览器未能切换全屏。"); }
  };
  document.addEventListener("fullscreenchange",()=>{
    const on=Boolean(document.fullscreenElement);
    fullButton.title=on?"退出全屏":"全屏";
    fullButton.setAttribute("aria-label",fullButton.title);
    fullButton.setAttribute("aria-pressed",String(on));
    scene?.invalidate();
  });
  $("play").onclick = playback;
  $("play").setAttribute("aria-label", "播放");
  $("next").onclick = () => jump(true);
  $("prev").onclick = () => jump(false);
  const frameField = $("frame");
  frameField.onfocus = () => {
    frameDraft = true;
    if (playing) {
      stop();
      render();
    }
    frameField.select();
  };
  frameField.oninput = () => { frameDraft = true; };
  function commitFrame() {
    const value = frameField.valueAsNumber;
    frameDraft = false;
    if (Number.isFinite(value) && value !== currentFrame()) {
      stop();
      setFrame(value);
    } else showPlayhead(currentFrame());
  }
  frameField.onchange = commitFrame;
  frameField.onblur = () => { if (frameDraft) commitFrame(); };
  frameField.onkeydown = e => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      frameDraft = false;
      showPlayhead(currentFrame());
    }
    frameField.blur();
  };
  function secondsText(frames) {
    return String(Number((frames / P.fps).toFixed(2)));
  }
  function resetDuration() {
    if (durationField.hasAttribute("aria-invalid")) say("已保留 " + secondsText(plan.frames) + " 秒。");
    durationDraft = false;
    durationField.removeAttribute("aria-invalid");
    durationField.removeAttribute("aria-describedby");
    durationNotice.close({restoreFocus:false});
    durationField.value = secondsText(plan.frames);
  }
  function durationError(reason, advice, locate) {
    const button = $("locateDurationKey");
    button.hidden = !locate;
    button.textContent = locate?.label || "";
    button.onclick = locate ? () => {resetDuration(); locate.go();} : null;
    $("durationReason").textContent = reason;
    $("durationAdvice").textContent = advice;
    say(reason + "。" + advice);
    $("cancelDuration").textContent = "保留 " + secondsText(plan.frames) + " 秒";
    durationField.setAttribute("aria-invalid","true");
    durationField.setAttribute("aria-describedby","durationReason durationAdvice");
    durationNotice.open();
    return false;
  }
  function commitDuration() {
    if (!durationDraft || mode !== "plan") return true;
    const value = durationField.valueAsNumber, frames = Math.round(value * P.fps);
    if (!Number.isFinite(value) || value < Number(durationField.min) || value > Number(durationField.max))
      return durationError("请输入 0.5 至 30 秒", "当前编排为 " + plan.frames + " 帧。");
    if (frames < plan.frames) {
      const clip = plan.text.at(-1);
      let last = {frame:clip.f, label:"动作片段开始于", go:() => {setFrame(clip.f); openText(clip.id);}};
      for (const [lane, track] of Object.entries(plan.tracks)) {
        for (const k of track.keys) {
          const end = k.end || k.f;
          if (end > last.frame) last = {frame:end, label:laneTitle(lane) + (end > k.f ? "保持到" : "关键帧位于"),
            go:() => {focusKey(lane,k,true); planFrame=end; render();}};
        }
      }
      if (last.frame > frames) {
        return durationError(value + " 秒只到第 " + frames + " 帧",
          last.label + "第 " + last.frame + " 帧。保留它至少需要 " + secondsText(last.frame) + " 秒。",
          {label:"定位第 " + last.frame + " 帧", go:last.go});
      }
    }
    if (frames !== plan.frames) edit(p => {p.frames=frames;}, "总时长已改为 " + secondsText(frames) + " 秒，共 " + frames + " 帧。");
    planFrame = Math.min(planFrame, plan.frames);
    resetDuration();
    render();
    return true;
  }
  durationField.onfocus = () => {stop(); durationField.select();};
  durationField.oninput = () => {
    durationDraft = true;
    durationField.removeAttribute("aria-invalid");
    durationField.removeAttribute("aria-describedby");
    durationNotice.close({restoreFocus:false});
  };
  durationField.onblur = commitDuration;
  durationField.onkeydown = e => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") resetDuration();
    else if (!commitDuration()) return;
    durationField.select();
  };
  $("cancelDuration").onclick = () => {resetDuration(); durationField.focus({preventScroll:true});};
  function setZoom(v) {
    zoom = P.clamp(v, 1, 6);
    $("zoom").value = zoom;
    rows();
    const sc = $("seqScroll");
    sc.scrollLeft = Math.max(
      0,
      $("needle").getBoundingClientRect().left -
        sc.getBoundingClientRect().left +
        sc.scrollLeft -
        sc.clientWidth * 0.55,
    );
  }
  $("zoom").oninput = (e) => setZoom(+e.target.value);
  $("fit").onclick = () => setZoom(1);
  $("seqScroll").addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        setZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
      }
    },
    { passive: false },
  );
  $("deleteKey").onclick = deleteKey;
  $("undo").onclick = () => undo();
  $("redo").onclick = () => undo(true);
  $("libraryMode").onclick=()=>{shelfOpen=!shelfOpen; render();};
  $("newPlan").onclick = () => {
    restore(P.blank());
    say("已新建空编排，可撤销回到上一份。");
  };
  $("store").onclick = () => {
    if (finish.draft()) finish.saveVersion();
    else saveAsset();
    render();
  };
  document.addEventListener("keydown", (e) => {
    if (e.isComposing || $("requestPanel").open) return;
    const field = e.target.closest("input,select,textarea,[contenteditable]");
    if (e.key === "Escape") {
      e.preventDefault();
      if (!displayMenu.hidden) {setDisplayMenu(false,true);return;}
      if (!keyMenu.hidden) {
        keyMenu.hidden = true;
        sheet.focus({ preventScroll: true });
        return;
      }
      if (e.target.closest(".precisionChip")) {
        context();
        $("view").focus({ preventScroll: true });
        return;
      }
      if (pendingPose) {
        pendingPose = null;
        placementUI();
        return;
      }
      if (mode === "take") {
        drag = null;
        takeRange = null;
        render();
        return;
      }
      if (drag) {
        cancelTimelineDrag();
      }
      if (!editingText) {
        cancel();
        pickingGrip = false;
        context();
      }
      return;
    }
    if (field || e.target.closest(".promptInput")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo(e.shiftKey);
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (mode === "plan" && ["w", "e"].includes(e.key.toLowerCase())) {
      const option = $("transformTools").querySelector(
        '[data-transform="' + (e.key.toLowerCase() === "w" ? "move" : "rotate") + '"]',
      );
      if (option) {
        e.preventDefault();
        option.click();
      }
      return;
    }
    if (mode === "plan" && scene && target() && /^[0-9+.-]$/.test(e.key)) {
      e.preventDefault();
      const input = $("axisValue" + axis);
      if (input) {
        input.focus({ preventScroll: true });
        input.value = e.key;
        input.dispatchEvent(new Event("input"));
        input.setSelectionRange(input.value.length, input.value.length);
      }
      return;
    }
    if (e.code === "Space" && !e.repeat && (!e.target.closest("button") || e.target === $("play"))) {
      e.preventDefault();
      playback();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && (selectedKey() || finish.draft()?.selected)) {
      e.preventDefault();
      deleteKey();
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      stop();
      setFrame(currentFrame() + (e.key === "ArrowRight" ? 1 : -1));
    }
  });
  render();
  try {
    scene = await window.createKimodoViewport(deps, pack, {
      state,
      target,
      pick,
      change,
      bend,
      cancel,
      axis: axisPick,
      afterDraw, chooseCandidate: id=>comparison.select(id),
      manageCandidate: trigger=>{
        if(take) library.manage(take,db.records.find(r=>r.id===take.batch)||take,trigger);
      },
      stop,
    });
    for (const record of db.records)
      for (const media of Records.candidates(record)) {
        if (media.recipe) scene.playback.register(media.id, media.recipe);
        if (media.parent?.recipe) scene.playback.register(media.parent.id, media.parent.recipe);
      }
    if (!scene.joints.includes(part)) part = scopes.find((n) => scene.joints.includes(n)) || "body";
    if (!scene.joints.includes(joint)) joint = scene.joints[0];
    scene.draw();
    $("view").dataset.ready = "true";
    render();
    const placement=deps.workflow.takePlacement();
    if (placement?.poseId) {
      const asset=deps.workflow.allRecords(db.records).find(record=>record.id===placement.poseId);
      if (asset) await stagePose(asset);
      else say("这份姿势已经从动作库移除。");
    } else if (placement?.issue) showInputIssue(placement.issue);
    else if (placement?.capture) applyCapture(placement.capture);
    else if (placement?.overlay) {
      try {
        scene.playback.setReferenceMedia(placement.media);
        if (placement.recipe && !scene.playback.register(placement.overlay.id,placement.recipe))
          throw Error("当前角色无法播放这份修改版参考。");
        await scene.playback.load(placement.overlay.id);
        overlay=placement.overlay; render(); say("已叠加只读参考。");
      } catch(error) {say(error.message);}
    }
    else if (deps.workflow.libraryOpen) {
      const view=deps.workflow.review, item=view && currentRecord(view.id);
      shelfOpen = view?.shelf ?? true;
      if (item && view.restore) restore(item.plan);
      else if (item) {
        resumeView=view;
        openSample(item,true,view.frame,view.variant);
      } else if (latestRun()) openLatestRequest();
      else switchMode("take");
    } else say("编排随 ComfyUI 工作流保存");
    let width = 0;
    new ResizeObserver((entries) => {
      scene.invalidate();
      const w = Math.round(entries[0].contentRect.width);
      if (w !== width) {
        width = w;
        rows();
      }
    }).observe($("view"));
  } catch (e) {
    console.error(e);
    $("viewState").textContent = "三维视窗未能载入";
    say("角色载入失败 · " + e.message);
  }
};
