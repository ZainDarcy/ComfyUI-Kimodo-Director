/* The batch owns its candidates. Visibility and the active take are separate view choices. */
window.createKimodoComparison = function ({$, current, playback, choose, clear, render, say, sampleColor}) {
  let peers=[], visible=new Set(), generation=0, signature="";
  const ready=new Set(), native=new Map();
  function load(item) {
    const token=generation, player=playback();
    if (!player) return;
    player.load(item.id).then(()=>{
      if(token!==generation) return;
      ready.add(item.id);
      render();
    }).catch(e=>{ if(token===generation){setVisible([...visible].filter(id=>id!==item.id));say(e.message);} });
  }
  function reset() {generation++; peers=[]; ready.clear(); native.clear(); visible.clear(); signature="";}
  function group(items,selected,keep,previous) {
    if(keep && peers.some(c=>c.id===selected.id)) return;
    reset();
    peers=items.length ? items : [selected];
    visible=new Set(previous || peers.map(c=>c.id));
    for(const c of peers) if(visible.has(c.id)) load(c);
  }
  function select(id) {
    const item=peers.find(c=>c.id===id);
    if(item && visible.has(id) && !current().draft) choose(item,peers);
  }
  function setVisible(ids) {
    const before=visible; visible=new Set(ids);
    for(const c of peers) if(visible.has(c.id) && !before.has(c.id)) load(c);
    if (!visible.has(current().take?.id)) {
      const next=peers.find(item=>visible.has(item.id));
      if (next) choose(next,peers,true);
      else clear();
    }
    render();
  }
  const ordinal=(c,i)=>Number((c.recipe?.base || c.id).split("/").at(-1)) || i+1;
  function actors() {
    const s=current();
    if(!s.review || s.draft) return [];
    return peers.flatMap((c,i)=>{
      if(!visible.has(c.id)) return [];
      if(!ready.has(c.id) || !playback().frameCount(c.id,s.variant)) return [];
      if(s.native && !native.has(c.id)) {
        const token=generation; native.set(c.id,null);
        playback().nativeFor(c.id).then(m=>{if(token===generation){native.set(c.id,m);render();}})
          .catch(e=>{if(token===generation){setVisible([...visible].filter(id=>id!==c.id));say(e.message);}});
      }
      return [{...c, order:i, size:peers.length, ordinal:ordinal(c,i), native:native.get(c.id)}];
    });
  }
  function panel() {
    const s=current(), field=$("candidateVisibility");
    field.hidden=!s.review || s.draft || !peers.length;
    if(field.hidden) return;
    const stamp=JSON.stringify(peers.map(c=>[c.id,c.name]));
    const host=$("candidateChecks");
    if(stamp!==signature || !host.childElementCount){
      signature=stamp;host.replaceChildren();
      for(const [i,c] of peers.entries()){
        const label=document.createElement("label"), input=document.createElement("input");
        label.style.setProperty("--take-color",peers.length>1 ? sampleColor(ordinal(c,i)) : "#b8c7d2");
        input.type="checkbox";input.value=c.id;
        input.onchange=()=>{const v=new Set(visible);if(input.checked)v.add(c.id);else v.delete(c.id);setVisible(v);};
        label.append(input,document.createTextNode(c.name));host.append(label);
      }
    }
    for(const input of host.querySelectorAll("input")) {
      input.checked=visible.has(input.value);
      input.parentElement.classList.toggle("viewing",input.value===s.take?.id);
    }
    $("soloCandidate").disabled=!s.take;
  }
  $("soloCandidate").onclick=()=>{if(current().take)setVisible([current().take.id]);};
  $("allCandidates").onclick=()=>setVisible(peers.map(c=>c.id));
  function refreshPeers(items) {
    if(!peers.length)return;
    const previous=new Set(peers.map(item=>item.id));
    const nextIds=new Set(items.map(item=>item.id));
    for (const id of visible) if (!nextIds.has(id)) visible.delete(id);
    peers=items;
    for (const item of peers) if (!previous.has(item.id)) {
      visible.add(item.id);
      if (!ready.has(item.id)) load(item);
    }
  }
  return {group,reset,select,actors,panel,refreshPeers,visible:()=>[...visible],groupSize:()=>peers.length, allVisibleReady:()=>[...visible].every(id=>ready.has(id)), hasGroup:()=>Boolean(peers.length)};
};
