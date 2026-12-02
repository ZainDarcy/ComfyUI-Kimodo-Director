import {BufferGeometry, Float32BufferAttribute, Mesh, Vector3} from "./vendor/three-fbx.mjs";

const up=new Vector3(0,1,0);
// The existing UE +X/+Y controls use the FBX CoordAxis/FrontAxis respectively.
// The empty scene has the same ground axes as the built-in Z-up Manny template.
const defaultAxes=[new Vector3(1,0,0),new Vector3(0,0,1),up];
const axisColors=["#ef7772","#94d67e","#82b9f8"];
const digits=["X","Y","Z"];
const rawForward=new Vector3(),column=new Vector3();
const labelSizes=new WeakMap();

function placeLabel(el,x,y,viewportWidth,viewportHeight,blocked){
    let size=labelSizes.get(el);
    if(!size){
        size=[el.offsetWidth,el.offsetHeight];
        if(size[0]&&size[1])labelSizes.set(el,size);
    }
    const [w,h]=size,targetX=x-w/2,targetY=y-h/2;
    const clampX=left=>Math.max(0,Math.min(viewportWidth-w,left));
    const clampY=top=>Math.max(0,Math.min(viewportHeight-h,top));
    const fits=(left,top)=>blocked.every(b=>left+w+2<=b.left||left>=b.right+2||top+h+2<=b.top||top>=b.bottom+2);
    let left=clampX(targetX),top=clampY(targetY);
    if(!fits(left,top)){
        let distance=Infinity;
        const xs=[left,...blocked.flatMap(b=>[b.left-w-2,b.right+2])];
        const ys=[top,...blocked.flatMap(b=>[b.top-h-2,b.bottom+2])];
        for(const xx of xs.map(clampX))for(const yy of ys.map(clampY)){
            const d=(xx-targetX)**2+(yy-targetY)**2;
            if(d<distance&&fits(xx,yy)){left=xx;top=yy;distance=d;}
        }
        if(!Number.isFinite(distance)){el.hidden=true;return;}
    }
    left=Math.round(left);top=Math.round(top);
    el.style.left=left+"px";el.style.top=top+"px";
    blocked.push({left,top,right:left+w,bottom:top+h});
}

function worldAxes(rig,orientation){
    const a=rig?.axes;
    if(!a)return defaultAxes.map(direction=>direction.clone());
    return [4,2,0].map(slot=>new Vector3().setComponent(a[slot],a[slot+1]).applyQuaternion(orientation).normalize());
}

export function guideBones(rig){
    const names=rig.bones.map(name=>name.toLowerCase().split(":").pop());
    const root=names.indexOf("root");
    const pelvis=names.findIndex(name=>name==="pelvis"||name==="hips");
    return {root,pelvis,carrier:root>=0?root:pelvis};
}

export function bindDirections(rig){
    const local={};
    for(const kind of ["root","pelvis"]){
        const v=rig.bind_forward?.[kind];
        if(v?.length===3&&v.every(Number.isFinite))local[kind]=new Vector3(...v);
    }
    return local;
}

// The readback uses row-major 3x4 world matrices in the FBX's own axes.
// Removing each rotation column's scale prevents an edited limb scale from steering the arrow.
function readHeading(values,offset,bindForward,placement,out){
    if(!bindForward)return false;
    rawForward.set(0,0,0);
    for(let j=0;j<3;j++){
        column.set(values[offset+j],values[offset+4+j],values[offset+8+j]).normalize();
        rawForward.addScaledVector(column,bindForward.getComponent(j));
    }
    out.copy(rawForward).transformDirection(placement);out.y=0;
    if(out.lengthSq()<1e-10)return false;
    out.normalize();return true;
}

function arrow(color,length,hollow){
    const p=[],shaft=.016,wing=.084,neck=length-.15;
    function tri(a,b,c){for(const [x,z] of [a,b,c,c,b,a])p.push(x,0,z);}
    function ribbon(a,b,width){
        const dx=b[0]-a[0],dz=b[1]-a[1],n=Math.hypot(dx,dz);
        const off=[dz/n*width,-dx/n*width],shift=(v,sign)=>[v[0]+off[0]*sign,v[1]+off[1]*sign];
        tri(shift(a,1),shift(a,-1),shift(b,1));tri(shift(b,1),shift(a,-1),shift(b,-1));
    }
    ribbon([0,.025],[0,hollow?length-.03:neck],hollow ? .009 : shaft);
    if(hollow){
        ribbon([-wing,neck],[0,length],.013);ribbon([wing,neck],[0,length],.013);
    }else tri([-wing,neck],[0,length],[wing,neck]);
    const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(p,3));
    const mesh=new Mesh(g);mesh.material.color.set(color);mesh.material.transparent=true;
    mesh.material.depthWrite=false;return mesh;
}

export class StageGuides{
    constructor(scene){
        this.scene=scene;this.showAxes=false;
        this.body=arrow("#78e6a9",.47,false);this.body.name="CurrentBodyHeading";
        this.root=arrow("#a5a2ff",.66,true);this.root.name="CurrentCarrierHeading";
        scene.add(this.body,this.root);this.direction=new Vector3();this.tip=new Vector3();
        this.setAxes();
    }
    setAxes(rig,orientation){
        this.directions=worldAxes(rig,orientation);
    }
    makeCompass(pane){
        const compass=document.createElement("div");
        compass.className="world-compass";compass.hidden=true;
        compass.setAttribute("role","img");compass.setAttribute("aria-label","世界坐标轴 XYZ");
        const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
        svg.setAttribute("viewBox","-32 -32 64 64");
        for(const [i,label] of digits.entries()){
            const group=document.createElementNS(ns,"g"),line=document.createElementNS(ns,"line"),text=document.createElementNS(ns,"text");
            group.setAttribute("color",axisColors[i]);group.dataset.axis=label;text.textContent=label;
            group.append(line,text);svg.append(group);
        }
        compass.append(svg);pane.append(compass);return compass;
    }
    blockedArea(pane,width,height,elements){
        const rect=pane.getBoundingClientRect(),blocked=[];
        for(const el of elements){
            const b=el.getBoundingClientRect();
            if(!b.width||!b.height||b.left>=rect.right||b.right<=rect.left||b.top>=rect.bottom||b.bottom<=rect.top)continue;
            blocked.push({left:(b.left-rect.left)*width/rect.width,right:(b.right-rect.left)*width/rect.width,
                top:(b.top-rect.top)*height/rect.height,bottom:(b.bottom-rect.top)*height/rect.height});
        }
        return blocked;
    }
    positionCompass(compass,camera,width,height,blocked){
        compass.hidden=!this.showAxes;
        if(compass.hidden)return;
        // Transform directions only. Orbiting rotates the axes; pan and zoom keep the compass in its corner.
        const groups=compass.firstChild.children;
        for(let i=0;i<groups.length;i++){
            const d=this.tip.copy(this.directions[i]).transformDirection(camera.matrixWorldInverse);
            const [line,text]=groups[i].children;
            line.setAttribute("x2",d.x*19);line.setAttribute("y2",-d.y*19);
            text.setAttribute("x",d.x*25);text.setAttribute("y",-d.y*25);
            groups[i].setAttribute("opacity",d.z<-.15?".72":"1");
        }
        blocked.push({left:width-compass.offsetWidth-8,right:width,top:0,bottom:compass.offsetHeight+8});
    }
    positionOriginLabel(label,x,y,width,height,blocked){
        placeLabel(label,x,y+14,width,height,blocked);
    }
    update(flags,actor,mode){
        this.showAxes=Boolean(flags?.axes);
        this.root.visible=this.body.visible=false;
        if(!actor||!mode)return;
        const {carrier,pelvis,root}=actor.guideBones;
        const base=actor.take.clips[mode].offset+actor.displayedIndex*actor.rig.bones.length*12;
        const place=actor.stage.matrixWorld;
        const direct=(mesh,index,local,enabled,height)=>{
            if(!enabled||index<0||!readHeading(actor.take.values,base+index*12,local,place,this.direction))return;
            mesh.position.copy(actor.positionAt(base,carrier)).applyMatrix4(place);
            mesh.position.y=height;
            mesh.rotation.y=Math.atan2(this.direction.x,this.direction.z);mesh.visible=true;
            mesh.material.opacity=.98;
        };
        direct(this.root,carrier,root>=0?actor.bindForward.root:actor.bindForward.pelvis,flags?.root,.025);
        direct(this.body,pelvis,actor.bindForward.pelvis,flags?.body,.026);
    }
    dispose(){
        for(const node of [this.root,this.body]){
            node.removeFromParent();node.geometry.dispose();node.material.dispose();
        }
    }
}
