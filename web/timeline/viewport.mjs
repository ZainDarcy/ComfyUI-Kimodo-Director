/* 角色绑定、只读回放和编排使用各自的数据。 */
window.createKimodoPoseSpace = function(deps,rig) {
  const {Vector3:V, Matrix4:M, Group}=deps, P=window.KimodoPlan;
  const names=rig.bones, indices=new Map(names.map((n,i)=>[n,i]));
  const Quaternion = new Group().quaternion.constructor;
  const unit = rig.unit_cm / 100,
    quaternion = () => new Quaternion();
  const up = new V(...rig.up).normalize(),
    forward = new V(...rig.forward).projectOnPlane(up).normalize(),
    right = forward.clone().cross(up).normalize();
  const C = new M()
    .set(...forward.toArray(), 0, ...right.toArray(), 0, ...up.toArray(), 0, 0, 0, 0, 1)
    .premultiply(new M().makeScale(unit, unit, unit));
  const Cinv = C.clone().invert(),
    convert = (m, into, out) => into.clone().multiply(m).multiply(out);
  const intoPlan = (m) => convert(m, C, Cinv),
    intoRig = (m) => convert(m, Cinv, C);
  const at = (m) => new V().setFromMatrixPosition(m),
    rot = (m) => quaternion().setFromRotationMatrix(new M().extractRotation(m));
  const inverse = (m) => m.clone().invert(),
    T = (v) => new M().makeTranslation(...v);
  const restWorld = rig.bind_matrices.map((rows) => intoPlan(new M().set(...rows.flat())));
  const rootIndex = indices.get("root") ?? 0;
  function centerGround(world, origin) {
    const shift = T([-origin.x, -origin.y, 0]);
    return world.map((m) => m.clone().premultiply(shift));
  }
  const rest = centerGround(restWorld, at(restWorld[rootIndex]));
  // Infer a standing sole plane from this character's bind ground. Only the ankle is a model target.
  const bindGround = new V(...rig.scene_floor).dot(up) * unit;
  const ankleAboveGround = bone => at(rest[indices.get(bone)]).z - bindGround;
  const localFrom = (world, i) =>
    rig.parents[i] < 0 ? world[i].clone() : inverse(world[rig.parents[i]]).multiply(world[i]);
  const jointData = (m) => [...at(m).toArray(), ...rot(m).toArray()];
  function fullPose(world, placementMatrix) {
    const pose = world.map((m, i) =>
      jointData(rig.parents[i] < 0 && placementMatrix ? inverse(placementMatrix).multiply(m) : localFrom(world, i)),
    );
    if (!placementMatrix) {
      pose[rootIndex][0] = 0;
      pose[rootIndex][1] = 0;
    }
    return pose;
  }

  const author = window.createKimodoAuthorPose({
    V,
    M,
    P,
    rig,
    indices,
    rest,
    at,
    rot,
    localFrom,
    T,
    quaternion,
    fullPose,
  });
  return {indices,rootIndex,intoPlan,intoRig,centerGround,at,rot,fullPose,rest,author,quaternion,ankleAboveGround};
};
window.createKimodoViewport = async function (deps, pack, api) {
  const {
    Vector3: V,
    Matrix4: M,
    Group,
    Mesh,
    BufferGeometry,
    Float32BufferAttribute,
    Color,
    Stage,
    parseRig,
    createGizmo,
    projectHandleAxes,
  } = deps;
  const P = window.KimodoPlan,
    view = document.getElementById("view"),
    pane = document.getElementById("orbit");
  const template = await parseRig(pack.mesh);
  // 渲染和编排使用部位名，网格绑定仍使用角色文件自己的骨名。
  const source = pack.rig;
  const rig = source, names=rig.bones, count=names.length;
  const jointLabels = Object.fromEntries(source.poseControls.map(c=>[names[c.index],c.label]));
  const stride=count*12;
  const {indices,rootIndex,intoPlan,intoRig,centerGround,at,rot,fullPose,rest,author,quaternion,ankleAboveGround}=window.createKimodoPoseSpace(deps,rig);
  const playback = window.createKimodoPlayback(
    {
      M,
      rig,
      indices,
      rootIndex,
      stride,
      intoPlan,
      intoRig,
      centerGround,
      at,
      rot,
      fullPose,
      loadMedia: deps.generation.loadMedia,
      loadNative: deps.generation.loadNative,
      convertChanges:deps.generation.convertChanges,
    },
    pack.takes,
  );
  function writeWorld(world, target, offset) {
    for (let i = 0; i < count; i++) {
      const e = intoRig(world[i]).elements,
        j = offset + i * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) target[j + r * 4 + c] = e[c * 4 + r];
    }
  }
  const work = new Float32Array(stride * 2);
  writeWorld(rest, work, 0);
  writeWorld(rest, work, stride);
  const neutral = {
    number: 1,
    clips: { RM: { frames: 2, offset: 0 }, IP: { frames: 2, offset: 0 } },
    values: work,
  };
  let pending = false,
    lastDrawnPose = null;
  function invalidate() {
    if (!pending) {
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        draw();
      });
    }
  }
  const stage = new Stage(view, pane, invalidate);
  stage.attach({ template, rig, samples: [neutral] });
  stage.scene.background = new Color(0x273442);
  stage.grid.material.transparent = true;
  stage.grid.material.opacity = 0.5;
  const sceneForward = stage.rigForward.clone(),
    sceneUp = new V(0, 1, 0),
    sceneRight = sceneForward.clone().cross(sceneUp);
  const basis = [sceneForward, sceneRight, sceneUp],
    vec = (a) =>
      new V()
        .addScaledVector(basis[0], a[0])
        .addScaledVector(basis[1], a[1])
        .addScaledVector(basis[2], a[2]);
  const axesInPlan = (v) => basis.map((axis) => axis.dot(v));
  // 刻度与操纵器使用同一套轴。世界原点只有网格。
  stage.guides.directions = basis;
  const svg = document.getElementById("marks"),
    targets = document.getElementById("targets"),
    ns = "http://www.w3.org/2000/svg";
  const cam = stage.viewCamera.camera,
    degrees = Math.PI / 180;
  function project(v) {
    const p = v.clone().project(cam);
    return [((1 + p.x) * view.clientWidth) / 2, ((1 - p.y) * view.clientHeight) / 2, p.z];
  }
  let selectedOffset=null;
  function stagePoint(p) {
    const v=vec(p);
    return selectedOffset ? v.add(selectedOffset) : v;
  }
  const screen=p=>project(stagePoint(p));
  const nativeRigs=new Map();
  const unitBone = new BufferGeometry();
  const ring = [[1,.23,0],[0,.23,1],[-1,.23,0],[0,.23,-1]];
  const faces = ring.flatMap((a,i) => {
    const b = ring[(i+1)%4];
    return [[0,0,0], a, b, b, a, [0,1,0]].flat();
  });
  unitBone.setAttribute("position", new Float32BufferAttribute(faces,3));
  const boneStyle = new Mesh(unitBone).material;
  boneStyle.side = 2;
  const boneMaterials = [0xcbd6e3,0x83c8d7,0xe7b38e].map(color=>{
    const material = boneStyle.clone(); material.color.setHex(color); return material;
  });
  function nativeFrame(motion, frame, sample, color, active=true) {
    if (!motion) return;
    let nativeRig=nativeRigs.get(sample);
    if (!nativeRig) {
      nativeRig=new Group();nativeRigs.set(sample,nativeRig);stage.scene.add(nativeRig);
      motion.parents.forEach((parent,i) => {
        if (parent < 0) return;
        const name = motion.names[i].toLowerCase();
        const bone = new Mesh(unitBone, boneMaterials[name.includes("left") ? 1 : name.includes("right") ? 2 : 0]);
        bone.userData.joint = i;
        bone.userData.bodyMaterial = bone.material;
        nativeRig.add(bone);
      });

    }
    nativeRig.visible=true;
    if (color && !nativeRig.userData.tint) nativeRig.userData.tint = boneStyle.clone();
    if (color) {
      const tint=nativeRig.userData.tint;
      tint.color.set(color);
      tint.transparent=!active;
      tint.opacity=active ? 1 : .48;
      tint.depthWrite=active;
    }
    const points = motion.joints[Math.min(frame,motion.joints.length)-1], upAxis = new V(0,1,0);
    for (const bone of nativeRig.children) {
      bone.material = color ? nativeRig.userData.tint : bone.userData.bodyMaterial;
      const i = bone.userData.joint;
      bone.position.copy(vec(points[motion.parents[i]]));
      const direction = vec(points[i]).sub(bone.position), length = direction.length();
      bone.visible = length > 1e-6;
      if (!bone.visible) continue;
      bone.quaternion.setFromUnitVectors(upAxis, direction.normalize());
      const radius = Math.min(.048, length*.16);
      bone.scale.set(radius,length,radius);
    }
  }
  const dotElements = new Map();
  let visited = new Set(),
    shapes = [],
    direct = null;
  function el(tag, attrs) {
    const e = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }
  function poly(points, color, width = 2, dash = "") {
    shapes.push(
      el("polyline", {
        points: points.map((a) => screen(a).slice(0, 2).join(",")).join(" "),
        stroke: color,
        "stroke-width": width,
        "stroke-dasharray": dash,
        fill: "none",
        "stroke-linejoin": "round",
      }),
    );
  }
  function marker(point, color, radius) {
    const [cx,cy,z] = screen(point);
    if (z >= -1 && z <= 1) shapes.push(el("circle",{cx, cy, r:radius, fill:color, stroke:"#17202a", "stroke-width":1.5}));
  }
  function circle(center, r, color) {
    poly(
      Array.from({ length: 41 }, (_, i) => [
        center[0] + r * Math.cos((i * Math.PI) / 20),
        center[1] + r * Math.sin((i * Math.PI) / 20),
        center[2],
      ]),
      color,
      1.4,
    );
  }
  function dot(key, p, label, kind, meta, showLabel = false) {
    visited.add(key);
    let n = dotElements.get(key);
    if (!n) {
      n = document.createElement("button");
      n.type = "button";
      n.className = "point";
      n.dataset.point = key;
      n.append(document.createElement("i"), document.createElement("span"));
      targets.append(n);
      dotElements.set(key, n);
      n.onpointerdown = (e) => startDirect(e, n);
      n.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          api.pick(n.mark);
        }
      };
    }
    const [x, y, z] = screen(p);
    n.style.left = x + "px";
    n.style.top = y + "px";
    n.hidden = z < -1 || z > 1;
    n.className = "point " + kind + (showLabel ? " tagged" : "");
    n.title = label;
    n.setAttribute("aria-label", label);
    n.lastChild.textContent = label;
    n.mark = { ...meta, p };
  }
  function hitPlane(e, height) {
    const r = pane.getBoundingClientRect(),
      dir = new V(
        ((e.clientX - r.left) * 2) / r.width - 1,
        1 - ((e.clientY - r.top) * 2) / r.height,
        0.5,
      )
        .unproject(cam)
        .sub(cam.position)
        .normalize();
    if (Math.abs(dir.y) < 1e-6) return null;
    const t = (height - cam.position.y) / dir.y;
    return t > 0 ? axesInPlan(cam.position.clone().addScaledVector(dir, t)) : null;
  }
  // 选点是一次轻点；沿未选关节拖动，从按下起就交给同一块镜头控制面。
  let tap = null;
  pane.append(svg, targets);
  let pointer = null;
  pane.addEventListener("pointerleave", () => { pointer = null; invalidate(); });
  pane.addEventListener(
    "pointerdown",
    (e) => {
      keyboardAxis = null;
      if (tap && tap.pid !== e.pointerId) tap = null;
      view.focus({ preventScroll: true });
    },
    true,
  );
  pane.addEventListener(
    "pointermove",
    (e) => {
      const bounds = pane.getBoundingClientRect();
      pointer = [(e.clientX-bounds.left)*view.clientWidth/bounds.width, (e.clientY-bounds.top)*view.clientHeight/bounds.height];
      if (api.target()?.tentative) invalidate();
      if (tap?.pid === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 3) tap = null;
    },
    true,
  );
  pane.addEventListener(
    "pointerup",
    (e) => {
      if (tap?.pid !== e.pointerId) return;
      const { mark } = tap;
      tap = null;
      api.pick(mark);
    },
    true,
  );
  pane.addEventListener(
    "pointercancel",
    () => {
      tap = null;
    },
    true,
  );
  function startDirect(e, n) {
    if (e.button !== 0 || direct || e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return;
    if (!n.mark.drag && n.mark.type !== "bend") {
      tap = { mark: n.mark, x: e.clientX, y: e.clientY, pid: e.pointerId };
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const mark = n.mark,
      from = hitPlane(e, mark.p[2]);
    direct = { mark, from, x: e.clientX, y: e.clientY, moved: false, pid: e.pointerId };
    targets.setPointerCapture(e.pointerId);
  }
  function directMove(e, done) {
    const g = direct;
    if (!g || g.pid !== e.pointerId) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 3 && g.mark.drag && g.from) {
      if (g.mark.type === "bend") g.moved = true;
      else {
        api.pick(g.mark);
        g.target = api.target();
        g.moved = Boolean(g.target?.tool === "move" && !g.target.linked);
      }
    }
    if (g.moved) {
      const hit = hitPlane(e, g.mark.p[2]);
      if (hit) {
        const delta = hit.map((n, i) =>
          api.state().snap ? Math.round((n - g.from[i]) / 0.05) * 0.05 : n - g.from[i],
        );
        if (g.mark.type === "bend")
          api.bend(
            g.mark,
            g.mark.p.map((v, i) => v + delta[i]),
            done,
          );
        else
          api.change(
            g.target,
            g.target.value.map((n, i) => n + delta[i]),
            done,
          );
      }
    } else if (done && g.mark.type !== "bend") api.pick(g.mark);
    if (done) direct = null;
  }
  targets.onpointermove = (e) => directMove(e, false);
  targets.onpointerup = (e) => directMove(e, true);
  targets.onpointercancel = () => {
    direct = null;
    api.cancel();
  };
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && direct) {
      direct = null;
      api.cancel();
    }
  });
  function transformTarget(t, axis, amount, absolute = false) {
    if (t.lane === "heading") return { ...t.value, angle: (absolute ? 0 : t.value.angle) + amount };
    const dir = t.axes[axis];
    if (t.tool === "move") {
      const old = t.value.reduce((n, v, i) => n + (v - t.origin[i]) * dir[i], 0);
      return t.value.map((v, i) => v + dir[i] * (absolute ? amount - old : amount));
    }
    const q = quaternion().setFromAxisAngle(new V(...dir), amount * degrees);
    if (!absolute) return q.multiply(quaternion().fromArray(t.value)).normalize().toArray();
    // 绝对旋转使用世界 XYZ 欧拉角，保留另外两个显示角。
    const e = euler(t.value);
    e[axis] = amount;
    return rotationFromEuler(e);
  }
  function rotationFromEuler(e) {
    const out = quaternion();
    for (let i = 0; i < 3; i++)
      out.multiply(quaternion().setFromAxisAngle(new V().setComponent(i, 1), e[i] * degrees));
    return out.normalize().toArray();
  }
  function euler(q) {
    const m = new M().makeRotationFromQuaternion(quaternion().fromArray(q)).elements,
      b = Math.asin(P.clamp(m[8], -1, 1));
    const a = Math.abs(m[8]) < 0.9999999 ? Math.atan2(-m[9], m[10]) : Math.atan2(m[6], m[5]);
    const c = Math.abs(m[8]) < 0.9999999 ? Math.atan2(-m[4], m[0]) : 0;
    return [a / degrees, b / degrees, c / degrees];
  }
  function amount(text, tool) {
    const parsed = String(text)
      .trim()
      .replace("−", "-")
      .match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(cm|m|厘米|米|°|度)?$/i);
    if (!parsed) return null;
    const unit = (parsed[2] || "").toLowerCase(),
      n = Number(parsed[1]);
    if (!Number.isFinite(n)) return null;
    if (tool === "rotate") return ["", "°", "度"].includes(unit) ? n : null;
    if (unit === "cm" || unit === "厘米") return n / 100;
    return ["", "m", "米"].includes(unit) ? n : null;
  }
  let touchedAxis = null,
    keyboardAxis = null;
  const gizmo = createGizmo(
    pane,
    pane,
    (edit, final, m, axis, typed) => {
      if (!edit) {
        api.cancel();
        return;
      }
      const t = m.target,
        keyAxis = keyboardAxis;
      keyboardAxis = null;
      let value;
      const snapping = api.state().snap && !typed;
      if (t.tool === "move") {
        let delta = edit.value;
        if (snapping) {
          delta = [0, 0, 0];
          for (const dir of t.axes) {
            const amount = edit.value.reduce((n, v, i) => n + v * dir[i], 0);
            for (let i = 0; i < 3; i++) delta[i] += Math.round(amount / 0.05) * 0.05 * dir[i];
          }
        }
        value = t.value.map((n, i) => n + delta[i]);
      } else {
        const d = t.axes[axis],
          angle =
            (keyAxis === axis ? edit.value[axis] : edit.value.reduce((n, v, i) => n + v * d[i], 0)) /
            degrees;
        value = transformTarget(
          t,
          axis,
          snapping ? (keyAxis === axis ? angle * 5 : Math.round(angle / 5) * 5) : angle,
        );
      }
      api.change(t, value, final);
    },
    {
      tap: () => {
        if (touchedAxis !== null) api.axis(touchedAxis);
      },
      start: () => api.stop(),
    },
  );
  // 指针捕获后的抬起事件属于 SVG，按下时记住所选轴。
  view.addEventListener(
    "pointerdown",
    (e) => {
      const a = e.target.dataset?.axis;
      touchedAxis = a && !a.includes(",") ? +a : null;
      if (touchedAxis !== null && !e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey && e.button === 0)
        api.axis(touchedAxis, false);
    },
    true,
  );
  view.addEventListener(
    "keydown",
    (e) => {
      if (e.key.startsWith("Arrow") && e.target.dataset.axis != null) {
        keyboardAxis = Number(e.target.dataset.axis);
      }
    },
    true,
  );
  view.addEventListener(
    "keyup",
    () => {
      keyboardAxis = null;
    },
    true,
  );
  function drawGizmo(t) {
    if (!t || t.linked) {
      gizmo.update(null);
      return;
    }
    const origin = stagePoint(t.p),
      axes = t.axes.map(vec),
      pr = projectHandleAxes(cam, pane, origin, axes);
    const look = cam.position.clone().sub(origin).normalize(),
      depth = axes.map((d) => d.dot(look));
    const rings = axes.map((_, i) =>
      Array.from({ length: 57 }, (_, j) => {
        const rad = (j * Math.PI) / 28;
        return project(
          origin
            .clone()
            .addScaledVector(axes[(i + 1) % 3], pr.length * Math.cos(rad))
            .addScaledVector(axes[(i + 2) % 3], pr.length * Math.sin(rad)),
        ).slice(0, 2);
      }),
    );
    const signs = rings.map((r) => {
      let sum = 0;
      for (let j = 1; j < r.length; j++) sum += r[j - 1][0] * r[j][1] - r[j][0] * r[j - 1][1];
      return sum >= 0 ? 1 : -1;
    });
    gizmo.update({
      ...pr,
      tool: t.tool,
      axes: t.axes,
      target: t,
      depth,
      signs,
      rings,
      visibleAxes: t.visibleAxes,
      axisNames: ["X", "Y", "Z"],
      keyStep: api.state().snap ? 0.05 : 0.01,
      exactDistance: (axis, typed) => {
        const v = amount(typed, t.tool);
        return v == null ? null : t.axes[axis].map((n) => n * v * (t.tool === "rotate" ? degrees : 1));
      },
    });
  }
  function reviewTargets(s) {
    const {values} = P.evaluate(s.targetPlan, s.f);
    const readout = document.getElementById("goalReadout");
    const origin = playback.nativeOrigin(s.baseSample);
    const placed = p => s.nativeView ? p : p.map((n,i)=>n-origin[i]);
    const showActual = !s.candidates.length || s.lineup.some(c=>c.id===s.selected);
    const atBone = name => !showActual ? null : s.native ? s.native.joints[s.f-1][s.native.roles[name]] :
      indices.has(name) ? playback.jointTransform(s.take.id,s.variant,s.f,name).p : null;
    const root = !showActual ? null : s.native ? (s.native.route?.[s.f-1] ?? atBone("pelvis")) : atBone(names[rootIndex]);
    const routeKeys = P.keys(s.targetPlan,"route");
    for (const [i,key] of routeKeys.entries()) {
      const previous=routeKeys[i-1], link=previous && s.targetPlan.tracks.route.links.find(l=>l.from===previous.id && l.to===key.id);
      if (link && link.mode!=="hold") poly(routeShape(previous,key,link).map(placed),"#ffd16b",4.6,"6 4");
      marker(placed(key.value),"#ffd16b",4);
    }
    const readings = [];
    const selected=s.lineup.find(c=>c.id===s.selected);
    const ink=selected?.size>1 ? deps.sampleColor(selected.ordinal) : "#86d9ed";
    function position(title, target, actual) {
      const p = placed(target);
      marker(p,"#ffc968",5.5);
      if (!actual) return;
      poly([p,actual],"#ffc968",2,"4 3");
      marker(actual,ink,3.5);
      readings.push(title+"偏差 "+(Math.hypot(...p.map((n,i)=>n-actual[i]))*100).toFixed(1)+" cm");
    }
    if (values.route) {
      const actual = root && [root[0],root[1],0];
      position("路线",values.route,actual);
    }
    if (values.heading !== undefined) {
      const p = values.route ? placed(values.route) : root || [0,0,0];
      const a = values.heading * degrees;
      drawHeading(p,a);
    }
    for (const [lane,target] of Object.entries(values)) {
      if (!lane.startsWith("pose:")) continue;
      const [,bone,attr] = lane.split(":");
      if (attr === "p") position(jointLabels[bone] || bone,target,atBone(bone));
      else if (attr === "r") {
        const p = atBone(bone);
        if (p) worldAxesForTarget(p,target);
      } else if (lane === "pose:body") {
        const world = author.sample(s.targetPlan,s.f).world;
        for (const [i,parent] of rig.parents.entries()) {
          if (parent >= 0 && jointLabels[names[i]]) poly([placed(at(world[parent]).toArray()),placed(at(world[i]).toArray())],"#ffcc78",1.7,"4 3");
        }
      }
    }
    readout.dataset.points = String(readings.length > 0);
    readout.textContent = (readings.length ? readings.join("　") : Object.keys(values).length ? "本帧编排目标" : "本帧无空间目标") + (!s.nativeView && s.variant==="IP" && routeKeys.length ? " · 原地播放" : "");
    readout.style.setProperty("--actual-color",ink);
  }
  function worldAxesForTarget(p,q) {
    for (const [i,color] of ["#eaa497","#a5d8a0","#9dc8e7"].entries()) {
      const axis = [0,0,0]; axis[i]=.15;
      const v=P.rotate(axis,q);
      poly([p,p.map((n,k)=>n+v[k])],color,2,"3 2");
    }
  }
  function drawHeading(guide,angle) {
    const base = [guide[0], guide[1], 0.045],
      tip = [guide[0] + 0.44 * Math.cos(angle), guide[1] + 0.44 * Math.sin(angle), 0.045];
    circle(base, 0.18, "#c2b0e8");
    poly([base, tip], "#d5b8ee", 3);
    for (const sign of [-1, 1])
      poly(
        [
          tip,
          [
            tip[0] - 0.095 * Math.cos(angle + sign * 0.46),
            tip[1] - 0.095 * Math.sin(angle + sign * 0.46),
            tip[2],
          ],
        ],
        "#d5b8ee",
        3,
      );
  }
  function routeShape(a,b,link) {
    return link.shape==="arc" && link.mode!=="hold"
      ? Array.from({length:33},(_,i)=>P.arcPoint(a.value,b.value,link,i/32))
      : [a.value,b.value];
  }
  function marks(s, lineup) {
    visited = new Set();
    shapes = [];
    if (s.mode === "plan") {
      const { plan, f } = s,
        goals = P.inputs(plan, f),
        keys = P.keys(plan, "route"),
        guide = P.routeGuide(plan, f);
      let prev = { f: 1, value: [0, 0, 0] };
      for (const k of keys) {
        const link = plan.tracks.route.links.find((l) => l.from === prev.id && l.to === k.id);
        const height = (a) => [a[0], a[1], 0.015];
        if (link && k.f > prev.f) {
          const arc = link?.shape === "arc" && link.mode !== "hold";
          const path = routeShape(prev,k,link).map(height);
          poly(path, "#9fe3be", 2, link && link.mode !== "hold" ? "" : "4 5");
          if (link.mode !== "hold" && s.between?.a === prev.id) {
            const c = height(arc ? P.arcControl(prev.value, k.value, link) : prev.value.map((n,i) => (n+k.value[i])/2));
            poly([height(prev.value), c, height(k.value)], "#a7cab3", 1, "2 5");
            dot(
              "arc-" + prev.id,
              c,
              "拖动弧度",
              "route",
              { type: "bend", a: prev.id, b: k.id, drag: true },
              true,
            );
          }
        }
        if (s.tool === "route")
          dot(
            k.id,
            height(k.value),
            "路点 · " + k.f + " 帧 · " + Math.hypot(k.value[0], k.value[1]).toFixed(2) + " m",
            "route",
            { type: "route", frame: k.f, drag: true },
            s.sel === k.id,
          );
        prev = k;
      }
      if (goals.route) circle([...goals.route.slice(0, 2), .025], .045, "#8ce6bd");

      if (goals.heading !== undefined) {
        const angle = goals.heading * degrees;
        drawHeading(guide,angle);
      }
      if (s.tool === "pose")
        for (const name of Object.keys(jointLabels).filter(
          (k) => indices.has(k) && (s.part === "body" || k === "pelvis" || P.ends.includes(k)),
        )) {
          const selected = name === (s.part === "body" ? s.joint : s.part);
          dot(
            "joint-" + name,
            s.part === "body" ? at(author.sample(s.plan, s.f).bodyWorld[indices.get(name)]).toArray()
              : author.position(s.plan, s.f, name),
            jointLabels[name],
            "joint" + (selected ? " selected" : ""),
            {
              type: "joint",
              name,
              drag:
                selected &&
                s.toolMode === "move" &&
                !P.frameValue(plan, "pose:" + name + ":p", f)?.object,
            },
            selected && s.part !== "body",
          );
        }
      for (const obj of plan.objects) {
        const t = P.objectAt(plan, obj, f);
        circle(t.p, 0.08, "#e8c587");
        if (!s.pickingGrip || !obj.grips?.length)
          dot(
            obj.id,
            t.p,
            obj.name,
            "object",
            { type: "object", id: obj.id, drag: s.tool !== "object" || s.toolMode === "move" },
            s.tool === "object" && s.object === obj.id,
          );
        if (s.pickingGrip || (s.tool === "object" && s.object === obj.id))
          for (const grip of obj.grips || []) {
            if (!s.pickingGrip && grip.id === "origin") continue;
            const pt = P.handle(plan, obj, grip.id, f);
            if (!s.pickingGrip) poly([t.p, pt], "#c0a978", 1, "4 3");
            dot(
              obj.id + ":" + grip.id,
              pt,
              grip.name ? obj.name + " · " + grip.name : obj.name,
              "grip",
              {
                type: s.pickingGrip ? "grip" : "gripEdit",
                id: obj.id,
                side: grip.id,
                drag: !s.pickingGrip,
              },
              s.pickingGrip || s.activeGrip === grip.id,
            );
          }
      }
      for (const name of P.ends) {
        const lane = "pose:" + name + ":p",
          goal = goals[lane];
        if (!goal) continue;
        marker(goal, "#efca86", 4);
        if (name.startsWith("foot")) {
          const floor = [goal[0], goal[1], 0.014];
          circle(floor, 0.085, "#ddc393");
          poly([floor, goal], "#ddc393", 1, "3 3");
          const sole = goal[2] - ankleAboveGround(name);
          poly([[-.17,-.11],[.17,-.11],[.17,.11],[-.17,.11],[-.17,-.11]]
            .map(([dx,dy]) => [goal[0]+dx,goal[1]+dy,sole]), "#e5b772", 2);
          circle(goal, 0.045, "#ddc393");
        }
        poly([author.position(s.plan, s.f, name), goal], "#efd29e", 2, "3 3");
        if (s.tool === "pose" && s.part === name && !s.pickingGrip)
          dot(
            "goal-" + name,
            goal,
            name.startsWith("foot") ? "踝部高度 " + goal[2].toFixed(2) + " m" : "位置目标",
            "goal",
            { type: "joint", name, drag: !P.frameValue(plan, lane, f)?.object },
            name.startsWith("foot"),
          );
      }
    }
    if (s.mode === "take" && s.take && (!s.nativeView || s.native)) {
      if (s.targetPlan) reviewTargets(s);
      if (s.guides.path) for (const c of [...lineup].sort((a,b)=>Number(b.id===s.selected)-Number(a.id===s.selected))) {
        const path=s.nativeView ? c.native?.route ?? c.native?.joints.map(j=>j[c.native.roles.pelvis]) : playback.groundPath(c.id,s.variant);
        if (!path?.length) continue;
        const ground=p=>[p[0],p[1],.018];
        const color=c.color || "#86d9ed";
        shapes.push(el("polyline",{points:path.map(p=>project(vec(ground(p))).slice(0,2).join(",")).join(" "),
          stroke:color, "stroke-width":c.id===s.selected ? 3.2 : 2, "stroke-dasharray":c.id===s.selected ? "none" : "4 3", fill:"none", "stroke-linejoin":"round"}));
        const [cx,cy]=project(vec(ground(path[Math.min(s.f,path.length)-1])));
        shapes.push(el("circle",{cx,cy,r:3.6,fill:color,stroke:"#17202a","stroke-width":1}));
      }
    }
    if (s.mode === "take" && s.finishEdit) {
      for (const [bone, label] of Object.entries(jointLabels))
        dot(
          "finish-" + bone,
          playback.jointTransform(s.take.id, s.variant, s.f, bone).p,
          label,
          "joint" + (bone === s.finishBone ? " selected" : ""),
          { type: "finishJoint", name: bone },
          bone === s.finishBone,
        );
    }
    for (const [id, node] of dotElements)
      if (!visited.has(id)) {
        node.remove();
        dotElements.delete(id);
      }
    svg.replaceChildren(...shapes);
    const t = api.target();
    pane.dataset.tentative = String(Boolean(t?.tentative));
    if (t?.tentative && !pane.matches(":focus-within")) {
      const [x,y] = screen(t.p);
      if (!pointer || Math.hypot(x-pointer[0],y-pointer[1]) > 82) return drawGizmo(null);
    }
    drawGizmo(t);
  }
  // Frame the full performance once. Scrubbing or switching skeletons preserves the user's camera.
  let previousMode = "plan", framedBatch = null, retainedGroup=null;
  const cameraByMode = new Map();
  function fitPerformance(s) {
    const eye = cam.position.clone().sub(stage.viewCamera.orbit.target).normalize();
    const right = new V().crossVectors(sceneUp,eye).normalize();
    const vertical = new V().crossVectors(eye,right);
    const lo=new V(Infinity,Infinity,Infinity), hi=new V(-Infinity,-Infinity,-Infinity), screenPoint=new V();
    const include = p => {
      screenPoint.set(p.dot(right),p.dot(vertical),p.dot(eye));
      lo.min(screenPoint); hi.max(screenPoint);
    };
    const body = Object.keys(jointLabels).map(name=>indices.get(name)).filter(Number.isInteger);
    const listed=s.candidates.length ? s.lineup : [s.take];
    if(s.targetPlan) {
      const keys=P.keys(s.targetPlan,"route");
      for(const [i,key] of keys.entries()) {
        include(vec(key.value));
        const prev=keys[i-1], link=prev && s.targetPlan.tracks.route.links.find(l=>l.from===prev.id && l.to===key.id);
        if(link?.shape==="arc") for(const p of routeShape(prev,key,link)) include(vec(p));
      }
    }
    for (const item of listed) {
      const actor = stage.actor(playback.actor(stage,item.id));
      const shift = vec(playback.nativeOrigin(item.id));
      for (const [variant,clip] of Object.entries(actor.take.clips)) {
        if (!playback.frameCount(item.id,variant)) continue;
        actor.pose(variant,0,false,false);
        for (let frame=0; frame<clip.frames; frame++) {
          const offset=clip.offset+frame*stride;
          for (const joint of body) {
            const p=actor.positionAt(offset,joint).applyMatrix4(actor.stage.matrixWorld).add(shift);
            include(p);
          }
        }
      }
      if (item.native) for (const joints of item.native.joints) for (const joint of joints) {
        const p=vec(joint);
        include(p);
      }
    }
    if (!Number.isFinite(lo.x)) return;
    const height=Math.max(.3,hi.y-lo.y), aspect=view.clientWidth/view.clientHeight;
    lo.y-=height*.16;
    hi.y+=height*.10;
    const center=new V().addVectors(lo,hi).multiplyScalar(.5);
    const focus=right.clone().multiplyScalar(center.x).addScaledVector(vertical,center.y).addScaledVector(eye,center.z);
    const slope=Math.tan(35*Math.PI/360)/Math.min(1,aspect);
    const distance=(hi.z-lo.z)*.5+Math.max((hi.x-lo.x)/aspect,hi.y-lo.y)/(2*slope);
    stage.viewCamera.orbit.maxDistance = Math.max(height*45,distance*3);
    stage.restoreCameraView({target:focus.toArray(),eye:focus.clone().addScaledVector(eye,distance*1.10).toArray()});
  }
  function draw() {
    const s = api.state();
    if (!s || !view.clientWidth) return;
    const planMode = s.mode === "plan";
    if (previousMode !== s.mode) {
      cameraByMode.set(previousMode,stage.cameraView());
      retainedGroup=null;
      stage.restoreCameraView(cameraByMode.get(s.mode));
      previousMode = s.mode;
    }
    const lineup=(s.lineup||[]).map(c=>({...c,
      offset:vec(playback.nativeOrigin(c.id)), color:c.size>1 ? deps.sampleColor(c.ordinal) : null,
    }));
    selectedOffset=!planMode && s.take && !s.nativeView ? vec(playback.nativeOrigin(s.baseSample)) : null;
    const framing = s.cameraGroup;
    if (!planMode && s.take && framedBatch !== framing && ((lineup.length && s.fitReady) || s.finishEdit)) {
      if(retainedGroup!==s.cameraGroup)fitPerformance(s);
      framedBatch = framing;
    }
    stage.grid.visible = s.guides.grid;
    const options = {
      activeOffset:selectedOffset,
      bones: s.guides.skin !== "mesh",
      bonesOnly: s.guides.skin === "bones",
      guides: {
        axes: true,
        origin: s.guides.origin,
        body: !planMode && s.guides.body,
        root: !planMode && s.guides.root,
      },
    };
    let issues = [];
    for(const group of nativeRigs.values())group.visible=false;
    for(const item of lineup)if(s.nativeView)nativeFrame(item.native,s.f,item.id,item.color,item.id===s.selected);

    selectionRing.visible=false;
    if(!planMode && s.selected && s.groupSize>1){
      const selected=lineup.find(c=>c.id===s.selected);
      if(selected && (!s.nativeView || selected.native)){
        const actor=stage.actor(playback.actor(stage,selected.id));
        actor.pose(s.variant,s.f-1,false,s.guides.skin!=="mesh",selected.offset,selected.color);
        const point=s.nativeView ? vec(selected.native.joints[s.f-1][selected.native.roles.pelvis]) : actor.rootPosition;
        selectionRing.material.color.set(selected.color || "#b8c7d2");
        selectionRing.position.set(point.x,0,point.z);selectionRing.visible=true;
      }
    }
    if (planMode) {
      const pose = author.sample(s.plan, s.f);
      issues = pose.issues;
      const world = s.tool === "pose" && s.part === "body" ? pose.bodyWorld : pose.world;
      if (world !== lastDrawnPose) {
        writeWorld(world, work, stride);
        stage.actor(1).tag = null;
        lastDrawnPose = world;
      }
      const overlay = s.overlay,
        variant = overlay?.variant || "RM";
      const ids = overlay ? [1, playback.actor(stage, overlay.id)] : [1];
      stage.render(ids, {
        ...options,
        active: 1,
        mode: variant,
        frame: 1,
        frameFor: (n) => (n === 1 ? 1 : Math.min(s.f, playback.frameCount(overlay.id, variant)) - 1),
      });
    } else {
      const drawTake=!s.nativeView && (lineup.length || !s.candidates.length) ? s.take : null;
      if(s.candidates.length && !lineup.some(c=>c.id===s.selected)) {
        options.guides.body=false;
        options.guides.root=false;
      }
      playback.draw(stage,drawTake,s.variant,s.f,options,s.nativeView ? [] : lineup);
    }
    placeLabels(lineup,s);
    marks(s,lineup);
    api.afterDraw(issues);
    const t = planMode ? api.target() : null;
    const guided = planMode && P.keys(s.plan, "route").length > 0 && !P.frameValue(s.plan, "route", s.f);
    if (t) {
      const read =
        t.tool === "move"
          ? t.value.map((v) => v.toFixed(2)).join(" / ") + " m"
          : t.lane === "heading"
            ? Number(t.value.angle.toFixed(1)) + "°"
            : euler(t.value)
                .map((v) => v.toFixed(1) + "°")
                .join(" / ");
      const role = t.tentative ? "摆位参考 · " : t.bodyJoint ? "全身姿势 · " : guided ? "路线摆位参考 · " : "";
      document.getElementById("viewState").textContent =
        role + "第 " + t.f + " 帧 · " + (t.tool === "move" ? "世界 XYZ   " : "") + read;
    } else if (planMode) {
      document.getElementById("viewState").textContent =
        (guided ? "路线摆位参考" : "编排") + " · 第 " + s.f + " 帧";
    }
  }
  const labels=new Map(), labelHost=document.getElementById("candidateLabels");
  const leaders=document.createElementNS("http://www.w3.org/2000/svg","svg");
  leaders.setAttribute("aria-hidden","true");
  labelHost.append(leaders);
  const more=document.createElement("button");
  more.className="candidateMore";more.textContent="⋯";more.title="管理选中动作";more.setAttribute("aria-label","管理选中动作");
  more.hidden=true;more.onclick=()=>api.manageCandidate(more);labelHost.append(more);
  const ringGeometry=new BufferGeometry(), ringPoints=[];
  for(let i=0;i<64;i++) for(const k of [i,i+1])ringPoints.push(.38*Math.cos(k*Math.PI/32),.014,.38*Math.sin(k*Math.PI/32));
  ringGeometry.setAttribute("position",new Float32BufferAttribute(ringPoints,3));
  const selectionRing=new deps.LineSegments(ringGeometry,new deps.LineBasicMaterial({color:0xffc671}));
  selectionRing.visible=false;stage.scene.add(selectionRing);
  let hits=[], press=null;
  // Lay out complete name/menu hit areas in screen space. Merge colliding groups until
  // their rows are disjoint, keeping batch order even when two actors cross in projection.
  function positionNames(items, width, height) {
    const gap=5, edge=4, available=width-2*edge;
    const clamp=(n, low, high)=>Math.max(low,Math.min(n,high));
    function pack(members) {
      members.sort((a,b)=>a.order-b.order);
      const rows=[];
      let row;
      for(const item of members){
        if(!row || row.width+gap+item.width>available){
          row={items:[],width:0,height:0}; rows.push(row);
        }
        row.width+=(row.items.length ? gap : 0)+item.width;
        row.height=Math.max(row.height,item.height);
        row.items.push(item);
      }
      const w=Math.max(...rows.map(r=>r.width)), h=rows.reduce((n,r)=>n+r.height+gap,-gap);
      const center=members.reduce((n,i)=>n+i.x+(i.width-i.nameWidth)/2,0)/members.length;
      const footY=Math.max(...members.map(i=>i.y));
      const x=clamp(center-w/2,edge,width-edge-w), y=clamp(footY+4,edge,height-edge-h);
      let top=y;
      for(const row of rows){
        let left=x+(w-row.width)/2;
        for(const item of row.items){item.left=left;item.top=top;left+=item.width+gap;}
        top+=row.height+gap;
      }
      return {members,x,y,w,h};
    }
    const groups=[];
    for(const item of items){
      let group=pack([item]);
      for(let i=0;i<groups.length;){
        const other=groups[i];
        if(group.x<other.x+other.w+gap && other.x<group.x+group.w+gap &&
           group.y<other.y+other.h+gap && other.y<group.y+group.h+gap){
          groups.splice(i,1);
          group=pack([...group.members,...other.members]);
          i=0;
        } else i++;
      }
      groups.push(group);
    }
  }
  function placeLabels(lineup,s) {
    hits=[];
    const items=[],present=new Set();
    const dense=s.groupSize>3 && view.clientWidth/s.groupSize<123;
    const pickerParent=dense ? view.closest(".viewportPanel") : view;
    if(labelHost.parentElement!==pickerParent) {
      if(dense) pickerParent.insertBefore(labelHost,document.getElementById("viewOptions"));
      else pickerParent.append(labelHost);
    }
    labelHost.classList.toggle("dense",dense);
    const visibleActors=new Map(lineup.map(c=>[c.id,c]));
    for (const c of s.candidates || []) {
      const actor=visibleActors.get(c.id);
      let ground;
      if(actor && (!s.nativeView || actor.native)) {
        let segments;
        if(s.nativeView){
          const frame=actor.native.joints[Math.min(s.f,actor.native.joints.length)-1];
          const pts=frame.map(p=>{const [x,y,z]=project(vec(p));return {x,y,z};});
          segments=actor.native.parents.flatMap((p,i)=>p<0?[]:[{a:pts[p],b:pts[i]}]);
          ground=vec(frame[actor.native.roles.pelvis]);
        }else{
          const number=playback.actor(stage,c.id);
          segments=stage.projectedBoneSegments(number,s.variant,s.f-1);
          ground=stage.actor(number).rootPosition.clone();
        }
        hits.push({id:c.id,segments});
      }
      present.add(c.id);
      if(!labels.has(c.id)){
        const label=document.createElement("div"), eye=document.createElement("button"), name=document.createElement("button");
        const line=document.createElementNS(leaders.namespaceURI,"line");
        label.className="candidateTag";label.dataset.candidate=c.id;
        eye.className="candidateEye";eye.append(api.icon("eye"),api.icon("eyeOff"));
        eye.onclick=()=>api.toggleCandidate(c.id);
        name.className="candidateName";name.onclick=()=>api.chooseCandidate(c.id);
        label.append(eye,name);
        labels.set(c.id,{label,eye,name,line});labelHost.append(label);leaders.append(line);
      }
      const entry=labels.get(c.id), {label,eye,name,line}=entry;
      if(ground){ground.y=0;entry.anchor=ground;}
      const [x,y,z]=entry.anchor ? project(entry.anchor) : [view.clientWidth/2,view.clientHeight*.78,0];
      const title=dense ? String(c.ordinal) : c.name;
      if(name.textContent!==title)name.textContent=title;
      name.title=c.name;name.setAttribute("aria-label","选择"+c.name);
      name.setAttribute("aria-pressed",String(c.id===s.selected));
      eye.title=(c.shown ? "隐藏" : "显示")+c.name;
      eye.setAttribute("aria-label",eye.title);eye.setAttribute("aria-pressed",String(c.shown));
      eye.disabled=name.disabled=!c.available;
      label.dataset.selected=String(c.id===s.selected);
      label.dataset.shown=String(c.shown);
      label.style.order=c.order;
      label.style.setProperty("--take-color",s.groupSize>1 ? deps.sampleColor(c.ordinal) : "#b8c7d2");
      line.style.stroke="var(--take-color)";
      line.style.setProperty("--take-color",label.style.getPropertyValue("--take-color"));
      line.style.display="none";
      items.push({label,line,id:c.id,order:c.order,x,y,drawLeader:Boolean(ground) && z>=-1 && z<=1});
    }
    for(const [id,{label,line}] of labels)if(!present.has(id)){label.remove();line.remove();labels.delete(id);}
    const active=items.find(i=>i.id===s.selected);
    more.hidden=!active;
    if(dense || !items.length)return;
    for(const item of items){
      item.nameWidth=item.label.offsetWidth;
      item.width=item.nameWidth+26; // The 24px action button and its 2px gap stay available on selection.
      item.height=item.label.offsetHeight;
    }
    positionNames(items,view.clientWidth,view.clientHeight);
    for(const {label,line,x,y,left,top,nameWidth,drawLeader} of items){
      label.style.left=left+"px";label.style.top=top+"px";
      const endX=left+nameWidth/2;
      if(drawLeader && Math.hypot(x-endX,y-top)>10){
        line.setAttribute("x1",x);line.setAttribute("y1",y);
        line.setAttribute("x2",endX);line.setAttribute("y2",top);
        line.classList.toggle("selected",label.dataset.selected==="true");
        line.style.display="";
      }
    }
    if(active){
      more.style.left=(active.left+active.nameWidth+2)+"px";
      more.style.top=active.top+"px";
    }
  }
  pane.addEventListener("pointerdown",e=>{press=e.button===0 ? [e.clientX,e.clientY] : null;});
  pane.addEventListener("pointercancel",()=>{press=null;});
  pane.addEventListener("pointerup",e=>{
    const from=press;press=null;
    if(!from || Math.hypot(e.clientX-from[0],e.clientY-from[1])>4 || !hits.length)return;
    const rect=pane.getBoundingClientRect(),x=(e.clientX-rect.left)*view.clientWidth/rect.width,y=(e.clientY-rect.top)*view.clientHeight/rect.height;
    let found, nearest=16;
    for(const {id,segments} of hits)for(const {a,b} of segments){
      const dx=b.x-a.x,dy=b.y-a.y;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
      const distance=Math.hypot(x-a.x-t*dx,y-a.y-t*dy);
      if(distance<nearest){found=id;nearest=distance;}
    }
    if(found)api.chooseCandidate(found);
  });
  function home() {
    const s = api.state(),
      planMode = s.mode === "plan" || !s.take;
    if (planMode) stage.home(true);
    else fitPerformance(s);
    invalidate();
  }
  return {
    invalidate,
    draw,
    home,
    ankleAboveGround,
    camera: () => stage.cameraView(),
    setCamera: (view) => {
      retainedGroup=api.state().cameraGroup;
      stage.restoreCameraView(view);
      invalidate();
    },
    author,
    jointLabels,
    joints: Object.keys(jointLabels),
    playback,
    euler,
    rotationFromEuler,
    amount,
    screen,
    transformTarget,
  };
};
