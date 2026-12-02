import {
    Scene, Group, PerspectiveCamera, WebGLRenderer, Vector3, Matrix4, Color,
    HemisphereLight, DirectionalLight, GridHelper, BufferGeometry, Float32BufferAttribute,
    LineBasicMaterial, LineSegments, Mesh, OrbitControls, FBXLoader, LoadingManager,
} from "./vendor/three-fbx.mjs";
import {StageGuides,guideBones,bindDirections} from "./stageGuides.mjs";

const palette = [0x45d4f0,0xff9a57,0x9ca3fa,0x96cca1,0xf09eb3,0xe7ce78,0xa7c7fb,0xbba4de,0xc4d588,0xf0c7b5,0x68ae91,0xed938d,0xd2a1d7,0x73abc9,0xcbb28e,0xece7a1];
export const sampleColor = n => "#" + palette[(n - 1) % palette.length].toString(16).padStart(6, "0");
const upAxis = new Vector3(0, 1, 0);
const arrowLength = .28; // A small neutral-pose marker at the scene origin, in metres.
function viewportProjection(camera,width,height){
    camera.aspect=width/height;
    camera.fov=2*Math.atan(Math.tan(35*Math.PI/360)/Math.min(1,camera.aspect))*180/Math.PI;
    camera.updateProjectionMatrix();
}
const whitePixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC";

export async function parseRig(buffer) {
    if (!buffer) return null;
    const manager = new LoadingManager();
    const embeddedUrls = new Set();
    manager.setURLModifier(url => {
        if (url.startsWith("blob:")) {
            embeddedUrls.add(url);
            return url;
        }
        return url.startsWith("data:") ? url : whitePixel;
    });
    let loading = false;
    const finished = new Promise(resolve => { manager.onStart=()=>{loading=true;}; manager.onLoad=resolve; });
    let model;
    try {
        model = new FBXLoader(manager).parse(buffer, "");
        if (loading) await finished;
    } finally {
        for (const url of embeddedUrls) URL.revokeObjectURL(url);
    }
    const lods = new Map();
    model.traverse(o => {
        if (!o.isMesh) return;
        const lod = /^(.*)[_.-]LOD(\d+)$/i.exec(o.name);
        if (lod) {
            const group = lods.get(lod[1]) || [];
            group.push([Number(lod[2]),o]); lods.set(lod[1],group);
        }
        const colors=o.geometry.getAttribute("color");
        // Unreal meshes can carry an all-zero paint mask in the vertex color channel.
        if (colors && !colors.array.some((v,i)=>i%colors.itemSize<3 && v!==0)) o.geometry.deleteAttribute("color");
        for (const mat of [].concat(o.material || [])) {
            if (!o.geometry.hasAttribute("color")) mat.vertexColors=false;
            for (const [key,texture] of Object.entries(mat)) {
                if (texture?.isTexture && (!texture.image || texture.image.src===whitePixel || texture.image.naturalWidth===0)) {
                    mat[key]=null;texture.dispose();
                }
            }
            mat.needsUpdate=true;
        }
    });
    for (const group of lods.values()) {
        const best=Math.min(...group.map(([level])=>level));
        for (const [level,o] of group) if (level!==best) o.visible=false;
    }
    return model;
}

function releaseRig(model) {
    const resources = new Set();
    model?.traverse(o => {
        if (o.geometry) resources.add(o.geometry);
        if (o.skeleton) resources.add(o.skeleton);
        for (const mat of [].concat(o.material || [])) {
            resources.add(mat);
            for (const value of Object.values(mat)) if (value?.isTexture) resources.add(value);
        }
    });
    for (const resource of resources) resource.dispose();
}

// Geometry and textures are shared. Each take needs its own bones, bind matrices and tint.
function cloneRig(template) {
    const model = template.clone(true), source = [], copies = [];
    template.traverse(o => source.push(o));
    model.traverse(o => copies.push(o));
    const lookup = new Map(source.map((o, i) => [o, copies[i]]));
    const materials = new Map();
    function localMaterial(mat) {
        if (!materials.has(mat)) materials.set(mat, mat.clone());
        return materials.get(mat);
    }
    for (let i = 0; i < copies.length; i++) {
        const o = copies[i], original = source[i];
        if (!o.isMesh) continue;
        o.frustumCulled = false;
        o.material = Array.isArray(original.material) ? original.material.map(localMaterial) : localMaterial(original.material);
        if (o.isSkinnedMesh) {
            const skeleton = original.skeleton.clone();
            skeleton.bones = original.skeleton.bones.map(b => lookup.get(b));
            o.bind(skeleton, original.bindMatrix);
        }
    }
    return {model, materials};
}

class Actor {
    constructor(batch, take, guideRig) {
        this.take = take;
        this.rig = batch.rig;
        this.stage = new Group();
        this.stage.quaternion.setFromUnitVectors(new Vector3(...batch.rig.up), upAxis);
        this.stage.scale.setScalar(batch.rig.unit_cm / 100);
        this.guideBones=guideRig.bones;
        this.bindForward=guideRig.forward;
        this.root=this.guideBones.carrier>=0?this.guideBones.carrier:0;
        this.driven = new Map();
        if (batch.template) {
            const {model, materials} = cloneRig(batch.template);
            this.model = model;
            this.materials = materials;
            this.stage.add(model);
            model.traverse(o => {
                if (!o.isBone) return;
                const name = (o.userData.originalName || o.name).split(":").pop().toLowerCase();
                const idx = this.rig.original_bones.indexOf(name);
                if (idx != null && idx >= 0) { this.driven.set(o, idx); o.matrixAutoUpdate = false; }
            });
            if (!this.driven.size) throw Error("没有找到可驱动目标网格的骨骼。");
        }
        this.edges = [];
        batch.rig.parents.forEach((p, i) => {
            if(p>=0 && !/^(ik_|interaction$|center_of_mass$|weapon_)/.test(batch.rig.bones[i]))this.edges.push(p,i);
        });
        const g = new BufferGeometry();
        g.setAttribute("position", new Float32BufferAttribute(new Float32Array(this.edges.length * 3), 3));
        this.lines = new LineSegments(g, new LineBasicMaterial({depthTest:false}));
        this.lines.frustumCulled = false;
        this.lines.renderOrder = 4;
        this.stage.add(this.lines);
        this.stage.matrixAutoUpdate=false;
        this.native = new Matrix4();
        this.world = new Matrix4();
        this.point = new Vector3();
        this.rootPosition = new Vector3();
    }
    positionAt(offset, bone) {
        const v = this.take.values, i = offset + bone * 12;
        return this.point.set(v[i+3], v[i+7], v[i+11]);
    }
    sampleFrame(mode,frame){return Math.max(0,Math.min(frame,this.take.clips[mode].frames-1));}
    pose(mode, frame, ghost, bones, offset, color) {
        const clip=this.take.clips[mode], k=this.sampleFrame(mode,frame), base=clip.offset+k*this.rig.bones.length*12;
        this.displayedIndex=k;this.displayedMode=mode;
        const tag=[mode,k,ghost,bones,offset?.x||0,offset?.z||0,color].join("-");
        if(tag===this.tag)return;
        this.tag=tag;
        const origin=this.positionAt(clip.offset,this.root).applyQuaternion(this.stage.quaternion).multiplyScalar(this.stage.scale.x);
        this.stage.position.set((offset?.x||0)-origin.x,0,(offset?.z||0)-origin.z);
        this.stage.matrix.compose(this.stage.position,this.stage.quaternion,this.stage.scale);
        this.stage.matrixWorldNeedsUpdate=true;
        this.stage.updateWorldMatrix(true, false);
        this.rootPosition.copy(this.positionAt(base, this.root)).applyMatrix4(this.stage.matrixWorld);

        const tint = color || (ghost ? sampleColor(this.take.number) : null);
        if (this.ghost !== ghost || this.tint !== tint) {
            this.ghost = ghost;
            this.tint = tint;
            for (const [original, mat] of this.materials || []) {
                if (mat.color) {
                    mat.color.copy(original.color);
                    if (tint) mat.color.lerp(new Color(tint), .82);
                }
                if (mat.emissive) {
                    mat.emissive.copy(original.emissive);
                    if (tint) mat.emissive.add(new Color(tint).multiplyScalar(ghost ? .15 : .05));
                }
                mat.transparent = ghost || original.transparent;
                mat.opacity = original.opacity * (ghost ? .48 : 1);
                mat.depthWrite = !ghost && original.depthWrite;
                mat.needsUpdate = true;
            }
        }
        this.model?.traverse(o => {
            const idx = this.driven.get(o);
            if (idx !== undefined) {
                const i = base + idx * 12, a = this.take.values;
                this.native.set(a[i],a[i+1],a[i+2],a[i+3], a[i+4],a[i+5],a[i+6],a[i+7], a[i+8],a[i+9],a[i+10],a[i+11], 0,0,0,1);
                this.world.multiplyMatrices(this.stage.matrixWorld, this.native);
                o.matrix.copy(o.parent.matrixWorld).invert().multiply(this.world);
                o.matrixWorldNeedsUpdate = true;
            }
            o.updateWorldMatrix(false,false);
        });
        this.lines.visible = bones || !this.model;
        if (this.lines.visible) {
            this.lines.material.color.set(tint || 0xd0eee4);
            const attr = this.lines.geometry.getAttribute("position");
            this.edges.forEach((bone,i) => { const p = this.positionAt(base,bone); attr.setXYZ(i,p.x,p.y,p.z); });
            attr.needsUpdate = true;
        }
    }
    dispose() {
        this.model?.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
        for (const mat of this.materials?.values() || []) mat.dispose();

        this.lines.geometry.dispose(); this.lines.material.dispose(); this.stage.removeFromParent();
    }
}

function makeGroundArrow() {
    const points = [], indices = [];
    function vertex(x, z) {
        const index = points.length / 3;
        points.push(x, 0, z);
        return index;
    }
    // Users can orbit underneath the grid as well as above it.
    function triangle(a,b,c) { indices.push(a,b,c,c,b,a); }
    const neck = arrowLength - .075;
    for (let i = 0; i < 32; i++) {
        const angle = i*Math.PI/16, x = Math.cos(angle), z = Math.sin(angle);
        const rim = vertex(x*.033, z*.033), inner = vertex(x*.023, z*.023);
        const next = (rim + 2) % 64;
        triangle(rim,inner,next);
        triangle(inner,next+1,next);
    }
    const left = vertex(-.009,.028), right = vertex(.009,.028);
    const leftNeck = vertex(-.009,neck), rightNeck = vertex(.009,neck);
    triangle(left,right,leftNeck);
    triangle(right,rightNeck,leftNeck);
    triangle(vertex(-.045,neck),vertex(.045,neck),vertex(0,arrowLength));
    const geometry = new BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
    const arrow = new Mesh(geometry);
    arrow.material.color.setHex(0xffce77);
    arrow.name = "RigForwardAtWorldOrigin";
    arrow.position.y = .005; // Just above the grid; feet can still occlude it.
    arrow.visible = false;
    return arrow;
}

export class Stage {
    constructor(view, pane, invalidate) {
        this.canvas = new WebGLRenderer({antialias:true, alpha:false});
        this.canvas.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.canvas.domElement.setAttribute("aria-label","目标 FBX 动画");
        view.prepend(this.canvas.domElement);
        this.view = view;
        this.scene = new Scene();
        this.scene.background = new Color(0x181e24);
        this.grid = new GridHelper(16, 64, 0x657987, 0x364751);
        this.forwardMarker = makeGroundArrow();
        this.rigForward = new Vector3();
        this.labelPoint = new Vector3();
        this.scene.add(this.grid, this.forwardMarker, new HemisphereLight(0xffffff,0x92979d,1.15));
        this.guides=new StageGuides(this.scene);
        this.guideHud=view.querySelectorAll("#notice,.viewportTitle,#viewState");
        for (const [color, power, xyz] of [[0xffffff,1.65,[-2,4,3]], [0xffffff,0.65,[2,2,-2]]]) {
            const light = new DirectionalLight(color,power); light.position.set(...xyz); this.scene.add(light);
        }
        const camera = new PerspectiveCamera(35,1,.025,250);
        const orbit = new OrbitControls(camera,pane);
        const label = document.createElement("span");
        label.className = "rig-forward-label";
        label.textContent = "初始正前方";
        label.style.transform = "none";
        label.setAttribute("aria-label", "从世界原点指向骨架绑定姿势的正前方");
        label.hidden = true;
        pane.append(label);
        this.viewCamera = {camera,orbit,label,compass:this.guides.makeCompass(pane)};
        orbit.addEventListener("change",invalidate);
        this.actors = new Map();
    }
    cameraView() {
        const {camera, orbit} = this.viewCamera;
        return {eye:camera.position.toArray(),target:orbit.target.toArray()};
    }
    restoreCameraView(view) {
        if (!view) return;
        const {camera, orbit} = this.viewCamera;
        camera.position.fromArray(view.eye);
        orbit.target.fromArray(view.target);
        orbit.update();
    }
    projectedBoneSegments(number, mode, frame) {
        const actor=this.actor(number),{camera,orbit}=this.viewCamera;
        const {bones,parents}=actor.rig,clip=actor.take.clips[mode];
        const offset=clip.offset+(actor.displayedIndex??actor.sampleFrame(mode,frame))*bones.length*12;
        const width=orbit.domElement.clientWidth,height=orbit.domElement.clientHeight;
        const editable=bones.map(bone=>!/(^ik_|^root$|^weapon_|^interaction$|^center_of_mass$|twist|corrective|_end$|(?:^|_)(?:bck|fwd|out|in|bulge|pec|scap|latissimus|bicep|tricep|kneeback)(?:_|$))/i.test(bone));
        const points=bones.map((_,i)=>{
            const p=actor.positionAt(offset,i).applyMatrix4(actor.stage.matrixWorld).project(camera);
            return {x:(1+p.x)*width/2,y:(1-p.y)*height/2,z:p.z};
        });
        const result=[],hasChild=new Set();
        for(let i=0;i<bones.length;i++){
            const parent=parents[i];
            if(!editable[i]||!editable[parent])continue;
            const a=points[parent],b=points[i];
            if(a.z< -1||a.z>1||b.z< -1||b.z>1)continue;
            result.push({bone:bones[parent],a,b});hasChild.add(parent);
        }
        bones.forEach((bone,i)=>{
            const p=points[i];
            if(editable[i]&&!hasChild.has(i)&&p.z>=-1&&p.z<=1)result.push({bone,a:p,b:p});
        });
        return result;
    }
    clear() {
        this.guides.update(null,null);
        this.guides.setAxes();
        for (const a of this.actors.values()) a.dispose();
        this.actors.clear();
        releaseRig(this.batch?.template);
        this.batch = null;
        this.guideRig = null;

        this.forwardMarker.visible = false;

        this.viewCamera.label.hidden = this.viewCamera.compass.hidden = true;
    }
    attach(batch) {
        const bones=guideBones(batch.rig);
        const guideRig={bones,forward:bindDirections(batch.rig)};
        const first=new Actor(batch,batch.samples[0],guideRig);
        this.clear(); this.batch = batch;
        this.guideRig=guideRig;
        this.actors.set(1,first);this.scene.add(first.stage);
        this.rigForward.set(...batch.rig.forward).applyQuaternion(first.stage.quaternion);
        this.rigForward.y = 0;
        this.rigForward.normalize();
        this.guides.setAxes(batch.rig,first.stage.quaternion);
        this.forwardMarker.rotation.y = Math.atan2(this.rigForward.x, this.rigForward.z);
        this.forwardMarker.visible = true;
        this.home();
    }
    actor(number) {
        if (!this.actors.has(number)) {
            const a = new Actor(this.batch,this.batch.samples[number-1],this.guideRig);
            this.scene.add(a.stage); this.actors.set(number,a);
        }
        return this.actors.get(number);
    }
    home(fitPose=false) {
        if (!this.batch) return;
        const a = this.actor(1), mode="RM", frame=fitPose ? 1 : 0;
        let lo = Infinity, hi = -Infinity;
        const min=new Vector3(Infinity,Infinity,Infinity), max=new Vector3(-Infinity,-Infinity,-Infinity);
        if (!fitPose) { min.set(0,0,0); max.set(0,0,0); }
        a.pose(mode,frame,false,false);
        const base=a.take.clips[mode].offset+a.sampleFrame(mode,frame)*a.rig.bones.length*12;
        for(let i=0;i<a.rig.bones.length;i++){
            if(fitPose&&/^(root$|ik_|center_of_mass$|interaction$|weapon_)/i.test(a.rig.bones[i]))continue;
            const position=a.positionAt(base,i).applyMatrix4(a.stage.matrixWorld),y=position.y;
            if(fitPose){min.min(position);max.max(position);}
            lo=Math.min(lo,y);hi=Math.max(hi,y);
        }
        if(fitPose&&!Number.isFinite(lo)){this.home();return;}
        const h=Math.max(.2,hi-lo), dir=this.rigForward.clone();
        dir.applyAxisAngle(upAxis,Math.PI/6);
        const point=new Vector3();
        min.x-=h*.28;min.z-=h*.28;max.x+=h*.28;max.z+=h*.28;min.y=Math.min(min.y,lo)-h*.08;max.y=Math.max(max.y,hi)+h*.10;
        const focus=new Vector3().addVectors(min,max).multiplyScalar(.5);
        const eye=dir.addScaledVector(upAxis,.23).normalize(), right=new Vector3().crossVectors(upAxis,eye).normalize();
        const vertical=new Vector3().crossVectors(eye,right), slope=Math.tan(35*Math.PI/360);
        let distance=h;
        for(const x of [min.x,max.x]) for(const y of [min.y,max.y]) for(const z of [min.z,max.z]) {
            point.set(x,y,z).sub(focus);
            distance=Math.max(distance,point.dot(eye)+Math.max(Math.abs(point.dot(right)),Math.abs(point.dot(vertical)))/slope);
        }
        const {camera,orbit}=this.viewCamera;
        orbit.target.copy(focus);
        camera.position.copy(focus).addScaledVector(eye,distance*1.04);
        orbit.minDistance=h*.12; orbit.maxDistance=h*45; orbit.update();
    }
    render(ids, state) {
        if (!this.batch) return;
        const w=this.view.clientWidth, h=this.view.clientHeight;
        if (!w || !h) return;
        if (this.width!==w || this.height!==h) {this.width=w;this.height=h;this.canvas.setSize(w,h,false);}
        const {mode,frame,active,bones}=state;
        this.forwardMarker.visible=Boolean(this.batch)&&(state.guides?.origin??true);
        const c=this.viewCamera;
        for (const actor of this.actors.values()) actor.stage.visible=false;
        for (const id of ids) {
            const a=this.actor(id); a.stage.visible=true;if(a.model)a.model.visible=!state.bonesOnly;
            a.pose(mode,state.frameFor?.(id)??frame,ids.length>1 && id!==active,bones||state.bonesOnly,state.offsets?.get(id) ?? (id===active ? state.activeOffset : null),state.colors?.get(id));
        }
        const tracked = ids.includes(active) ? active : ids[0];
        const a=tracked && this.actors.get(tracked);
        this.guides.update(state.guides,a,mode);
        this.canvas.setViewport(0,0,w,h);
        viewportProjection(c.camera,w,h);
        this.canvas.render(this.scene,c.camera);
        const blocked=this.guides.blockedArea(c.orbit.domElement,w,h,this.guideHud);
        this.guides.positionCompass(c.compass,c.camera,w,h,blocked);

        const tip=this.labelPoint.copy(this.rigForward).multiplyScalar(arrowLength);
        tip.y=this.forwardMarker.position.y;
        tip.project(c.camera);
        c.label.hidden=!this.forwardMarker.visible || tip.z < -1 || tip.z > 1 || Math.abs(tip.x)>1 || Math.abs(tip.y)>1;
        if(!c.label.hidden){
            this.guides.positionOriginLabel(c.label,(tip.x+1)*w/2,(1-tip.y)*h/2,w,h,blocked);
        }
    }
    dispose() {
        this.clear();
        const c=this.viewCamera; c.orbit.dispose();c.label.remove();c.compass.remove();

        this.guides.dispose();
        this.forwardMarker.geometry.dispose();this.forwardMarker.material.dispose();
        this.grid.geometry.dispose();this.grid.material.dispose();this.canvas.dispose();this.canvas.forceContextLoss();
        this.canvas.domElement.remove();
    }
}
