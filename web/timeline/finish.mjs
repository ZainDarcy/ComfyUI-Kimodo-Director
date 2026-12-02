/* 草稿属于一条候选的一个版本。时间选择、已写入的局部转角和原片分别保存。 */
window.createKimodoFinish = function ({
  P,
  node,
  button,
  select,
  num,
  labeled,
  scene,
  current,
  render,
  redraw,
  seek,
  stop,
  save,
  storedChanges, drafts, displayRole,
  say,
}) {
  const identity = [0, 0, 0, 1];
  let lastDraft = null,
    lastRevision = -1;
  function key() {
    const { take, variant } = current();
    return take ? displayRole + "/" + take.id + "/" + variant : "";
  }
  const draft = () => drafts.get(key());
  function begin() {
    const { take, f, range } = current();
    if (!take) return;
    stop();
    if (!draft())
      drafts.set(key(), {
        bone: "",
        from: range?.[0] ?? f,
        to: range?.[1] ?? f,
        selected: null,
        edits: [],
        original: false,
        rev: 0,
        back: [],
        forward: [],
        dragStart: null,
      });
    render();
  }
  const active = (d) => d.edits.find((e) => e.id === d.selected);
  function recipe(d) {
    const { take, variant } = current();
    return {
      base: take.recipe?.base ?? take.id,
      variant,
      changes: [
        ...(take.recipe?.changes || []),
        ...storedChanges(d.edits.map(({ bone, from, to, q }) => ({ bone, from, to, q }))),
      ],
    };
  }
  function media() {
    const d = draft(),
      { take } = current();
    if (!take || !d?.edits.length || d.original) return take?.id;
    const r = recipe(d),
      temp = "preview/" + r.base + "/" + r.variant;
    if (d !== lastDraft || d.rev !== lastRevision) {
      if (!scene().playback.register(temp, r)) throw Error("这份局部修改无法预览。");
      lastDraft = d;
      lastRevision = d.rev;
    }
    return temp;
  }
  function selectEdit(d, e) {
    d.selected = e?.id ?? null;
    if (e) {
      d.bone = e.bone;
      d.from = e.from;
      d.to = e.to;
    }
  }
  function pick(bone) {
    const d = draft();
    if (!d || !scene().joints.includes(bone)) return;
    stop();
    d.original = false;
    d.bone = bone;
    const f = current().f;
    const matching =
      d.edits.find((e) => e.bone === bone && e.from === d.from && e.to === d.to) ||
      d.edits.find((e) => e.bone === bone && e.from <= f && e.to >= f);
    selectEdit(d, matching);
    render();
  }
  // 在底片轨拖选只选择要工作的帧。只有编辑已选条目的起止字段才会改动原区间。
  function range(a, b, refresh = true) {
    const d = draft();
    if (!d) return;
    const last = current().frames;
    d.from = P.clamp(Math.min(a, b), 1, last);
    d.to = P.clamp(Math.max(a, b), d.from, last);
    selectEdit(
      d,
      d.edits.find((e) => e.bone === d.bone && e.from === d.from && e.to === d.to),
    );
    if (refresh) render();
  }
  function overlaps(d, lo, hi) {
    const other = d.edits.find(
      (e) => e.id !== d.selected && e.bone === d.bone && lo <= e.to && e.from <= hi,
    );
    if (other)
      say("这个关节在第 " + other.from + "–" + other.to + " 帧已有修改。点时间线上的色条可以调整它。");
    return Boolean(other);
  }
  function snapshot(d) {
    return { edits: P.copy(d.edits), selected: d.selected, bone: d.bone, from: d.from, to: d.to };
  }
  function remember(d, before) {
    d.back.push(before);
    if (d.back.length > 60) d.back.shift();
    d.forward = [];
  }
  function undo(redo = false) {
    const d = draft(),
      stack = redo ? d?.forward : d?.back;
    if (!stack?.length) return;
    stop();
    (redo ? d.back : d.forward).push(snapshot(d));
    Object.assign(d, stack.pop());
    d.rev++;
    d.dragStart = null;
    d.original = false;
    render();
  }
  function editableFrame() {
    const d = draft(), { f, playing } = current();
    return Boolean(d && !d.original && !playing && d.from <= f && f <= d.to);
  }
  function target() {
    const d = draft(),
      { variant, f } = current();
    if (!d?.bone || !editableFrame()) return null;
    const pose = scene().playback.jointTransform(media(), variant, f, d.bone),
      q = active(d)?.q || identity;
    return {
      finish: true,
      lane: "finish",
      bone: d.bone,
      f,
      tool: "rotate",
      p: pose.p,
      value: pose.q,
      baseQ: P.quatMul(pose.q, P.invQuat(q)),
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ].map((a) => P.rotate(a, pose.q)),
      visibleAxes: [0, 1, 2],
    };
  }
  function setRotation(d, q) {
    const e = active(d);
    if (Math.hypot(...q.slice(0, 3)) < 1e-6) {
      if (e) d.edits = d.edits.filter((item) => item !== e);
      d.selected = null;
    } else if (e) e.q = q;
    else {
      const item = { id: P.id(), bone: d.bone, from: d.from, to: d.to, q };
      d.edits.push(item);
      d.selected = item.id;
    }
    d.rev++;
  }
  function rotate(t, value, final) {
    const d = draft();
    if (!editableFrame() || t.f !== current().f || t.bone !== d.bone || overlaps(d, d.from, d.to)) return;
    d.dragStart ??= snapshot(d);
    setRotation(d, P.quatMul(P.invQuat(t.baseQ), value));
    if (final) {
      remember(d, d.dragStart);
      d.dragStart = null;
      render();
    } else redraw();
  }
  function cancelDrag() {
    const d = draft();
    if (!d?.dragStart) return;
    Object.assign(d, d.dragStart);
    d.dragStart = null;
    d.rev++;
    render();
  }
  function retime(from, to) {
    const d = draft(),
      e = active(d);
    if (e && overlaps(d, from, to)) {
      render();
      return;
    }
    if (e) {
      remember(d, snapshot(d));
      e.from = from;
      e.to = to;
      d.rev++;
    }
    d.from = from;
    d.to = to;
    stop();
    seek(P.clamp(current().f, from, to));
  }
  function remove() {
    const d = draft();
    if (!d || !active(d)) return;
    remember(d, snapshot(d));
    d.edits = d.edits.filter((e) => e.id !== d.selected);
    d.selected = null;
    d.rev++;
    render();
  }
  function saveVersion() {
    const d = draft(),
      { take, variant } = current();
    if (!d.edits.length) return;
    const bones = [...new Set(d.edits.map((e) => e.bone))],
      id = P.id();
    const entry = {
      id,
      name: take.name + " · " + (bones.length === 1 ? scene().jointLabels[bones[0]] : "局部") + "调整",
      createdAt: Date.now(),
      type: "样片",
      parent: { id: take.id, name: take.name, variant, recipe: take.recipe },
      variant,
      recipe: recipe(d),
      plan: take.plan,
      seed: take.seed,
    };
    const draftKey = key();
    if (save(entry)) drafts.delete(draftKey);
  }
  function controls(bar, precision) {
    const d = draft(),
      labels = scene().jointLabels;
    bar.append(select("修改关节", [["", "点角色上的关节"], ...Object.entries(labels)], d.bone, pick));
    const compare = button(
      d.original ? "返回修改" : "看原动作",
      () => {
        d.original = !d.original;
        render();
      },
      { pressed: d.original },
    );
    compare.title = d.original ? "在同一帧继续修改" : "在同一帧查看修改前的动作";
    compare.disabled = !d.edits.length;
    bar.append(
      compare,
      button(
        d.edits.length ? "放弃这次修改" : "取消修改",
        () => {
          drafts.delete(key());
          render();
        },
        d.edits.length ? { cls: "danger", icon: "trash" } : {},
      ),
    );
    if (!editableFrame()) {
      const { f, playing } = current();
      if (!playing && !d.original && (f < d.from || f > d.to)) {
        const nearest = P.clamp(f, d.from, d.to);
        bar.append(button("返回修改区间 · 第 " + nearest + " 帧", () => seek(nearest)));
      }
      return;
    }
    if (!d.bone) return;
    precision.hidden = false;
    precision.append(node("strong", "postTitle", labels[d.bone] + " · 局部旋转"));
    const form = node("form", "axisValues"),
      angles = scene().euler(active(d)?.q || identity);
    const fields = angles.map((angle, i) => {
      const cell = node("label", "axisCell"),
        input = node("input");
      cell.dataset.axis = i;
      input.type = "text";
      input.setAttribute("aria-label", "成品局部旋转 " + "XYZ"[i]);
      input.placeholder = String(+angle.toFixed(2));
      input.oninput = () => input.setCustomValidity("");
      cell.append(node("b", "", "XYZ"[i]), input, node("small", "", "°"));
      form.append(cell);
      return input;
    });
    const apply = node("button", "applyAxes", "✓");
    apply.type = "submit";
    apply.setAttribute("aria-label", "应用局部转角");
    form.append(apply);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (draft() !== d || !editableFrame()) return;
      if (!fields.some((x) => x.value.trim()) || overlaps(d, d.from, d.to)) return;
      for (const [i, input] of fields.entries()) {
        if (!input.value.trim()) continue;
        const n = scene().amount(input.value, "rotate");
        if (n === null) {
          input.setCustomValidity("请输入角度");
          input.reportValidity();
          return;
        }
        angles[i] = n;
      }
      remember(d, snapshot(d));
      setRotation(d, scene().rotationFromEuler(angles));
      stop();
      render();
    };
    precision.append(form);
  }
  function timeControls(bar) {
    const d = draft(),
      c = current();
    bar.append(
      node("strong", "", "修改范围"),
      labeled(
        "从",
        num("修改起帧", d.from, 1, d.to, (v) => retime(v, d.to)),
      ),
      labeled(
        "到",
        num("修改止帧", d.to, d.from, c.frames, (v) => retime(d.from, v)),
      ),
      node("span", "meta", d.bone ? scene().jointLabels[d.bone] + "及子骨骼" : "选择关节"),
    );
  }
  function tracks(row, place, visibleFrames) {
    const d = draft();
    if (!d) return;
    const lanes = new Map();
    for (const e of d.edits) {
      if (e.from > visibleFrames) continue;
      const name = scene().jointLabels[e.bone];
      if (!lanes.has(e.bone))
        lanes.set(
          e.bone,
          row("finish:" + e.bone, name, null, () => pick(e.bone)),
        );
      const b = button(
        "",
        () => {
          stop();
          d.original = false;
          selectEdit(d, e);
          seek(P.clamp(current().f, e.from, e.to));
        },
        {
          cls: "finishSpan",
          pressed: e.id === d.selected,
          title: name + "修改 · 第 " + e.from + "–" + e.to + " 帧",
        },
      );
      b.dataset.edit = e.id;
      place(b, e.from, Math.min(e.to, visibleFrames), visibleFrames);
      lanes.get(e.bone).append(b);
    }
  }
  return {
    begin,
    saveVersion,
    draft,
    media,
    editableFrame,
    target,
    range,
    pick,
    rotate,
    cancelDrag,
    undo,
    remove,
    controls,
    timeControls,
    tracks,
  };
};
