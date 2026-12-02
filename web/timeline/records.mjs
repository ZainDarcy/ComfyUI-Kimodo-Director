/* 一次生成只有一份编排快照。查看哪条候选、播放到哪一帧属于回放状态。 */
window.KimodoRecords = (() => {
  function title(plan) {
    if (plan.name && plan.name !== "未命名编排") return plan.name;
    return plan.text.find((cue) => cue.text.trim())?.text.trim() || "未命名编排";
  }

  function candidates(record) {
    if (record.type !== "生成记录")
      return record.type === "样片" ? [record] : [];
    return record.takes.map((take) => ({
      ...take,
      type: "样片",
      batch: record.id,
      plan: record.plan,
      seed: record.sampling.seed,
    }));
  }

  function search(record, query) {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const date = record.createdAt && new Date(record.createdAt);
    const content = [
      record.name,
      record.meta,
      record.type === "样片" ? record.seed : record.sampling?.seed,
      date && date.toLocaleDateString("zh-CN"),
      date &&
        [
          date.getFullYear(),
          String(date.getMonth() + 1).padStart(2, "0"),
          String(date.getDate()).padStart(2, "0"),
        ].join("-"),
      record.plan?.text.map((k) => k.text).join(" "),
      record.takes?.map((t) => t.name).join(" "),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return words.every((word) => content.includes(word));
  }

  function request(plan, target, model, P) {
    const settings = plan.settings;
    const record = {
      id: P.id(),
      name: title(plan), target, model,
      ...(plan.project ? {project:plan.project} : {}),
      type: "待生成",
      createdAt: Date.now(),
      plan: P.copy(plan),
      sampling: {
        seed:settings.seed,
        num_samples: settings.count,
        diffusion_steps: settings.steps,
        text_cfg: settings.guidance,
      },
    };
    if (Object.keys(plan.tracks).some((l) => !l.startsWith("object:") && P.keys(plan, l).length))
      record.sampling.constraint_cfg = settings.constraintGuidance ?? 2;
    return record;
  }
  function queue(doc, request, snapshot) {
    if (doc.jobs?.some(job => job.id === request.id) || doc.records?.some(r => r.id === request.id)) return false;
    (doc.jobs ??= []).push({
      id:request.id, type:"待生成", name:snapshot ? title(snapshot) : "生成的动作",
      target:request.target, model:request.model, plan:snapshot, sampling:request.sampling,
      ...(snapshot?.project ? {project:snapshot.project} : {}),
      createdAt:Date.now(), submitted:true,
    });
    return true;
  }
  function resultTakes(record, media) {
    if (media.length!==record.sampling.num_samples) throw Error("收到的动作个数与这次生成设置不一致。");
    return media.map(m=>{
      if (!m.clips.RM?.frames || !m.clips.IP?.frames) throw Error("这条动作缺少角色回放文件。");
      return {id:m.id,name:"动作 "+m.number};
    });
  }
  function generationInput(record, P) {
    const { plan, sampling, id } = record,
      conditions = [];
    for (let f = 1; f <= plan.frames; f++) {
      const {values, issues} = P.evaluate(plan, f);
      if (issues.length) throw Error(issues[0].message);
      if (Object.keys(values).length) {
        const row = { frame: f, values };
        const ground = values["pose:body"] && P.pelvisGroundAt(plan, f);
        if (ground) row.pelvisGround = ground;
        conditions.push(row);
      }
    }
    const clips = plan.text.map((k, i) => ({
      ...P.textRange(plan, i),
      text: k.text,
    }));
    const request = {
      id,
      target:record.target,
      model:record.model,
      frames: plan.frames,
      fps: P.fps,
      clips,
      conditions,
      sampling: { ...sampling },
    };
    if (clips.length > 1) request.transitionFrames = Math.min(plan.settings.transition ?? 5, P.maxTransition(plan));
    return P.copy(request);
  }
  return { title, candidates, search, request, queue, resultTakes, generationInput };
})();
