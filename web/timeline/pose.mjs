/* 此模块的输入只有绑定骨架、编排文档和目标帧。镜头与播放器均不参与求姿势。 */
window.createKimodoAuthorPose = function ({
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
}) {
  const count = rig.bones.length,
    degrees = Math.PI / 180;
  const restLocal = rest.map((_, i) => localFrom(rest, i));
  const restScale = restLocal.map((m) => {
    const s = new V();
    m.decompose(new V(), quaternion(), s);
    return s;
  });
  function matrixFor(data, i) {
    return new M().compose(new V(...data.slice(0, 3)), quaternion().fromArray(data, 3), restScale[i]);
  }
  const descendants = rig.bones.map((_, ancestor) =>
    rig.bones
      .map((_, i) => {
        for (let j = i; j >= 0; j = rig.parents[j]) if (j === ancestor) return i;
        return -1;
      })
      .filter((i) => i >= 0),
  );
  function applyTree(world, index, xf) {
    for (const i of descendants[index]) world[i].premultiply(xf);
  }
  function spinTree(world, index, q) {
    const c = at(world[index]);
    applyTree(
      world,
      index,
      T(c.toArray()).multiply(new M().makeRotationFromQuaternion(q)).multiply(T(c.negate().toArray())),
    );
  }
  function aimTree(world, index, from, to) {
    if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
    spinTree(world, index, quaternion().setFromUnitVectors(from.normalize(), to.normalize()));
  }
  const chains = new Map();
  for (const name of P.ends) {
    const side = name.slice(-2),
      arm = name.startsWith("hand");
    const chain = [name, (arm ? "lowerarm" : "calf") + side, (arm ? "upperarm" : "thigh") + side].map(
      (n) => indices.get(n),
    );
    if (chain.every(Number.isInteger)) chains.set(name, chain);
  }
  function reach(world, name, goal) {
    const chain = chains.get(name);
    if (!chain) throw Error("当前角色缺少这只手或脚的 IK 关节。");
    const [i, j, k] = chain;
    const start = at(world[k]),
      mid = at(world[j]),
      end = at(world[i]),
      dir = goal.clone().sub(start);
    const a = start.distanceTo(mid),
      b = mid.distanceTo(end),
      d = P.clamp(dir.length(), Math.abs(a - b) + 1e-6, a + b - 1e-6);
    if (dir.lengthSq() < 1e-12) return;
    dir.normalize();
    const pole = mid.clone().sub(start);
    pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.lengthSq() < 1e-8)
      pole.crossVectors(dir, Math.abs(dir.z) < 0.9 ? new V(0, 0, 1) : new V(1, 0, 0));
    const x = (a * a - b * b + d * d) / (2 * d),
      elbow = start
        .clone()
        .addScaledVector(dir, x)
        .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, a * a - x * x)));
    aimTree(world, k, mid.clone().sub(start), elbow.sub(start));
    aimTree(world, j, at(world[i]).sub(at(world[j])), goal.clone().sub(at(world[j])));
  }
  function applyPart(world, name, p, q) {
    const i = indices.get(name);
    if (p && name === "pelvis") applyTree(world, i, T(new V(...p).sub(at(world[i])).toArray()));
    else if (p && P.ends.includes(name)) reach(world, name, new V(...p));
    if (q) spinTree(world, i, quaternion().fromArray(q).multiply(rot(world[i]).invert()));
  }
  function evaluate(plan, f, bodyOnly = false) {
    const goals = P.inputs(plan, f),
      full = goals["pose:body"];
    const shift = T(P.routeGuide(plan, f)).multiply(new M().makeRotationZ((goals.heading ?? 0) * degrees)),
      world = [];
    for (let i = 0; i < count; i++)
      world[i] = (rig.parents[i] < 0 ? shift : world[rig.parents[i]])
        .clone()
        .multiply(full ? matrixFor(full[i], i) : restLocal[i]);
    const ground = full && (P.pelvisGroundAt(plan, f) || goals["pose:pelvis:p"]);
    if (ground) {
      const hips = at(world[indices.get("pelvis")]);
      const place = T([ground[0] - hips.x, ground[1] - hips.y, 0]);
      shift.premultiply(place);
      for (const matrix of world) matrix.premultiply(place);
    }
    const issues = [];
    const names = Object.keys(P.parts)
      .filter((n) => indices.has(n))
      .sort((a, b) => indices.get(a) - indices.get(b));
    if (full && bodyOnly) return { world, shift, issues };
    if (full)
      for (const name of names) {
        const p = goals["pose:" + name + ":p"],
          q = goals["pose:" + name + ":r"],
          m = world[indices.get(name)];
        if (
          (p && at(m).distanceTo(new V(...p)) > 0.002) ||
          (q && rot(m).angleTo(quaternion().fromArray(q)) > 0.01)
        )
          issues.push(name);
      }
    const bodyWorld = issues.length ? world.map(matrix => matrix.clone()) : world;
    for (const name of names) {
      applyPart(world, name, goals["pose:" + name + ":p"], goals["pose:" + name + ":r"]);
    }
    return { world, bodyWorld, shift, issues };
  }
  function editedBody(plan, frame, joint, property, value) {
    const { world, shift } = evaluate(plan, frame, true);
    let position = property === "p" ? value : null;
    if (position && joint === "pelvis") {
      const hips = at(world[indices.get(joint)]);
      position = [hips.x, hips.y, position[2]];
    }
    applyPart(world, joint, position, property === "r" ? value : null);
    return fullPose(world, shift);
  }

  let lastPlan, lastFrame, result;
  function sample(plan, frame) {
    if (plan !== lastPlan || frame !== lastFrame) {
      result = evaluate(plan, frame);
      lastPlan = plan;
      lastFrame = frame;
    }
    return result;
  }
  const boneAt = (plan, f, name) => sample(plan, f).world[indices.get(name)];
  function parentWorld(plan, f, name) {
    const pose = sample(plan, f),
      parent = rig.parents[indices.get(name)];
    return parent < 0 ? pose.shift : pose.world[parent];
  }
  return {
    sample,
    editedBody,
    bodyJoint: (plan, f, name) => {
      const matrix = sample(plan, f).bodyWorld[indices.get(name)];
      return {position: at(matrix).toArray(), rotation: rot(matrix).toArray()};
    },
    canTranslate: (name) => (name === "pelvis" ? indices.has(name) : chains.has(name)),
    position: (plan, f, name) => at(boneAt(plan, f, name)).toArray(),
    rotation: (plan, f, name) => rot(boneAt(plan, f, name)).toArray(),
    parentPosition: (plan, f, name) => at(parentWorld(plan, f, name)).toArray(),
    parentRotation: (plan, f, name) => rot(parentWorld(plan, f, name)).toArray(),
    capture: (plan, f) => {
      const pose = sample(plan, f);
      return fullPose(pose.bodyWorld, pose.shift);
    },
  };
};
