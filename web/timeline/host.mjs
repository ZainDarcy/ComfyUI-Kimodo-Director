import * as three from "../vendor/three-fbx.mjs";
import {Stage,parseRig,sampleColor} from "../stage.mjs";
import {createGizmo,projectHandleAxes} from "../gizmo.mjs";
import {uuid} from "../uuid.mjs";
import {attachPresetPicker} from "../presetPicker.mjs";
import {bindFlyout} from "../flyout.mjs";

window.kimodoDirectorId = uuid;
window.startDirectorHost = async function(bridge) {
    const state = bridge.state();
    const $ = id => document.getElementById(id);
    let editorEvents;
    const message = text => {
        if (editorEvents) editorEvents.say(text);
        else $("status").textContent = text;
    };
    async function json(url, options) {
        const response = await bridge.fetch(url, options);
        if (!response.ok) {
            const detail = await response.text();
            let reason;
            try { reason=JSON.parse(detail).error; } catch {}
            throw Error(reason || detail || "ComfyUI 暂时无法读取这项内容。");
        }
        return response.json();
    }
    try {
        const config = await json("/kimodo-director/config");
        const roles = [...config.roles,...state.characters];
        state.target ??= roles[0]?.value;
        state.model ??= config.models[0];
        const select = $("character");
        if (!roles.length) select.add(new Option("选择角色…",""));
        for (const role of roles) select.add(new Option(role.name,role.value));
        select.add(new Option("导入角色 FBX…","upload"));
        select.value = state.target || "";
        const role = bridge.libraryRole || state.target;
        const review = bridge.review;
        const displayRole = review?.target || role;
        const libraryCharacter = $("libraryCharacter");
        libraryCharacter.add(new Option("全部角色", ""));
        for (const item of roles) libraryCharacter.add(new Option(item.name,item.value));
        const targetMenu = $("reviewCharacter");
        for (const item of roles) targetMenu.add(new Option(item.name,item.value));
        targetMenu.add(new Option("导入角色 FBX…","upload"));
        targetMenu.value = displayRole;
        attachPresetPicker($("phraseTools"), $("phraseDraft"));
        const modelSelect = $("model");
        function modelProblem() {
            if (config.models.includes(state.model)) return "";
            if (!config.models.length) return "当前没有可用的动作模型。安装 Kimodo 模型后刷新画布即可生成。";
            return "原先选择的模型已不可用。请重新选择本次生成使用的模型。";
        }
        function showModels() {
            const problem = modelProblem();
            modelSelect.replaceChildren();
            if (problem) {
                const option = new Option(state.model ? state.model + "（不可用）" : "暂无可用模型", "");
                option.disabled = true;
                modelSelect.add(option);
            }
            for (const name of config.models) modelSelect.add(new Option(name, name));
            modelSelect.value = problem ? "" : state.model;
            modelSelect.disabled = !config.models.length;
            $("modelProblem").textContent = problem;
            $("modelProblem").hidden = !problem;
        }
        showModels();
        const frameRate = () => config.frameRates?.[state.model];
        const showRate = () => {
            const field = $("timelineRate"), rate = frameRate();
            field.textContent = rate ? rate + " fps" : window.KimodoPlan.fps + " fps";
            field.title = rate ? "所选模型的生成帧率" : "导演台时间线帧率";
        };
        showRate();
        modelSelect.onchange = () => {
            state.model = modelSelect.value;
            showModels();
            showRate();
            editorEvents?.clearMessage();
            bridge.changed();
        };
        const file = document.createElement("input");
        file.type = "file"; file.accept=".fbx"; file.hidden=true;
        document.body.append(file);
        let importingForReview = false;
        file.onchange = async () => {
            const f = file.files[0];
            if (!f) return;
            try {
                const role = await json("/kimodo-director/character?"+new URLSearchParams({name:f.name}),{method:"POST",body:f});
                if (!state.characters.some(r=>r.value===role.value)) state.characters.push(role);
                if (importingForReview) {
                    bridge.changed();
                    changeReviewTarget(role.value);
                    return;
                }
                state.target=role.value; bridge.changed(); bridge.reload();
            } catch (e) { message(e.message); }
        };
        select.onchange = () => {
            if (select.value==="upload") { select.value=state.target || ""; importingForReview=false; file.click(); return; }
            state.target=select.value; bridge.changed(); bridge.reload();
        };
        if (!state.target) {
            $("generationSettings").onclick = ()=>$("requestPanel").showModal();
            $("closeRequest").onclick = $("doneSettings").onclick = ()=>$("requestPanel").close();
            throw Error("请在视窗的角色菜单导入 FBX。");
        }
        const roleQuery = "?"+new URLSearchParams({target:displayRole});
        const [rig, meshResponse] = await Promise.all([json("/kimodo-director/character/bind"+roleQuery),bridge.fetch("/kimodo-director/character/mesh"+roleQuery)]);
        if (!meshResponse.ok) throw Error("角色网格读取失败。");
        // Read in the viewport's realm. FBXLoader checks embedded image buffers with instanceof.
        const mesh = await new Response(meshResponse.body).arrayBuffer();
        rig.displayName = roles.find(item=>item.value===displayRole)?.name || "当前角色";
        const labels = {...window.KimodoPlan.parts,spine_01:"下脊柱",spine_02:"腰椎",spine_03:"中脊柱",spine_04:"上脊柱",
            neck_01:"颈",neck_02:"上颈",clavicle_l:"左锁骨",clavicle_r:"右锁骨",ball_l:"左前掌",ball_r:"右前掌"};
        rig.poseControls=rig.bones.flatMap((bone,index)=>labels[bone] && rig.soma_map[bone] ? [{index,label:labels[bone]}] : []);
        const originalRig=displayRole===role ? rig : await json("/kimodo-director/character/bind?"+new URLSearchParams({target:role}));
        const authorRig=state.target===displayRole ? rig : state.target===role ? originalRig :
            await json("/kimodo-director/character/bind?"+new URLSearchParams({target:state.target}));
        let authorPose;
        function editBasis(r,bone) {
            const i=r.bones.indexOf(bone);
            if(i<0)throw Error("此角色没有修改所需的关节 · "+bone);
            const f=new three.Vector3(...r.forward).normalize(), u=new three.Vector3(...r.up).normalize();
            const right=f.clone().cross(u).normalize(), M=three.Matrix4;
            const axes=new M().set(...f.toArray(),0,...right.toArray(),0,...u.toArray(),0,0,0,0,1);
            const bind=new M().set(...r.bind_matrices[i].flat());
            return new M().extractRotation(axes.clone().multiply(bind).multiply(axes.clone().invert()));
        }
        function convertChanges(changes,toOwner=false) {
            if(displayRole===role)return changes;
            return changes.map(change=>{
                const map=editBasis(rig,change.bone).invert().multiply(editBasis(originalRig,change.bone));
                if(toOwner)map.invert();
                const q=new three.Group().quaternion.fromArray(change.q);
                const m=map.clone().multiply(new three.Matrix4().makeRotationFromQuaternion(q)).multiply(map.invert());
                return {...change,q:q.setFromRotationMatrix(m).normalize().toArray()};
            });
        }
        const doc = () => state.documents[role] ??= {};
        const takes = JSON.parse(JSON.stringify(doc().media || []));
        const url = m => "/kimodo-director/run/"+state.workspace+"/"+m.job;
        function register(info, document) {
            const media = info.target===role ? takes : [...(document.media || [])];
            const batch = info.takes.map(item => ({id:info.id+"/"+item.number,job:info.id,number:item.number,clips:item.clips}));
            for (const item of batch) if (!media.some(m=>m.id===item.id)) media.push(item);
            document.media=[...media];
            return batch;
        }
        let events;
        const owner = id => Object.keys(state.documents).find(key =>
            state.documents[key].records?.some(r => r.id===id || r.takes?.some(t=>t.id===id)));
        let targetChange=0;
        async function changeReviewTarget(target) {
            const current = editorEvents?.selection();
            if (!current) return;
            const token=++targetChange;
            const item=takes.find(t=>t.id===current.base);
            if(!item)return;
            targetMenu.setAttribute("aria-busy","true");
            message("正在准备角色预览…");
            try {
                const path=url(item)+"/"+item.number+"/poses?"+new URLSearchParams({target});
                const response=await bridge.fetch(path,{method:"HEAD"});
                if(!response.ok)throw Error("此角色未能读取该动作，请检查角色骨架。");
                if(current.bones?.length){
                    const bind=await json("/kimodo-director/character/bind?"+new URLSearchParams({target}));
                    const missing=current.bones.find(b=>!bind.bones.includes(b));
                    if(missing)throw Error("所选角色缺少修改关节 · "+missing);
                }
                const view=editorEvents.selection();
                if(token===targetChange && view?.id===current.id)bridge.browse(role,{...view,target});
            } catch(e){if(token===targetChange)message(e.message);}
            finally{if(token===targetChange)targetMenu.removeAttribute("aria-busy");}
        }
        targetMenu.onchange = () => {
            if (targetMenu.value === "upload") {
                targetMenu.value=displayRole; importingForReview=true; file.click();
            } else { const target=targetMenu.value;targetMenu.value=displayRole;changeReviewTarget(target); }
        };
        let shelfSources=[], shelfRecords=[];
        const workflow = {
            review, displayRole, role, owner, convertChanges, editDrafts:bridge.editDrafts, progress:bridge.progress,
            get authorRole(){return state.target;},
            get authorName(){return roles.find(item=>item.value===state.target)?.name || "当前角色";},
            targetPlan(){return state.documents[state.target]?.plan || window.KimodoPlan.blank();},
            async transferPose(source,lane,values) {
                if (source === state.target) return values;
                return json("/kimodo-director/character/pose",{method:"POST",headers:{"Content-Type":"application/json"},
                    body:JSON.stringify({source,target:state.target,lane,values})});
            },
            saveTargetPose(entry){
                const d=state.documents[displayRole] ??= {};
                d.records=[...(d.records || []),entry];bridge.changed();
            },
            restoreSource(id){bridge.browse(role,{id,target:role,frame:1,restore:true});},
            allRecords(local) {
                const other=Object.entries(state.documents).filter(([key])=>key!==role);
                const refs=[local,...other.map(([,d])=>d.records)];
                if(refs.length!==shelfSources.length || refs.some((x,i)=>x!==shelfSources[i])){
                    shelfSources=refs;
                    shelfRecords=[...local,...other.flatMap(([owner,d])=>(d.records||[]).map(r=>({...JSON.parse(JSON.stringify(r)),owner})))];
                }
                return shelfRecords;
            },
            openRecord(record, candidate) {
                const key=owner(record.id);
                if (!key || (key===role && displayRole===role)) return false;
                bridge.browse(key,{id:candidate?.id || record.id,target:key,frame:1,variant:candidate?.variant || "RM",restore:!candidate});
                return true;
            },
            changeRecords(rows,previous) {
                for(const [key,d] of Object.entries(state.documents)) {
                    if(key===role) continue;
                    const ids=new Set((d.records||[]).map(r=>r.id));
                    for(const r of previous) if(r.owner===key) ids.add(r.id);
                    d.records=rows.filter(r=>r.owner===key || ids.has(r.id)).map(r=>{const {owner,...rest}=r;return rest});
                }
                bridge.changed();
                return rows.filter(r=>!r.owner || r.owner===role);
            },
            read:()=>JSON.parse(JSON.stringify(doc())),
            authorPoseIssues(plan,frame) {
                authorPose ??= window.createKimodoPoseSpace(three,authorRig).author;
                return authorPose.sample(plan,frame).issues;
            },
            authorRequest(localPlan) {
                const authored = role === state.target && displayRole === role ? localPlan : state.documents[state.target]?.plan;
                const snapshot=authored===localPlan ? authored : authored ? JSON.parse(JSON.stringify(authored)) : window.KimodoPlan.blank();
                return window.KimodoRecords.request(snapshot,state.target,state.model,window.KimodoPlan);
            },
            get libraryOpen(){return Boolean(bridge.libraryRole);},
            get authorFrame(){return bridge.authorFrame;},
            returnToAuthor:placement=>bridge.leaveLibrary(placement),
            takePlacement:()=>bridge.takePlacement(),
            editThisRole() { if (bridge.libraryRole) { bridge.editRole(role); select.value = role; } },
            projects:()=>state.projects || [],
            addProject(name) {
                state.projects ??= [];
                if (!state.projects.includes(name)) { state.projects.push(name); bridge.changed(); }
            },
            write(value) { state.documents[role] = JSON.parse(JSON.stringify({...value,media:doc().media || []})); bridge.changed(); },
            attach(editor) {
                editorEvents=editor;
                const R = window.KimodoRecords, P = window.KimodoPlan;
                events = {...editor,
                    build(showIssues) {
                        return editor.build(showIssues, role !== state.target || displayRole !== role);
                    },
                    queued(req, snapshot) {
                        if (req.target===role) return editor.queued(req,snapshot);
                        const targetDoc=state.documents[req.target] ??= {};
                        if (R.queue(targetDoc,req,snapshot)) bridge.changed();
                    },
                    accepted(seed,target) {
                        if (target===role) return editor.accepted(seed);
                        const settings=state.documents[target]?.plan?.settings;
                        if(settings && !settings.fixed && settings.seed===seed){
                            settings.seed=P.randomSeed(seed); bridge.changed();
                        }
                    },
                    failed(id,error) {
                        const key=Object.keys(state.documents).find(k=>state.documents[k].jobs?.some(j=>j.id===id));
                        if(!key || key===role)return editor.failed(id,error);
                        const job=state.documents[key].jobs.find(j=>j.id===id);
                        job.submitted=false;job.error=error;bridge.changed();
                    },
                    received(info,snapshot) {
                        const d=state.documents[info.target] ??= {};
                        if(d.records?.some(r=>r.id===info.id))return;
                        const media=register(info,d);
                        const original=snapshot ?? d.jobs?.find(j=>j.id===info.id)?.plan;
                        if(info.target===role)return editor.external(info,original,media);
                        R.queue(d,info,original);
                        const job=d.jobs.find(j=>j.id===info.id);
                        const record={...job,type:"生成记录",takes:R.resultTakes(job,media),error:null};
                        d.jobs=d.jobs.filter(j=>j!==job);
                        d.records=[...(d.records || []),record];
                        bridge.changed();
                        editor.refreshLibrary();
                    },
                };
                bridge.attach(events);
            },
        };
        const generation = {
            frameRate,
            modelProblem,
            submit: request => bridge.submit(request),
            convertChanges,
            loadNative(item) { return json(url(item)+"/"+item.number+"/native"); },
            async loadMedia(item) {
                const response = await bridge.fetch(url(item)+"/"+item.number+"/poses?"+new URLSearchParams({target:displayRole}));
                if (!response.ok) throw Error((await response.text()) || "角色预览未能载入。");
                return {buffer:await response.arrayBuffer(), clips:JSON.parse(response.headers.get("X-Kimodo-Clips")),
                    origin:JSON.parse(response.headers.get("X-Kimodo-Origin"))};
            },
            async export(take, mode) {
                const source=takes.find(t=>t.id===(take.recipe?.base ?? take.id));
                if (!source) throw Error("找不到这条动作。");
                const result=await json(url(source)+"/export",{method:"POST",headers:{"Content-Type":"application/json"},
                    body:JSON.stringify({target:displayRole,characterName:rig.displayName,number:source.number,mode,changes:convertChanges(take.recipe?.changes || [])})});
                return {path:[result.subfolder,result.filename].join("/"), name:result.filename,
                    url:bridge.url("/view?"+new URLSearchParams({type:"output",...result}))};
            },
        };
        await window.startKimodoDirector({...three,Stage,parseRig,sampleColor,createGizmo,projectHandleAxes,bindFlyout,workflow,generation},{rig,mesh,takes});
        async function resume() {
            const jobs = Object.values(state.documents).flatMap(d=>d.jobs || []).filter(j=>j.submitted && !j.error);
            if (!jobs.length) return;
            const queue = await json("/queue");
            const active = new Set();
            for (const entry of [...queue.queue_running,...queue.queue_pending]) {
                for (const n of Object.values(entry[2])) {
                    if (n.class_type === "KimodoDirector" && n.inputs.arrangement) {
                        try { active.add(JSON.parse(n.inputs.arrangement).id); } catch {}
                    }
                }
            }
            let later = false;
            for (const job of jobs) {
                const result = await bridge.fetch("/kimodo-director/run/"+state.workspace+"/"+job.id);
                if (result.ok) events.received(await result.json(), job.plan);
                else if (active.has(job.id)) later = true;
                else if (result.status === 404) events.failed(job.id, "ComfyUI 队列中已找不到这次生成，可以重新生成。");
            }
            if (later) setTimeout(()=>resume().catch(e=>message(e.message)), 2500);
        }
        await resume();
    } catch (error) {
        $("viewState").textContent = "角色尚未就绪";
        message(error.message);
    }
};
