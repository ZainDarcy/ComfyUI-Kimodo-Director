import {BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Mesh, Vector3} from "./vendor/three-fbx.mjs";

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

function lines(positions,color){
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
    return new LineSegments(geometry,new LineBasicMaterial({color}));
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

function pathGeometry(actor,mode){
    const rig=actor.rig,clip=actor.take.clips[mode],carrier=actor.guideBones.carrier;
    const frames=clip.frames;
    const stride=rig.bones.length*12,axis=new Vector3(...rig.up),scale=rig.unit_cm/100;
    const points=[];
    let total=0;
    for(let k=0;k<frames;k++){
        const p=actor.positionAt(clip.offset+k*stride,carrier).clone();
        p.addScaledVector(axis,-p.dot(axis)+.014/scale);
        if(k)total+=p.distanceTo(points[k-1]);
        points.push(p);
    }
    const vertices=[],dash=Math.max(.09/scale,total/1600),gap=dash*.52;
    const put=(a,b)=>vertices.push(a.x,a.y,a.z,b.x,b.y,b.z);
    let walked=0;
    const p=new Vector3(),q=new Vector3();
    for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],length=a.distanceTo(b);
        if(length<1e-10)continue;
        const repeat=dash+gap,phase=walked%repeat;
        let start=phase<dash?-phase:repeat-phase;
        for(;start<length;start+=repeat){
            p.lerpVectors(a,b,Math.max(0,start)/length);
            q.lerpVectors(a,b,Math.min(length,start+dash)/length);put(p,q);
        }
        walked+=length;
    }
    if(total*scale>=1e-7){
        // Keep the exact final ground position visible when it falls inside a dash gap.
        const end=points.at(-1),previous=points.findLast(point=>point.distanceToSquared(end)>1e-16);
        if(previous)put(p.lerpVectors(end,previous,Math.min(1,.018/(scale*previous.distanceTo(end)))),end);
    }else if(points.length){
        // A closed ring represents a zero-travel clip without inventing a travel direction.
        const x=new Vector3(1,0,0);if(Math.abs(x.dot(axis))>.9)x.set(0,0,1);
        x.cross(axis).normalize();const z=new Vector3().crossVectors(x,axis);
        const ring=a=>points[0].clone().addScaledVector(x,.043/scale*Math.cos(a)).addScaledVector(z,.043/scale*Math.sin(a));
        for(let i=0;i<24;i++)put(ring(i*Math.PI/12),ring((i+1)*Math.PI/12));
    }
    const geom=new BufferGeometry();geom.setAttribute("position",new Float32BufferAttribute(vertices,3));return geom;
}

export class StageGuides{
    constructor(scene){
        this.scene=scene;this.showAxes=false;
        this.body=arrow("#78e6a9",.47,false);this.body.name="CurrentBodyHeading";
        this.root=arrow("#a5a2ff",.66,true);this.root.name="CurrentCarrierHeading";
        this.path=lines([],"#61dffd");this.empty=this.path.geometry;this.path.name="ActualGroundTrajectory";
        this.path.material.transparent=true;this.path.material.depthWrite=false;this.path.matrixAutoUpdate=false;
        this.path.frustumCulled=false;
        scene.add(this.path,this.body,this.root);this.direction=new Vector3();this.tip=new Vector3();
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
        this.root.visible=this.body.visible=this.path.visible=false;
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
        if(flags?.path&&carrier>=0){
            const cache=actor.guidePaths;
            if(!cache.has(mode))cache.set(mode,pathGeometry(actor,mode));
            this.path.geometry=cache.get(mode);this.path.matrix.copy(place);
            const e=this.path.matrix.elements;e[1]=e[5]=e[9]=0;e[13]=.014;
            this.path.matrixWorldNeedsUpdate=true;
            this.path.visible=true;this.path.material.opacity=1;
        }
    }
    dispose(){
        this.path.geometry=this.empty;
        for(const node of [this.root,this.body,this.path]){
            node.removeFromParent();node.geometry.dispose();node.material.dispose();
        }
    }
}
