import {app} from "../../scripts/app.js";
import {api} from "../../scripts/api.js";
import {uuid} from "./uuid.mjs";

const typeName = "KimodoDirector";
let partialSubmissions = 0;
function mount(node) {
    const input = node.widgets.find(w => w.name === "arrangement");
    if (!input || node.widgets.some(w => w.name === "director_desk")) return;
    const fresh = !node.properties.kimodo_director;
    input.hidden = true;
    input.options = {...input.options, hidden:true};
    input.type = "hidden";
    input.computeSize = () => [0, -4];
    const frame = document.createElement("iframe");
    frame.allowFullscreen=true;
    frame.title = "Kimodo 导演台";
    frame.style.cssText = "display:block;width:100%;height:100%;min-height:520px;border:0;background:#202928";
    const widget = node.addDOMWidget("director_desk", "KIMODO_DIRECTOR", frame, {
        serialize:false, hideOnZoom:false, getMinHeight:()=>520, getValue:()=>undefined, setValue:()=>{},
        onDraw(widget) {
            // LiteGraph gives a widget's stored width precedence over the resized node.
            if (widget.width != null && widget.width !== node.size[0]) widget.width = node.size[0];
        },
    });
    widget.serialize = false;
    if (fresh && node.size[0] < 640) node.setSize([1320, 860]);
    const model = () => node.properties.kimodo_director ??= {workspace:uuid(), documents:{}, characters:[]};
    const mark = () => { node.graph?.change(); app.canvas?.setDirty(true, true); };
    const address = () => {
        function find(graph, prefix) {
            for (const n of graph.nodes) {
                const parts = [...prefix, n.id];
                if (n === node) return parts.join(":");
                if (n.subgraph) { const path=find(n.subgraph,parts); if(path) return path; }
            }
        }
        return find(app.graph, []) || String(node.id);
    };
    const waiting = new Map(), promptRuns = new Map(), snapshots = new Map(), accepted = new Set();
    const receipts = new Map();
    const abort = new AbortController();
    let editor, armed = null, serialized = null;
    let libraryRole = null, review = null, authorFrame = 1, pendingPlacement = null;
    function acknowledge(req) {
        if (!editor || accepted.has(req.id)) return;
        accepted.add(req.id);
        editor.queued(req,snapshots.get(req.id));
        editor.accepted(req.sampling.seed,req.target);
    }
    function prepare(submission) {
        if (!submission) return null;
        const req = {...submission.input, workspace:model().workspace};
        snapshots.set(req.id, submission.plan);
        if (snapshots.size > 64) snapshots.delete(snapshots.keys().next().value);
        return req;
    }
    input.serializeValue = () => {
        if (partialSubmissions && !armed) return "";
        serialized = armed ?? prepare(editor?.build(true));
        return serialized ? JSON.stringify(serialized) : "";
    };
    input.afterQueued = async () => {
        const req = serialized;
        if (!req || armed || accepted.has(req.id)) return;
        try {
            const response = await api.fetchApi("/queue");
            const queue = await response.json(), id = address();
            for (const entry of [...queue.queue_running, ...queue.queue_pending]) {
                if (!entry[4]?.includes(id)) continue;
                const value = entry[2]?.[id]?.inputs?.arrangement;
                if (value && JSON.parse(value).id === req.id) {
                    bindProgress(entry[1], req.id);
                    acknowledge(req);
                    break;
                }
            }
        } catch { /* A completed run acknowledges its own seed in receive. */ }
    };
    const activeProgress = new Map(), unboundProgress = new Map();
    const stages = ["queued", "executing", "prepare", "text", "sample", "bake"];
    function report(id, progress) {
        const last = activeProgress.get(id);
        if (last && (stages.indexOf(last.stage) > stages.indexOf(progress.stage)
            || (last.stage === progress.stage && !(progress.done > last.done)))) return;
        const value = {...progress, id};
        activeProgress.set(id, value);
        editor?.updateProgress(value);
    }
    function bindProgress(promptId, id) {
        promptRuns.set(promptId, id);
        report(id, unboundProgress.get(promptId) ?? {stage:"queued"});
        unboundProgress.delete(promptId);
    }
    function nativeProgress(promptId, progress) {
        if (!promptId) return;
        const id = promptRuns.get(promptId);
        if (id) report(id, progress);
        else if (armed || serialized) unboundProgress.set(promptId, progress);
    }
    api.addEventListener("progress_state", ({detail}) => {
        const state = detail.nodes?.[address()];
        if (state?.state !== "running") return;
        nativeProgress(detail.prompt_id, state.value === 0 && state.max === 1
            ? {stage:"executing"}
            : {stage:"sample", done:state.value, total:state.max});
    }, {signal:abort.signal});
    api.addEventListener("progress", ({detail}) => {
        if (String(detail.node) === address() && detail.max > 0)
            nativeProgress(detail.prompt_id, {stage:"sample", done:detail.value, total:detail.max});
    }, {signal:abort.signal});
    api.addEventListener("kimodo.director.progress",event=>{
        const p=event.detail;
        if(p?.workspace !== model().workspace)return;
        report(p.id,p);
    },{signal:abort.signal});
    function receive(info) {
        if (!info || info.workspace !== model().workspace) return;
        if (!editor) { receipts.set(info.id,info); return; }
        acknowledge(info);
        editor.received(info,snapshots.get(info.id));
        const waiter = waiting.get(info.id);
        if (waiter) {
            waiting.delete(info.id);
            waiter.resolve(info);
        }
        activeProgress.delete(info.id);
        snapshots.delete(info.id);
    }
    api.addEventListener("executed", event => {
        const d = event.detail;
        if (String(d.node) !== address()) return;
        receive(d.output?.kimodo_director?.[0]);
        promptRuns.delete(d.prompt_id);
        unboundProgress.delete(d.prompt_id);
    }, {signal:abort.signal});
    for (const type of ["execution_error", "execution_interrupted"]) {
        api.addEventListener(type, event => {
            const d = event.detail, id=promptRuns.get(d.prompt_id);
            unboundProgress.delete(d.prompt_id);
            if (!id) return;
            const message = d.exception_message || "本次生成已中断。";
            if (waiting.has(id)) waiting.get(id).reject(Error(message));
            else editor?.failed(id, message);
            activeProgress.delete(id);
            waiting.delete(id); promptRuns.delete(d.prompt_id);
        }, {signal:abort.signal});
    }
    async function submit(submission) {
        const req = prepare(submission);
        const completed = new Promise((resolve, reject) => waiting.set(req.id, {resolve, reject}));
        completed.catch(() => {});
        try {
            armed = req;
            let graph;
            partialSubmissions++;
            try { graph = await app.graphToPrompt(); }
            finally { partialSubmissions--; }
            const id = address();
            if (!graph.output[id]) throw Error("请在当前画布中打开此节点后生成。");
            graph.output[id].inputs.arrangement = JSON.stringify(req);
            let reply;
            try {
                reply = await api.queuePrompt(0, graph, {partialExecutionTargets:[id]});
            } catch (error) {
                const data = error.response ?? error;
                const reason = data.node_errors?.[id]?.errors?.[0];
                if (reason) {
                    const failure = Error((reason.details || reason.message).replace(/^arrangement\s*-\s*/, ""));
                    failure.inputError = true;
                    throw failure;
                }
                throw error;
            }
            if (!reply?.prompt_id) throw Error("ComfyUI 未接收这次生成。");
            bindProgress(reply.prompt_id, req.id);
            acknowledge(req);
        } catch (error) {
            waiting.delete(req.id);
            throw error;
        } finally { armed = null; }
        return completed;
    }
    const bridge = {
        labels: {
            saved: "编排随 ComfyUI 工作流保存", saveError: "工作流暂时无法保存。",
            draft: "工作流草稿", exportDirectory: "output/",
            missingModel: "当前没有可用的动作模型。安装 Kimodo 模型后刷新画布即可生成。",
        },
        async activeJobIds(readJson) {
            const queue = await readJson("/queue");
            const ids = new Set();
            for (const entry of [...queue.queue_running, ...queue.queue_pending]) {
                for (const item of Object.values(entry[2])) {
                    if (item.class_type !== typeName || !item.inputs?.arrangement) continue;
                    try { ids.add(JSON.parse(item.inputs.arrangement).id); } catch {}
                }
            }
            return ids;
        },
        progress: id=>activeProgress.get(id), editDrafts:new Map(), state:model, changed:mark, fetch:(url, opts)=>api.fetchApi(url, opts), url:path=>api.apiURL(path), submit,
        attach(value) {
            editor=value;
            for (const info of receipts.values()) receive(info);
            receipts.clear();
        },
        get libraryRole() { return libraryRole; },
        get authorFrame() { return authorFrame; },
        get review() { return review; },
        browse(role, selection) {
            review = selection;
            if (!libraryRole) authorFrame = editor?.frame?.() || 1;
            libraryRole = role;
            this.reload();
        },
        takePlacement() { const result=pendingPlacement; pendingPlacement=null; return result; },
        leaveLibrary(placement) {
            const reloadAuthor = libraryRole && (libraryRole !== model().target || review?.target !== model().target);
            review = null;
            libraryRole = null;
            if (reloadAuthor) { pendingPlacement=placement || null; this.reload(); }
            return Boolean(reloadAuthor);
        },
        editRole(role) { review = null; libraryRole = null; model().target = role; authorFrame=1; mark(); },
        reload() { editor=null; frame.contentWindow.location.reload(); },
    };
    frame.addEventListener("load", () => frame.contentWindow?.startDirectorHost?.(bridge));
    frame.src = new URL("./timeline/index.html", import.meta.url).href;
    const removed = node.onRemoved;
    node.onRemoved = function(...args) {
        abort.abort();
        for (const job of waiting.values()) job.reject(Error("节点已关闭。"));
        waiting.clear(); frame.remove(); return removed?.apply(this,args);
    };
}
app.registerExtension({
    name:"Kimodo.Director",
    beforeRegisterNodeDef(type, data) {
        if (data.name !== typeName) return;
        const added = type.prototype.onAdded;
        type.prototype.onAdded = function(...args) {
            const result = added?.apply(this,args);
            queueMicrotask(() => { if (this.graph) mount(this); });
            return result;
        };
        const clone = type.prototype.clone;
        type.prototype.clone = function(...args) {
            const copy = clone.apply(this,args), original=copy.properties.kimodo_director;
            const state = original && JSON.parse(JSON.stringify(original));
            if (state) {
                state.workspace=uuid();
                for (const doc of Object.values(state.documents)) { doc.records=[]; doc.jobs=[]; doc.media=[]; }
                copy.properties.kimodo_director=state;
            }
            return copy;
        };
    },
    nodeCreated(node) { if (node.type === typeName) node.setSize([1320,860]); },
});
