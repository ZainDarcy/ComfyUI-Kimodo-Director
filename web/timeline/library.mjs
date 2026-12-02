/* The shelf lists records. All motion playback belongs to the workspace player. */
window.createKimodoLibrary = function(api) {
  const { $, node, button } = api, R = window.KimodoRecords;
  const shelf = $("motionShelf"), list = $("assetList");
  let filter = "all", project = "", removed = null;
  const manager = node("div", "shelfMenu");
  manager.popover = "auto";
  manager.setAttribute("aria-label","管理记录");
  document.body.append(manager);
  let visibleRecords, visibleItem, visibleProject;
  function show(next) {
    const opening = next && shelf.hidden;
    if (!next && manager.matches(":popover-open")) manager.hidePopover();
    shelf.hidden = !next;
    $("workArea").classList.toggle("withShelf",next);
    $("libraryMode").setAttribute("aria-expanded",String(next));
    if (next && (opening || visibleRecords !== api.records() || visibleItem !== api.current()?.id ||
                 visibleProject !== project)) refresh();
  }
  function projectOptions(select, value, all) {
    select.replaceChildren(new Option(all ? "全部项目" : "未归入项目", ""));
    for (const name of api.projects()) select.add(new Option(name, name));
    if (!all) select.add(new Option("＋ 新项目…", "#new"));
    select.value = value;
  }
  function chooseProject(select, currentName, apply) {
    if (select.value !== "#new") { apply(select.value); return; }
    select.value = currentName;
    const dialog = document.createElement("dialog"), form = node("form");
    const name = node("input"); name.required = true; name.maxLength = 80;
    name.setAttribute("aria-label","项目名称"); name.placeholder = "项目名称";
    const confirm = node("button", "primary", "创建项目"); confirm.type = "submit";
    form.append(name, confirm, button("取消", () => dialog.close()));
    form.onsubmit = e => {
      e.preventDefault(); const value = name.value.trim();
      if (!value || value === "#new") return;
      api.addProject(value); dialog.close(); apply(value);
    };
    dialog.append(form); document.body.append(dialog);
    dialog.onclose = () => dialog.remove(); dialog.showModal(); name.focus();
  }
  function update(id, change) {
    const records = api.records().map(r => {
      if (r.id === id) return {...r,...change};
      if (r.takes?.some(t=>t.id===id))
        return {...r,takes:r.takes.map(t=>t.id===id ? {...t,...change} : t)};
      return r;
    });
    if (api.write(records)) { refresh(); api.changed(); }
  }
  function remove(item) {
    const rows=api.records(), index=rows.findIndex(r=>r.id===item.id || r.takes?.some(t=>t.id===item.id));
    if (index<0) return;
    const parent=rows[index], pos=parent.takes?.findIndex(t=>t.id===item.id) ?? -1;
    const next=rows.slice();
    if (pos>=0 && parent.takes.length>1) next[index]={...parent,takes:parent.takes.filter(t=>t.id!==item.id)};
    else next.splice(index,1);
    if (!api.write(next)) return;
    removed={parent,index,pos,item};
    manager.hidePopover();
    const group = next.find(r => r.id === parent.id);

    const nearby = group || next.findLast(r => R.candidates(r).length);
    const peers = nearby ? R.candidates(nearby) : [];
    api.removed(item,peers[Math.min(Math.max(pos,0),peers.length-1)],peers);
    refresh(); api.changed();
  }
  function undo() {
    const {parent,index,pos,item}=removed, rows=api.records().slice();
    const current=rows.findIndex(r=>r.id===parent.id);
    if (current>=0 && pos>=0) {
      const takes=rows[current].takes.slice(); takes.splice(pos,0,parent.takes[pos]); rows[current]={...rows[current],takes};
    } else rows.splice(Math.min(index,rows.length),0,parent);
    if (api.write(rows)) { removed=null; refresh(); api.changed(); }
  }
  function manage(item,parent,trigger) {
    const name=node("input"); name.value=item.name; name.setAttribute("aria-label","记录名称");
    name.onchange=()=>{if(name.value.trim()) update(item.id,{name:name.value.trim()});};
    const project=node("select"); project.setAttribute("aria-label","作品所属项目");
    projectOptions(project,item.project ?? parent.project ?? "",false);
    project.onchange=()=>chooseProject(project,item.project ?? parent.project ?? "",value=>update(item.id,{project:value}));
    manager.replaceChildren(name,project,button("从动作库移除",()=>remove(item),{icon:"trash",cls:"danger"}));
    manager.showPopover({source:trigger});
    const rect = trigger.getBoundingClientRect(), width=manager.offsetWidth, height=manager.offsetHeight;
    manager.style.left = Math.max(4,Math.min(innerWidth-width-4,rect.right-width)) + "px";
    manager.style.top = (rect.bottom+height+4 <= innerHeight ? rect.bottom+2 : Math.max(4,rect.top-height-2)) + "px";
  }
  function activate(item,parent) {
    if (item.type==="生成记录") {
      const peers=R.candidates(item);
      const first=filter==="favorites" ? peers.find(c=>c.starred) || peers[0] : peers[0];
      if (first && !api.openRecord(item,first)) api.openTake(first,peers);
    } else if (item.type==="姿势") api.place(item);
    else if(api.openRecord(parent,item.type==="样片" ? item : null)) return;
    else if (item.type==="样片") api.openTake(item,R.candidates(parent));
    else if (item.type==="编排") api.restore(item);
    if (matchMedia("(max-width:720px)").matches) api.collapse();
  }
  function refresh() {
    if (shelf.hidden) return;
    for(const b of shelf.querySelectorAll("[data-filter]")) b.setAttribute("aria-pressed",String(b.dataset.filter===filter));
    const records = api.records();
    const batches = records.filter(r => r.type === "生成记录");
    const latest = batches.reduce((last,r) => !last || r.createdAt > last.createdAt ? r : last,null);
    const query=$("searchAssets").value;
    visibleRecords=records; visibleItem=api.current()?.id; visibleProject=project;
    projectOptions($("projectFilter"),project,true);
    list.replaceChildren();
    const ordered=[...records].sort((a,b)=>Number(b===latest)-Number(a===latest) || b.createdAt-a.createdAt);
    for (const r of ordered) {
      const children=R.candidates(r), role=$("libraryCharacter").value;
      if(role && role!==api.owner(r.id)) continue;
      if(filter==="favorites" && !r.starred && !children.some(c=>c.starred)) continue;
      if(project && r.project!==project && !children.some(c=>c.project===project)) continue;
      if(!R.search(r,query)) continue;
      const row=node("div","shelfItem");

      const choice=button("",()=>activate(r,r),{title:r.name});
      choice.append(node("strong","",r.name));
      const stamp=new Date(r.createdAt).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
      const meta=node("small","recordMeta");
      if(r===latest) meta.append(node("span","recentMark","最新"));
      meta.append(document.createTextNode([r.type==="生成记录"?children.length+" 个候选":r.type,stamp].join(" · ")));
      choice.append(meta);
      choice.dataset.record=r.id;
      choice.setAttribute("aria-current",String(api.current()?.id===r.id || children.some(c=>c.id===api.current()?.id)));
      row.append(choice,button(r.starred?"★":"☆",()=>update(r.id,{starred:!r.starred}),{cls:"favorite",title:r.starred?"取消收藏":"收藏"}),
                 button("⋯",e=>manage(r,r,e.currentTarget),{title:"管理 · "+r.name}));
      list.append(row);
    }
    if(!list.childElementCount) list.append(node("p","meta",query || project ? "没有匹配的记录" : filter==="favorites" ? "还没有收藏的动作" : "还没有生成记录"));
    const bar=$("recordUndo"); bar.hidden=!removed; bar.replaceChildren();
    if(removed) bar.append(button("撤销移除 · "+removed.item.name,undo));
  }
  for (const b of shelf.querySelectorAll("[data-filter]")) b.onclick=()=>{filter=b.dataset.filter; refresh();};
  $("libraryCharacter").onchange=refresh;
  $("searchAssets").oninput=refresh;
  $("projectFilter").onchange=e=>{project=e.target.value;refresh();};
  function latest(id) {
    filter = "all";
    project = "";
    $("libraryCharacter").value="";
    $("searchAssets").value = "";
    refresh();
  }
  return {show, refresh, update, latest, manage, projectOptions, chooseProject};
};
