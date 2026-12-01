# Kimodo 导演台

在 ComfyUI 画布上用文字、路线和关键姿势编排动作。用 Kimodo 生成多个候选，在同一视窗对比原片和角色回放，再把选中的动作导出为 FBX。

## 安装

从旧版升级时，先把旧节点目录移出 `custom_nodes`，再安装新版。旧工作流需要在画布上重新添加「Kimodo 导演台」并重新编排。已导出的 FBX 可以继续使用。

1. 在当前 ComfyUI 安装目录的 `custom_nodes` 文件夹内打开终端，执行 `git clone https://github.com/ZainDarcy/ComfyUI-Kimodo-Director.git`。
2. 用**运行 ComfyUI 的 Python** 安装节点目录中的 `requirements.txt`。已激活 ComfyUI 虚拟环境时，在节点目录执行 `python -m pip install -r requirements.txt`。使用 Windows 官方便携版时，从含有 `python_embeded` 的外层目录执行下方命令。使用绘世整合包时，选用该整合包的 `python/python.exe`。

   ```powershell
   .\python_embeded\python.exe -m pip install -r .\ComfyUI\custom_nodes\ComfyUI-Kimodo-Director\requirements.txt
   ```

3. 分别下载下表中的两个完整模型目录，保留文件名和子目录结构。路径从 ComfyUI 的 `models` 文件夹算起。

   | 下载 | 放在 `models` 下的位置 |
   | --- | --- |
   | [Kimodo 动作模型（SOMA-RP v1）](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1)，含 `config.yaml`、`model.safetensors` 和 `stats/` | `Kimodo/Kimodo-SOMA-RP-v1/` |
   | [配套文本编码器（NF4）](https://huggingface.co/Aero-Ex/KIMODO-Meta3_llm2vec_NF4) | `text_encoders/Aero-Ex/KIMODO-Meta3_llm2vec_NF4/` |

4. 重启 ComfyUI 并刷新画布。已验证的环境为 Windows x64、Python 3.12 和 NVIDIA 显卡，角色视窗需要浏览器支持 WebGL 2。FBX 依赖由 `requirements.txt` 指定的 [INRIA 软件源](https://gitlab.inria.fr/api/v4/projects/18692/packages/pypi/simple/fbxsdkpy/) 提供。

## 第一次生成

1. 在画布搜索 **Kimodo 导演台** 添加节点，也可以打开[空白工作流](example_workflows/Kimodo%20导演台.json)。
2. 在视窗的角色菜单点 **选择角色… → 导入角色 FBX…**，选自己的带骨骼人形角色。可使用带蒙皮的 UE5 Manny 或 Mixamo 人形角色 FBX。自定义角色的骨骼名需要能识别出骨盆、头、双臂、手、双腿、脚和前脚掌。角色使用图片贴图时，请在制作软件导出 FBX 时嵌入 PNG 或 JPEG。只引用外部图片时，预览会使用材质自带的颜色。
3. 在时间线点 **写动作描述**，例如 `A person takes two small steps forward and stops.`。点 **生成动作**。生成后，在 **动作库** 里播放候选，切换 **Kimodo 原片** 和 **角色回放** 查看效果。

## 编排与回放

在角色视窗选择目标角色，或导入自己的角色 FBX。在时间线直接改「总时长」。当前 30 fps 模型支持 0.5～30 秒。点文字块可以写多句话，或用「动作预设」组合描述。需要分段时，在目标帧点动作描述轨上的加号。

选「画路线」，第二个路点会连成实线。拖视窗手柄改弯度，拖时间线菱形改到达帧，点路段编辑行进曲线。沿途各帧都有站位，可以直接摆左右手。选「只定到达点」仅指定落点帧。在空白帧要求手脚到达场景位置时，时间线会定位需要补站位的那一帧。落脚的台面参考高度按角色站姿换算成踝部目标。

点「生成动作」或画布上的「运行」提交给 Kimodo。「生成设置」可选候选数量和数字种子，勾「固定」可沿用种子。提交后显示生成画面。等待排队、准备模型、读取文字、采样步数和制作角色预览的进度随实际运行更新。生成后进入「动作库」。每次生成占一行，最新一批置顶。可按角色、项目或收藏筛选，也可点记录旁的菜单改名、归入项目或移除。

「保存编排」旁的项目选项决定这份编排和新生成动作的归属。动作库里的项目筛选只改变当前显示的记录。从库里取姿势时，回到编排角色，确认放置帧后才写入关键帧。使用不同骨架的全身姿势时，先把成品回放切到编排角色，再取姿势。

同批候选在一个视窗里同步播放。点人物或脚下的名字选中动作，在右上角「显示」勾选要看的候选，或点「只看选中」。开关候选会保留镜头和其他人物的位置。「重新取景」在显示菜单内，右上角可进入或退出全屏。点「Kimodo 原片」查看原始骨架，点「角色回放」查看目标角色。在视窗的角色菜单可切换到另一个已导入的角色，沿用同一份原片和当前帧。

选「随动作移动」或「原地播放」，右上角导出按钮会显示动作、角色和 RM/IP。导出成品位于输出目录的「Kimodo 导演台」。选定帧段，点「修改动作」可调关节并保存新版本。选「恢复此次编排」载入该次生成的条件。编排和动作库记录随工作流保存，原片与各角色的回放文件在用户目录的 `Kimodo-Director/workspaces`。

## 许可与第三方组件

导演台自有代码采用 [Apache License 2.0](LICENSE)。第三方组件沿用各自的许可，另行下载的模型权重按各自发布页的条款使用。

随节点分发的 NVIDIA Kimodo 推理代码和骨架数据的来源及许可见[上游说明](nv_runtime/UPSTREAM.md)。浏览器中的角色视窗使用 Three.js 绘制模型，读取 FBX 时使用 fflate 解压数据、Earcut 将多边形面转换为三角形。[Three.js 许可](web/vendor/THREE-LICENSE.txt) · [fflate 许可](web/vendor/FFLATE-LICENSE.txt) · [Earcut 许可](web/vendor/EARCUT-LICENSE.txt)
