// The same normalized timing curve drives the graph, the character and model-frame sampling.
window.editRouteTiming = function (dialog, link, start, end, current, update, close, title, undo) {
  const P = window.KimodoPlan;
  let knots = P.copy(P.curveKnots(link)), selected = 0, drag = null;
  let frame = P.clamp(current, start, end), edits = 0;
  const W = 360, H = 124, pad = 12;
  dialog.innerHTML = `<header><strong>行进曲线</strong><output></output><button aria-label="关闭行进曲线">×</button></header>
    <svg viewBox="-12 -12 384 148" role="group" aria-label="编辑行进曲线" tabindex="0"></svg>
    <div class="timingAxis"><span>第 ${start} 帧 · 起点 0%</span><span>第 ${end} 帧 · 终点 100%</span></div>
    <div class="timingTools"><button data-mode="linear">匀速</button><button data-mode="ease">缓入缓出</button><button data-add>加点</button><button data-del>删点</button><button data-flat>放平切线</button><button data-undo>撤销</button></div>`;
  dialog.querySelector("strong").textContent = title;
  dialog.setAttribute("aria-label", title);
  const svg = dialog.querySelector("svg"), output = dialog.querySelector("output");
  svg.setAttribute("aria-label", "编辑" + title);
  dialog.querySelector("header button").setAttribute("aria-label", "关闭" + title);
  function shape(tag, attrs) {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
    return el;
  }
  const at = k => [k.x*W, (1-k.y)*H];
  const settings = () => ({mode:"custom", knots:P.copy(knots)});
  function commit(values = settings()) {
    edits = Math.min(60, edits + 1);
    update(values, frame, true);
  }
  function redraw() {
    svg.replaceChildren();
    const curve = settings(), u = (frame-start)/(end-start);
    output.textContent = "第 " + frame + " 帧 · " + Math.round(100*P.progress(curve,u)) + "%";
    for (const y of [0,H/2,H]) shape("line",{x1:0,x2:W,y1:y,y2:y,class:"gridLine"});
    shape("polyline",{points:Array.from({length:121},(_,i) => i*W/120 + "," + H*(1-P.progress(curve,i/120))).join(" "),class:"timingLine"});
    shape("line",{x1:u*W,x2:u*W,y1:0,y2:H,class:"timingCursor"});
    dialog.querySelector("[data-undo]").disabled = edits === 0;
    const key = knots[selected];
    for (const dir of [-1,1]) {
      const neighbor = knots[selected+dir];
      if (!neighbor) continue;
      const span = Math.min(.12, Math.abs(neighbor.x-key.x)*.33);
      const [x,y] = at(key);
      const cx = x+dir*span*W, cy = P.clamp(y-dir*span*key.slope*H,-pad+3,H+pad-3);
      shape("line",{x1:x,y1:y,x2:cx,y2:cy,class:"tangentLine"});
      shape("circle",{cx,cy,r:5,class:"tangentKnob","data-tangent":dir});
    }
    knots.forEach((k,i) => {
      const [x,y] = at(k);
      shape("circle",{cx:x,cy:y,r:6,"data-knot":i,class:i===selected?"timingKey chosen":"timingKey"});
    });
    dialog.querySelector("[data-del]").disabled = selected === 0 || selected === knots.length-1;
  }
  function point(e) {
    const v = new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return {x:P.clamp(v.x/W,0,1), y:P.clamp(1-v.y/H,0,1)};
  }
  const atFrame = x => Math.round(x*(end-start))+start;
  function add(x,y) {
    frame = atFrame(x); x = (frame-start)/(end-start);
    const existing = knots.findIndex(k => Math.abs(k.x-x)<1e-6);
    if (existing >= 0) { selected=existing; redraw(); return; }
    const i = knots.findIndex(k => k.x>x);
    knots.splice(i,0,{x,y,slope:0}); selected=i;
    commit(); redraw();
  }
  svg.onpointerdown = e => {
    if (e.button !== 0) return;
    const data = e.target.dataset, pt = point(e);
    if (data.knot == null && data.tangent == null) {
      frame=atFrame(pt.x); update(settings(),frame,false); redraw(); return;
    }
    if (data.knot != null) selected = Number(data.knot);
    frame = atFrame(knots[selected].x);
    drag = {handle:data.tangent!=null, saved:P.copy(knots), changed:false};
    svg.setPointerCapture(e.pointerId); svg.focus(); redraw(); e.preventDefault();
  };
  svg.onpointermove = e => {
    if (!drag) return;
    const pt=point(e), key=knots[selected];
    if (drag.handle) {
      const dx=pt.x-key.x;
      if (Math.abs(dx) < .008) return;
      key.slope=P.clamp((pt.y-key.y)/dx,-16,16);
    } else if (selected>0 && selected<knots.length-1) {
      const left=atFrame(knots[selected-1].x)+1, right=atFrame(knots[selected+1].x)-1;
      if(left>right) return;
      frame=P.clamp(atFrame(pt.x),left,right);
      key.x=(frame-start)/(end-start); key.y=pt.y;
    } else return;
    drag.changed=true; update(settings(),frame,false); redraw();
  };
  svg.onpointerup = () => { if (drag?.changed) commit(); drag=null; redraw(); };
  svg.onpointercancel = () => { if (drag) { knots=drag.saved; drag=null; update(settings(),frame,false); redraw(); } };
  svg.ondblclick = e => { const pt=point(e); add(pt.x,pt.y); };
  dialog.querySelector("[data-add]").onclick = () => {
    const x=(frame-start)/(end-start); add(x,P.progress(settings(),x));
  };
  dialog.querySelector("[data-del]").onclick = () => {
    if (selected<1 || selected===knots.length-1) return;
    knots.splice(selected--,1); commit(); redraw();
  };
  dialog.querySelector("[data-flat]").onclick = () => {knots[selected].slope=0; commit(); redraw();};
  dialog.querySelector("[data-undo]").onclick = () => {
    if (!edits) return;
    knots=P.copy(P.curveKnots(undo())); selected=Math.min(selected,knots.length-1); edits--; redraw();
  };
  for (const btn of dialog.querySelectorAll("[data-mode]")) btn.onclick=() => {
    const mode=btn.dataset.mode; knots=P.curveKnots({mode}); selected=0;
    commit({mode,knots:undefined}); redraw();
  };
  dialog.onkeydown=e => {
    if (e.key==="Delete" || e.key==="Backspace") { e.preventDefault(); dialog.querySelector("[data-del]").click(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="z") { e.preventDefault(); dialog.querySelector("[data-undo]").click(); }
    e.stopPropagation();
  };
  dialog.querySelector("header button").onclick=()=>dialog.close();
  dialog.onclose=close; dialog.showModal(); redraw();
};
