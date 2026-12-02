/* 只读候选。回放只选择原生样片帧，显式取参考才会复制一份选中部位的数值。 */
window.createKimodoPlayback = function (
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
    loadMedia,
    loadNative,
    convertChanges,
  },
  takes,
) {
  const loaded = new Map(),
    versions = new Map();
  let referenceMedia = null;
  const source = id => takes.find(t=>t.id===id) || (referenceMedia?.id===id ? referenceMedia : null);
  const pending = new Map();
  const nativeMotions = new Map();
  const nativeOrigin = sample => loaded.get(baseOf(sample))?.origin;
  async function nativeFor(sample) {
    const base = baseOf(sample), item = source(base);
    if (!item) throw Error("找不到这条动作的原片。");
    if (!nativeMotions.has(base)) {
      nativeMotions.set(base, loadNative(item).catch(error => { nativeMotions.delete(base); throw error; }));
    }
    return nativeMotions.get(base);
  }
  let nextNumber = 2;
  const baseOf = id => versions.get(id)?.recipe.base ?? id;
  const isLoaded = id => loaded.has(baseOf(id));
  async function load(id) {
    const base = baseOf(id);
    if (loaded.has(base)) return;
    if (pending.has(base)) return pending.get(base);
    const item = source(base);
    if (!item) throw Error("找不到这条动作。");
    const promise = (async () => {
      const {buffer,clips,origin} = await loadMedia(item);
      if (!Array.isArray(origin) || origin.length !== 3 || !origin.every(Number.isFinite)) throw Error("无法读取这条原片的世界起点。");
      const values = new Float32Array(buffer);
      for (const clip of Object.values(clips)) {
        if (!Number.isInteger(clip.frames) || clip.frames < 1 || !Number.isInteger(clip.offset) ||
            clip.offset < 0 || clip.offset + clip.frames * stride > values.length) throw Error("动作文件不完整。");
      }
      loaded.set(base, { number: nextNumber++, clips, values, origin });
    })();
    pending.set(base, promise);
    try { await promise; } finally { pending.delete(base); }
  }
  function register(id, recipe) {
    const clip = source(recipe?.base)?.clips?.[recipe?.variant];
    if (
      typeof id !== "string" ||
      !id ||
      source(id) ||
      !recipe ||
      !["RM", "IP"].includes(recipe.variant) ||
      !clip ||
      !Array.isArray(recipe.changes) ||
      !recipe.changes.length
    )
      return false;
    const valid = recipe.changes.every(
      (change) =>
        change &&
        indices.has(change.bone) &&
        Number.isInteger(change.from) &&
        Number.isInteger(change.to) &&
        change.from >= 1 &&
        change.to >= change.from &&
        change.to <= clip.frames &&
        Array.isArray(change.q) &&
        change.q.length === 4 &&
        change.q.every(Number.isFinite) &&
        Math.abs(Math.hypot(...change.q) - 1) < 0.001,
    );
    if (!valid) return false;
    recipe={...recipe,changes:convertChanges(recipe.changes)};
    versions.set(id, { recipe, number: versions.get(id)?.number || nextNumber++, dirty: true });
    return true;
  }
  function readMatrix(values, j) {
    return new M().set(...values.subarray(j, j + 12), 0, 0, 0, 1);
  }
  function writeMatrix(values, j, m) {
    const e = m.elements;
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 4; col++) values[j + row * 4 + col] = e[col * 4 + row];
  }
  function corrected(index, version) {
    const { recipe, number } = version,
      base = sampleAt(recipe.base),
      clip = base.clips[recipe.variant];
    const sample = loaded.get(index) || {
      number,
      clips: base.clips,
      values: new Float32Array(base.values.length),
    };
    if (!version.dirty) return sample;
    sample.values.set(base.values);
    sample.paths?.clear();
    for (const { bone, from, to, q } of recipe.changes) {
      const joint = indices.get(bone);
      const children = [];
      for (let i = 0; i < rig.parents.length; i++) {
        for (let p = i; p >= 0; p = rig.parents[p])
          if (p === joint) {
            children.push(i);
            break;
          }
      }
      for (let f = from; f <= to; f++) {
        const offset = clip.offset + (f - 1) * stride,
          pivot = intoPlan(readMatrix(sample.values, offset + joint * 12));
        const translation = at(pivot),
          orientation = rot(pivot);
        const turn = orientation
          .clone()
          .multiply(orientation.clone().fromArray(q))
          .multiply(orientation.clone().invert());
        const xf = intoRig(
          new M()
            .makeTranslation(...translation.toArray())
            .multiply(new M().makeRotationFromQuaternion(turn))
            .multiply(new M().makeTranslation(...translation.negate().toArray())),
        );
        for (const i of children) {
          const j = offset + i * 12;
          writeMatrix(sample.values, j, readMatrix(sample.values, j).premultiply(xf));
        }
      }
    }
    sample.revision = (sample.revision || 0) + 1;
    loaded.set(index, sample);
    version.dirty = false;
    return sample;
  }
  function sampleAt(index) {
    const version = versions.get(index);
    if (version) return corrected(index, version);
    if (!loaded.has(index)) throw Error("正在读取动作。");
    return loaded.get(index);
  }
  function actor(stage, index) {
    const sample = sampleAt(index);
    stage.batch.samples[sample.number - 1] = sample;
    if (sample.revision) {
      const shown = stage.actor(sample.number);
      if (shown.reviewRevision !== sample.revision) {
        shown.tag = null;
        shown.reviewRevision = sample.revision;
      }
    }
    return sample.number;
  }
  function frameCount(index, variant = "RM") {
    const version = versions.get(index)?.recipe;
    if (version && variant !== version.variant) return 0;
    return source(version?.base ?? index)?.clips[variant]?.frames || 0;
  }
  function draw(stage, take, variant, frame, options, lineup = []) {
    const ids = lineup.map(item => actor(stage,item.id));
    const active = take ? actor(stage,take.id) : 0;
    stage.render(ids.length ? ids : active ? [active] : [], {
      ...options, active, mode:variant, frame:frame-1,
      offsets:new Map(lineup.map((item,i)=>[ids[i],item.offset])),
      colors:new Map(lineup.map((item,i)=>[ids[i],item.color])),
    });
  }
  function groundPath(id,variant) {
    const sample=sampleAt(id), clip=sample.clips[variant], origin=nativeOrigin(id);
    sample.paths ??= new Map();
    if (!sample.paths.has(variant)) {
      const points=[];
      for (let f=0; f<clip.frames; f++) {
        const p=at(intoPlan(readMatrix(sample.values,clip.offset+f*stride+rootIndex*12)));
        points.push([p.x,p.y,0]);
      }
      const [x,y]=points[0];
      sample.paths.set(variant,points.map(p=>[p[0]-x+origin[0],p[1]-y+origin[1],0]));
    }
    return sample.paths.get(variant);
  }
  let lastFrame;
  function readSource(sample, variant, f) {
    const s = sampleAt(sample),
      clip = s.clips[variant],
      k = f - 1;
    if (!Number.isInteger(k) || k < 0 || k >= frameCount(sample, variant))
      throw Error("参考帧超出所选版本。");
    if (
      lastFrame?.source === s &&
      lastFrame.revision === s.revision &&
      lastFrame.variant === variant &&
      lastFrame.f === f
    )
      return lastFrame.world;
    function mat(i, b) {
      const j = b + i * 12;
      return intoPlan(new M().set(...s.values.subarray(j, j + 12), 0, 0, 0, 1));
    }
    const raw = rig.bones.map((_, i) => mat(i, clip.offset + k * stride));
    const world = centerGround(raw, at(mat(rootIndex, clip.offset)));
    lastFrame = { source: s, revision: s.revision, variant, f, world };
    return world;
  }
  function jointTransform(sample, variant, f, bone) {
    const m = readSource(sample, variant, f)[indices.get(bone)];
    return { p: at(m).toArray(), q: rot(m).toArray() };
  }
  function sourceValue(sample, variant, f, lane) {
    const world = readSource(sample, variant, f);
    if (lane === "pose:body") return fullPose(world);
    const [, name, prop] = lane.split(":"),
      m = world[indices.get(name)];
    return prop === "p" ? at(m).toArray() : rot(m).toArray();
  }
  return { nativeFor, nativeOrigin, groundPath, draw, actor, sourceValue, frameCount, register, jointTransform, load, isLoaded,
    setReferenceMedia(item) { referenceMedia=item; } };
};
