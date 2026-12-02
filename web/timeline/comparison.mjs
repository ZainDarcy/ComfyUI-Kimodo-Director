/* The batch owns its candidates. Visibility and the active take are separate view choices. */
window.createKimodoComparison = function ({current, playback, choose, render, say}) {
  let peers=[], visible=new Set(), generation=0;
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
  function reset() {generation++; peers=[]; ready.clear(); native.clear(); visible.clear();}
  function group(items,selected,keep,previous) {
    if(keep && peers.some(c=>c.id===selected.id)) return;
    reset();
    peers=items.length ? items : [selected];
    visible=new Set(previous || peers.map(c=>c.id));
    for(const c of peers) if(visible.has(c.id)) load(c);
  }
  function select(id) {
    const item=peers.find(c=>c.id===id);
    const s=current();
    if(item && !s.draft && item.id!==s.take?.id) choose(item,peers,true);
  }
  function setVisible(ids) {
    const before=visible; visible=new Set(ids);
    for(const c of peers) if(visible.has(c.id) && !before.has(c.id) && !ready.has(c.id)) load(c);
    render();
  }
  const ordinal=(c,i)=>Number((c.recipe?.base || c.id).split("/").at(-1)) || i+1;
  function candidates() {
    const s=current();
    if(!s.review || s.draft) return [];
    return peers.map((c,i)=>{
      const shown=visible.has(c.id), available=Boolean(playback().frameCount(c.id,s.variant));
      const loaded=ready.has(c.id) && available;
      if(shown && loaded && s.native && !native.has(c.id)) {
        const token=generation; native.set(c.id,null);
        playback().nativeFor(c.id).then(m=>{if(token===generation){native.set(c.id,m);render();}})
          .catch(e=>{if(token===generation){native.delete(c.id);setVisible([...visible].filter(id=>id!==c.id));say(e.message);}});
      }
      return {...c, order:i, size:peers.length, ordinal:ordinal(c,i), shown, loaded, available, native:native.get(c.id)};
    });
  }
  function toggle(id) {
    const ids=new Set(visible);
    if(ids.has(id)) ids.delete(id); else ids.add(id);
    setVisible(ids);
  }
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
  return {group,reset,select,candidates,toggle,solo:()=>setVisible([current().take.id]),showAll:()=>setVisible(peers.map(c=>c.id)),refreshPeers,visible:()=>[...visible],groupSize:()=>peers.length, allVisibleReady:()=>[...visible].every(id=>ready.has(id)), hasGroup:()=>Boolean(peers.length)};
};
