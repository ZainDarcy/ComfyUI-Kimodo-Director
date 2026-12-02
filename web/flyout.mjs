// A menu lives in the browser's top layer. Its anchor and the editor keep their space.
export function bindFlyout(anchor,content,{boundary,onClose,dismissOutside=true,align="start",width}={}){
    const doc=anchor.ownerDocument,win=doc.defaultView;
    let opened=false,listeners=null,animation=0,lastPosition="";
    content.setAttribute("popover","manual");
    content.hidden=true;
    anchor.setAttribute("aria-expanded","false");
    if(!content.id)content.id="kimodo-menu-"+(++nextId);
    anchor.setAttribute("aria-controls",content.id);
    function reposition(){
        if(!opened)return;
        const a=anchor.getBoundingClientRect(),b=boundary?.getBoundingClientRect();
        if(!anchor.isConnected||!a.width||!a.height){close({restoreFocus:false});return;}
        const left=Math.max(4,b?.left??0),right=Math.min(win.innerWidth-4,b?.right??win.innerWidth);
        const top=Math.max(4,b?.top??0),bottom=Math.min(win.innerHeight-4,b?.bottom??win.innerHeight);
        if(right<=left||bottom<=top||a.right<=left||a.left>=right||a.bottom<=top||a.top>=bottom){close({restoreFocus:false});return;}
        const below=bottom-a.bottom-4,above=a.top-top-4;
        const wanted=content.scrollHeight+content.offsetHeight-content.clientHeight;
        const aboveAnchor=below<Math.min(wanted,220)&&above>below;
        const maxHeight=Math.max(1,aboveAnchor?above:below);
        const available=right-left;
        const x=Math.max(left,Math.min(align==="end"?a.right-content.offsetWidth:a.left,right-Math.min(available,content.offsetWidth)));
        const y=aboveAnchor?Math.max(top,a.top-4-Math.min(wanted,maxHeight)):a.bottom+4;
        const key=[x,y,maxHeight,available].map(Math.round).join("/");
        if(key===lastPosition)return;
        lastPosition=key;Object.assign(content.style,{left:x+"px",top:y+"px",maxHeight:maxHeight+"px",maxWidth:available+"px"});
    }
    function track(){reposition();if(opened)animation=win.requestAnimationFrame(track);}
    function close({restoreFocus=true}={}){
        if(!opened)return;
        opened=false;listeners.abort();win.cancelAnimationFrame(animation);
        const stack=layers.get(doc);stack.splice(stack.indexOf(content),1);
        if(content.matches(":popover-open"))content.hidePopover();
        content.hidden=true;anchor.setAttribute("aria-expanded","false");
        onClose?.();if(restoreFocus&&anchor.isConnected)anchor.focus({preventScroll:true});
    }
    function open(){
        if(opened)return;
        opened=true;lastPosition="";listeners=new AbortController();
        Object.assign(content.style,{position:"fixed",inset:"auto",margin:"0",boxSizing:"border-box",overflow:"auto",
            overscrollBehavior:"contain",minWidth:"0",minHeight:"0"});
        if(width)content.style.width=typeof width==="number"?width+"px":width;
        content.hidden=false;content.showPopover({source:anchor});
        if(!layers.has(doc))layers.set(doc,[]);
        layers.get(doc).push(content);
        anchor.setAttribute("aria-expanded","true");
        // Track canvas zoom and panning, which change the anchor without a layout resize.
        track();
        if(!opened)return;
        const options={capture:true,signal:listeners.signal};
        const inside=(event,element)=>event.composedPath().includes(element);
        if(dismissOutside)doc.addEventListener("pointerdown",e=>{
            if(!inside(e,anchor)&&!inside(e,content))close({restoreFocus:false});
        },options);
        doc.addEventListener("keydown",e=>{
            if(e.key==="Escape"&&opened&&!e.defaultPrevented&&layers.get(doc).at(-1)===content){
                e.preventDefault();e.stopPropagation();close();
            }
        },options);
    }
    return {open,close,toggle(){if(opened)close();else open();},reposition,
        dispose(){close({restoreFocus:false});},get opened(){return opened;}};
}
let nextId=0;
const layers=new WeakMap();
