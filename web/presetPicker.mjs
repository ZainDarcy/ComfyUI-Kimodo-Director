import {gameCategories,motionGroups} from "./motionPresets.mjs";
import {bindFlyout} from "./flyout.mjs";

const modifiers = {
    "速度":[["缓慢","at a slow pace"],["平稳","at a steady pace"],["快速","at a brisk pace"]],
    "方向":[["向左","traveling to the left"],["向右","traveling to the right"],["向前","moving forward"],["后退","moving backward"],["原地","staying in place"]],
    "表现":[["谨慎","with cautious measured movements"],["疲惫","with tired heavy movements"],["轻快","with light buoyant movements"],["夸张","with broad exaggerated gestures"]]
};
const purposeByGroup=new Map(Object.entries(gameCategories).flatMap(
    ([purpose,groups])=>groups.map(name=>[name,purpose])
));
const actions=motionGroups.flatMap(group=>group.actions.map(([name,english])=>({
    group:group.name,purpose:purposeByGroup.get(group.name),name,base:english.replace(/\.$/,"")
})));
const searchTerms={
    "走路":["步行","walk"],"跑步":["慢跑","奔跑","run","jog"],"挥挥手":["wave"],"跳跃":["jump"],"蹲下":["crouch"],"转圈":["spin"],
    "挥砍":["横斩","斜斩","纵劈","横扫","剑斩","slash"],"剑斩":["横斩","斜斩","纵劈"],"挥剑":["横斩","斜斩","纵劈","sword flourish"],
    "开枪":["射击","后坐","开火"],"开火":["射击","后坐"],"shoot":["射击","后坐","开火"],"攻击":["挥砍","横斩","劈","击","出拳"],
    "连招":["连击"],"三连招":["三连击"],"翻滚":["roll"],"翻身":["roll"]
};

function openMotionLibrary(anchor,onPick,hasPrompt) {
    const host=anchor.closest("#phraseEditor");
    const modal=document.createElement("dialog");
    modal.className="motion-library";
    modal.setAttribute("aria-label","动作预设");
    modal.innerHTML=`<header><h3>动作预设</h3><input type="search" placeholder="搜索动作名称或英文…" aria-label="搜索动作"><button class="dismiss" type="button" aria-label="关闭动作预设">×</button></header>
      <div class="catalog-body"><nav aria-label="游戏用途" class="categories"></nav>
        <section class="catalog-results"><div class="catalog-heading"><h4></h4><output></output></div>
          <nav class="preset-subgroups" aria-label="细分动作"></nav><div class="action-grid" aria-label="选择动作"></div>
        </section></div>
      <footer hidden><span>添加到提示词</span><div class="insert-mode" role="group" aria-label="添加方式"></div></footer>`;
    host.append(modal);
    const get=s=>modal.querySelector(s), search=get("[type=search]"),categories=get(".categories"),sub=get(".preset-subgroups"),grid=get(".action-grid");
    let category=Object.keys(gameCategories)[0],group="",action="replace";
    function make(parent,title,fn){
        const b=document.createElement("button");b.type="button";b.textContent=title;b.onclick=fn;parent.append(b);return b;
    }
    function renderResults(){
        const needle=search.value.trim().toLowerCase();
        const terms=[needle,...(searchTerms[needle]||[])];
        const result=actions.filter(item=>needle
            ? terms.some(term=>[item.name,item.purpose,item.group,item.base].join(" ").toLowerCase().includes(term))
            :item.purpose===category&&(!group||item.group===group));
        get("h4").textContent=needle?"搜索结果":category;
        get("output").textContent=result.length+" 项";
        sub.hidden=Boolean(needle);
        for(const b of categories.children)b.setAttribute("aria-pressed",String(!needle&&category===b.dataset.category));
        for(const b of sub.children)b.setAttribute("aria-pressed",String(group===b.dataset.group));
        grid.replaceChildren();grid.scrollTop=0;
        if(!result.length){const n=document.createElement("p");n.textContent="没有找到这个动作。换一个词，或从左侧分类浏览。";grid.append(n);return;}
        for(const item of result){
            const b=make(grid,item.name,()=>{modal.close();onPick(item,action);});
            b.title=item.base+".";b.dataset.motion=item.name;
        }
    }
    function openCategory(name){
        category=name;group="";search.value="";sub.replaceChildren();
        for(const value of ["",...gameCategories[name]]){
            const b=make(sub,value||"全部",()=>{group=value;renderResults();});b.dataset.group=value;
        }
        renderResults();
    }
    for(const name of Object.keys(gameCategories)){
        const b=make(categories,name,()=>openCategory(name));b.dataset.category=name;
    }
    if(hasPrompt){
        const bar=get(".insert-mode");get("footer").hidden=false;
        for(const [id,name] of [["replace","替换当前描述"],["after","下一句接着做"],["together","在本句同时做"]]){
            const b=make(bar,name,()=>{action=id;for(const child of bar.children)child.setAttribute("aria-pressed",String(child===b));});
            b.dataset.action=id;b.setAttribute("aria-pressed",String(id===action));
        }
    }
    get(".dismiss").onclick=()=>modal.close();
    search.oninput=renderResults;
    modal.onclose=()=>{modal.remove();if(anchor.isConnected)anchor.focus({preventScroll:true});};
    openCategory(category);modal.showModal();
    categories.firstElementChild.focus({preventScroll:true});
}

export function attachPresetPicker(box,prompt){
    box.innerHTML=`<div class="preset-tools"><button type="button" class="catalog-launch" data-action="replace">选择动作预设</button>
      <button class="tune" type="button">微调描述</button><section class="desk-flyout tune-options" aria-label="微调描述" hidden><div class="modifiers"></div>
      <div class="step-tools"><button data-act="up">上移本句</button><button data-act="down">下移本句</button><button data-act="remove">移除本句</button></div></section></div>
      <div class="preset-steps" aria-label="本段提示词的分句"></div><button data-act="undo" hidden>撤回预设修改</button>`;
    const get=s=>box.querySelector(s),all=s=>[...box.querySelectorAll(s)];
    const steps=get(".preset-steps"),undo=[];
    const tune=bindFlyout(get(".tune"),get(".tune-options"),{boundary:box.closest(".desk"),width:320});
    get(".tune").onclick=()=>tune.toggle();
    const parts=()=>prompt.value.split(/(?<![0-9])\.|\.(?![0-9])/).map(sentence=>sentence.trim()).filter(Boolean);
    let current=0,writing=false;
    const nameOf=text=>actions.find(a=>text.startsWith(a.base))?.name||text;
    function button(parent,name,fn){
        const b=document.createElement("button");b.type="button";b.textContent=name;b.onclick=fn;parent.append(b);return b;
    }
    function sync(){
        const items=parts();current=Math.max(0,Math.min(current,items.length-1));
        steps.replaceChildren();steps.hidden=items.length<2;
        if(items.length>1)items.forEach((item,i)=>{const b=button(steps,(i+1)+" · "+nameOf(item),()=>{current=i;sync();});b.title=item;b.setAttribute("aria-pressed",String(i===current));});
        get("[data-act=up]").disabled=current===0;get("[data-act=down]").disabled=current>=items.length-1;
        get(".step-tools").hidden=items.length<2;get(".tune").hidden=!items.length;get("[data-act=undo]").hidden=!undo.length;
        for(const b of all("[data-phrase]"))b.setAttribute("aria-pressed",String(items[current]?.includes(", "+b.dataset.phrase)||false));
    }
    function update(value,index){
        writing=true;current=index;prompt.value=value;prompt.dispatchEvent(new Event("input",{bubbles:true}));writing=false;
        sync();
    }
    function commit(items,index){
        const value=items.length?items.join(". ")+".":"";
        if(value===prompt.value)return;
        undo.push([prompt.value,current]);if(undo.length>40)undo.shift();update(value,index);
    }
    const launch=get(".catalog-launch");
    launch.onclick=()=>openMotionLibrary(launch,(item,action)=>{
        const items=parts();let dest=current;
        if(!items.length){items.push(item.base);dest=0;}
        else if(action==="after"){dest++;items.splice(dest,0,item.base);}
        else if(action==="together")items[current]+=" while "+item.base.replace(/^A person /i,"the person ");
        else items[current]=item.base;
        commit(items,dest);
    },parts().length>0);
    for(const [kind,opts] of Object.entries(modifiers)){
        const row=document.createElement("div"),label=document.createElement("span");label.textContent=kind;row.append(label);get(".modifiers").append(row);
        for(const [name,phrase] of opts){const b=button(row,name,()=>{const items=parts();if(!items.length)return;
            const had=items[current].includes(", "+phrase);for(const [,v] of opts)items[current]=items[current].replace(", "+v,"");
            if(!had)items[current]+=", "+phrase;commit(items,current);});b.dataset.phrase=phrase;}
    }
    for(const [op,delta] of [["up",-1],["down",1]])get("[data-act="+op+"]").onclick=()=>{
        const items=parts(),dest=current+delta;if(dest<0||dest>=items.length)return;
        [items[dest],items[current]]=[items[current],items[dest]];commit(items,dest);
    };
    get("[data-act=remove]").onclick=()=>{const items=parts();items.splice(current,1);commit(items,current);};
    get("[data-act=undo]").onclick=()=>{const last=undo.pop();if(last)update(...last);};
    prompt.addEventListener("input",()=>{if(!writing){undo.length=0;sync();}});sync();
}
