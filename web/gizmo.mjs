// Bone and scene manipulators both project a constant-screen-size set of 3D axes.
const ns="http://www.w3.org/2000/svg";
const colors=["#ee6262","#83d36a","#67a9ff"];
export function projectHandleAxes(camera,pane,origin,basis){
    const project=v=>{
        const p=v.clone().project(camera);
        return [(1+p.x)*pane.clientWidth/2,(1-p.y)*pane.clientHeight/2];
    };
    const center=project(origin),dist=origin.distanceTo(camera.position);
    const length=2*dist*Math.tan(camera.fov*Math.PI/360)*54/Math.max(1,pane.clientHeight);
    const dirs=basis.map(axis=>project(origin.clone().addScaledVector(axis,length)).map((v,i)=>v-center[i]));
    return {center,length,dirs};
}
function element(tag,attrs){
    const node=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    return node;
}
export function createGizmo(view,pane,onEdit,options={}){
    const svg=element("svg",{"aria-label":options.label||"骨骼变换操纵器"});
    Object.assign(svg.style,{position:"absolute",inset:"0",width:"100%",height:"100%",pointerEvents:"none",zIndex:3,overflow:"hidden"});
    const drawing=element("g",{"aria-hidden":"true"}),controls=element("g",{}),handles=new Map();
    svg.append(drawing,controls);view.append(svg);
    let activeDrag,model,visible;
    function stopDrag(){
        const drag=activeDrag;
        if(!drag)return;
        activeDrag=null;drag.listeners.abort();
        if(svg.hasPointerCapture(drag.id))svg.releasePointerCapture(drag.id);
        svg.style.cursor="";
        return drag;
    }
    function cancel(){
        const drag=stopDrag();
        if(drag?.started)onEdit(null,false,drag.model);
    }
    function handle(shape,axis){
        const key=model.tool+" "+axis;visible.add(key);
        const prior=handles.get(key);
        if(prior){
            for(const attr of shape.attributes)prior.setAttribute(attr.name,attr.value);
            shape=prior;
        }else{handles.set(key,shape);controls.append(shape);}
        const names=model.axisNames,action=model.tool==="move"?"移动":"旋转";
        const name=Array.isArray(axis)?
            "在 "+axis.map(i=>names[i]).join("、")+" 平面移动":action+" "+names[axis]+" 轴";
        const hint=Array.isArray(axis)?"左右键沿第一轴，上下键沿第二轴微调":"方向键微调，Shift 加大步长";
        shape.dataset.axis=axis;shape.setAttribute("role","button");shape.setAttribute("tabindex","0");
        shape.setAttribute("aria-label",name);shape.setAttribute("aria-description",hint);
        let title=shape.querySelector("title");
        if(!title){title=element("title",{});shape.append(title);}
        title.textContent=name+" · "+hint;
        shape.onkeydown=e=>{
            if(activeDrag||e.altKey||e.ctrlKey||e.metaKey||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
            e.preventDefault();e.stopPropagation();
            const m=model,positive=e.key==="ArrowRight"||e.key==="ArrowUp",step=(positive?1:-1)*(e.shiftKey?10:1);
            const i=Array.isArray(axis)?axis[e.key==="ArrowUp"||e.key==="ArrowDown"?1:0]:axis;
            let value;
            if(m.tool==="move"){
                const amount=step*(m.keyStep||.01);
                value=m.axes[i].map(component=>component*amount);
            }else{value=[0,0,0];value[i]=step*Math.PI/180;}
            options.start?.(m);onEdit({value},true,m,i);
        };
        shape.style.pointerEvents=Array.isArray(axis)?"all":"stroke";shape.style.cursor="grab";shape.style.touchAction="none";
        shape.onpointerdown=e=>{
            if(e.button!==0 || e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || activeDrag)return;
            e.preventDefault();e.stopPropagation();pane.closest("section")?.focus({preventScroll:true});
            svg.setPointerCapture(e.pointerId);
            const rect=svg.getBoundingClientRect();
            const listeners=new AbortController();
            activeDrag={axis,x:e.clientX,y:e.clientY,zoom:rect.width/svg.clientWidth,model,id:e.pointerId,listeners,started:false};
            svg.style.cursor="grabbing";
            window.addEventListener("blur",cancel,{signal:listeners.signal});
            window.addEventListener("keydown",key=>{
                if(key.key==="Escape"){key.preventDefault();key.stopImmediatePropagation();cancel();return;}
                const drag=activeDrag;
                if(!drag?.started||!drag.model.exactDistance||Array.isArray(drag.axis)||key.ctrlKey||key.metaKey||key.altKey)return;
                const typed=drag.typed||"";
                if(key.key==="Enter"&&typed){
                    key.preventDefault();key.stopImmediatePropagation();
                    if(drag.model.exactDistance(drag.axis,typed))emitExact(drag,true);
                }else if((key.key==="Backspace"&&typed)||/^[0-9.\-]$/.test(key.key)||(typed&&/^[ cm]$/i.test(key.key))){
                    key.preventDefault();key.stopImmediatePropagation();
                    drag.typed=key.key==="Backspace"?typed.slice(0,-1):(typed+key.key).slice(0,16);
                    if(drag.typed)emitExact(drag,false);
                    else motion(drag.lastEvent,false);
                }
            },{capture:true,signal:listeners.signal});
        };
    }
    function update(next){
        drawing.replaceChildren();visible=new Set();model=next;
        if(!model){controls.replaceChildren();handles.clear();return;}
        const {center:c,dirs,tool,rings}=model;
        if(tool==="move"){
            for(const [u,v] of [[0,1],[1,2],[2,0]]){
                if(model.visibleAxes && (!model.visibleAxes.includes(u)||!model.visibleAxes.includes(v)))continue;
                const a=dirs[u],b=dirs[v];
                if(Math.abs(a[0]*b[1]-a[1]*b[0])<260)continue;
                const points=[[.12,.12],[.4,.12],[.4,.4],[.12,.4]].map(([s,t])=>
                    [c[0]+s*a[0]+t*b[0],c[1]+s*a[1]+t*b[1]].join(",")).join(" ");
                const square=element("polygon",{points,fill:colors[3-u-v],"fill-opacity":.34,stroke:colors[3-u-v]});
                handle(square,[u,v]);square.style.pointerEvents="all";
            }
        }
        for(let i=0;i<3;i++){
            if(model.visibleAxes&&!model.visibleAxes.includes(i))continue;
            const d=dirs[i],x=c[0]+d[0],y=c[1]+d[1],color=colors[i];
            if(tool==="rotate"){
                const path=rings[i].map((p,j)=>(j?"L":"M")+p.join(" ")).join(" ")+" Z";
                drawing.append(element("path",{d:path,stroke:color,"stroke-width":2.6,fill:"none"}));
                handle(element("path",{d:path,stroke:"transparent","stroke-width":10,fill:"none"}),i);
            }else{
                drawing.append(element("line",{x1:c[0],y1:c[1],x2:x,y2:y,stroke:color,"stroke-width":3.5}));
                const head=element("path",{d:"M 0 -5 L 11 0 L 0 5 Z",transform:"translate("+x+" "+y+") rotate("+Math.atan2(d[1],d[0])*180/Math.PI+")",fill:color});
                drawing.append(head);
                if(model.axisNames?.[i]){
                    const n=Math.max(1,Math.hypot(...d));
                    const word=element("text",{x:x+18*d[0]/n,y:y+18*d[1]/n,"text-anchor":"middle","dominant-baseline":"central",fill:color,stroke:"#14212b","stroke-width":3,"paint-order":"stroke", "font-size":12,"font-weight":700});
                    word.textContent=model.axisNames[i];drawing.append(word);
                }
                handle(element("line",{x1:c[0]+d[0]*.23,y1:c[1]+d[1]*.23,x2:x+d[0]*.15,y2:y+d[1]*.15,stroke:"transparent","stroke-width":16}),i);
            }
        }
        for(const [key,node] of handles)if(!visible.has(key)){node.remove();handles.delete(key);}
    }
    function emitExact(drag,final){
        const value=drag.model.exactDistance(drag.axis,drag.typed);
        if(final&&!value){cancel();return;}
        if(final)stopDrag();
        onEdit({value:value||drag.lastValue},final,drag.model,drag.axis,drag.typed);
    }
    function motion(event,final){
        const drag=activeDrag;if(!drag || event.pointerId!==drag.id)return;
        const dx=(event.clientX-drag.x)/drag.zoom,dy=(event.clientY-drag.y)/drag.zoom;
        const {axis,model:m}=drag,tool=m.tool;
        if(!drag.started && Math.hypot(dx,dy)<2){
            if(final){stopDrag();options.tap?.(event);}
            return;
        }
        if(!drag.started){drag.started=true;options.start?.(m);}
        drag.lastEvent=event;
        if(drag.typed){emitExact(drag,final);return;}
        let value;
        if(Array.isArray(axis)){
            const [u,v]=axis,a=m.dirs[u],b=m.dirs[v],det=a[0]*b[1]-a[1]*b[0];
            const s=(dx*b[1]-dy*b[0])/det,t=(a[0]*dy-a[1]*dx)/det;
            value=m.axes[u].map((x,j)=>(s*x+t*m.axes[v][j])*m.length);
        }else{
            const d=m.dirs[axis],den=d[0]*d[0]+d[1]*d[1];
            const projected=den>16?(dx*d[0]+dy*d[1])/den:-dy/55;
            if(tool==="move")value=m.axes[axis].map(v=>v*projected*m.length);
            if(tool==="rotate"){
                const rect=svg.getBoundingClientRect(),cx=rect.left+m.center[0]*drag.zoom,cy=rect.top+m.center[1]*drag.zoom;
                const a=Math.atan2(drag.y-cy,drag.x-cx),b=Math.atan2(event.clientY-cy,event.clientX-cx);
                let angle=Math.atan2(Math.sin(b-a),Math.cos(b-a))*m.signs[axis];
                if(Math.abs(m.depth[axis])<.18)angle=(dx-dy)/65;
                value=m.axes[axis].map(v=>v*angle);
            }
        }
        if(final)stopDrag();
        drag.lastValue=value;
        onEdit({value},final,m,axis);
    }
    svg.onpointermove=e=>motion(e,false);
    svg.onpointerup=e=>motion(e,true);
    svg.onpointercancel=svg.onlostpointercapture=e=>{if(activeDrag?.id===e.pointerId)cancel();};
    return {update,owns:el=>svg.contains(el),dispose(){cancel();svg.remove();}};
}
