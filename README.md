# Kimodo 导演台

在 ComfyUI 里给角色排一段动作。把动作描述写在时间线上，在角色脚下拖出路线，在关键帧摆姿势。Kimodo 生成多个演法，你可以让它们同屏播放，挑一个导出为 FBX。

[安装](#安装) · [生成第一条动作](#生成第一条动作) · [精调路线与姿势](#精调路线与姿势) · [比较候选并导出](#比较候选并导出) · [空白工作流](example_workflows/Kimodo%20导演台.json)

![Kimodo 导演台的编排页。上方视窗显示角色和路线，下方时间线显示动作描述和路点](docs/images/director-overview.webp)

## 生成第一条动作

试着让角色**往前走两步，同时用右手挥手**。第一次只写一句话就能生成，路线和姿势可以等看过结果再加。

1. 双击 ComfyUI 画布的空白处，搜索 **Kimodo 导演台**。首次打开时，从视窗的角色菜单点 **导入角色 FBX…**，选择一个带骨骼和蒙皮的人形角色。图里的角色仅作演示，安装包中不含角色模型。
2. 保留时间线默认的 **2 秒（60 帧）**，点 **＋ 写动作描述**，输入下面这句。也可以用 **动作预设** 组合描述，再自己改词。

   > A person takes two steps forward and waves with their right hand.

3. 打开 **生成设置**，将 **候选数量** 设为 **2**，点 **生成动作**。也可以用 ComfyUI 画布上的 **运行** 提交当前编排。中央会显示排队、采样和制作预览的进度，完成后进入 **动作库**。

需要更长的动作，可以直接改时间线的 **总时长**。需要先挥手再放下手，可以把播放头停在分界帧，点 **动作描述** 轨旁的 **＋**，为后半段写第二句。

## 精调路线与姿势

**想让角色走到指定位置**，选 **路线 → 画路线**，在起始帧和到达帧各点一次 **＋ 本帧路点**。在视窗拖终点决定走到哪里，在时间线上拖路点的菱形决定哪一帧到。只在意落点时，选 **只定到达点**，中间怎么走交给 Kimodo。

![在时间线上选中两个路点之间的色带，编辑这段路线的行进曲线](docs/images/route-curve.webp)

**想改拐弯和快慢**，先点时间线上两个菱形之间的色带。拖视窗里标着 **拖动弧度** 的手柄可以改变路线形状。点 **速度曲线** 下方显示当前速度的按钮（默认 **匀速**），可以拖曲线手柄。图中选了 **缓入缓出**，第 25 帧走完了全程的 36%。

**想改挥手的姿势**，把播放头停在目标帧，选 **关键姿势**，在角色身上选中右手并拖动手柄。沿连续路线可以直接在中间帧给手脚定位置。时间线上的菱形标出你指定了哪些帧。

## 比较候选并导出

![同一条挥手编排生成的两条动作，在动作库中同步播放](docs/images/candidate-playback.webp)

候选按各自的原始走位在同一个世界坐标里播放。青色和橙色分别标出前两条候选，脚下的名字也用对应的颜色。点人物或名字切换选中动作，镜头和站位都会保留。

有路线时，**编排目标** 显示金色虚线和路点。要对照整段走位，在右上角 **显示** 勾选 **各候选实际走位**。选中的路线用实线，其余用各自颜色的短虚线。两条动作走到同一处时会重叠，可以点 **只看选中** 单看。在 **Kimodo 原片** 和 **角色回放** 之间切换，可以分别看模型生成的骨架动作，以及它在目标角色身上的效果。

| 你想得到什么 | 在角色回放里选什么 |
| --- | --- |
| 角色按动画里的路线往前走 | **随动作移动（RM）**，保留水平行进 |
| 游戏自己控制角色移动，动画在原地播放 | **原地播放（IP）**，去掉水平行进 |

确定动作和版本后，点右上角的 **导出**。按钮上会显示当前选择的版本，成品在 ComfyUI 输出目录的 `Kimodo 导演台/` 里。

<details>
<summary><strong>换角色、修改动作或找回编排</strong></summary>

- **换角色**　在动作库视窗的角色菜单选择另一个角色，或导入新的 FBX，即可用同一份原片回放。
- **改一小段**　选定帧段，点 **修改动作**，调整关节后 **保存新版本**。也可以从回放中取某一帧的姿势，确认目标帧后放回编排。
- **继续上次的编排**　在动作库选中记录，点 **恢复此次编排**。想沿用同一个随机种子做对照，可以在 **生成设置** 中填写 **种子** 并勾选 **固定**。
- **管理项目**　在 **保存编排** 旁选择这次作品归入的项目。动作库里可以按项目、角色和收藏筛选。编排和动作库记录随 ComfyUI 工作流保存，原片和角色回放文件位于 ComfyUI 用户目录的 `Kimodo-Director/workspaces/`。

</details>

## 安装

已验证环境为 **Windows x64、Python 3.12、NVIDIA 显卡**。浏览器需要支持 WebGL 2。开始前准备好节点、两份模型和自己的角色 FBX。

**1. 安装节点。** 在 ComfyUI 的 `custom_nodes` 文件夹打开终端，运行下面的命令。

```sh
git clone https://github.com/ZainDarcy/ComfyUI-Kimodo-Director.git
```

**2. 安装 Python 依赖。** 已激活 ComfyUI 虚拟环境时，进入刚下载的 `ComfyUI-Kimodo-Director` 目录，运行 `python -m pip install -r requirements.txt`。使用绘世时，请选该整合包的 `python/python.exe`。使用 Windows 官方便携版时，在包含 `python_embeded` 的目录运行下面的命令。

```powershell
.\python_embeded\python.exe -m pip install -r .\ComfyUI\custom_nodes\ComfyUI-Kimodo-Director\requirements.txt
```

**3. 下载模型。** 分别下载下面两个**完整目录**，保留文件名和子目录结构。路径从 ComfyUI 的 `models` 文件夹算起。

| 下载 | 存放位置 |
| --- | --- |
| [Kimodo 动作模型 · SOMA-RP v1](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1) | `Kimodo/Kimodo-SOMA-RP-v1/`，包含 `config.yaml`、`model.safetensors` 和 `stats/` |
| [配套文本编码器 · NF4](https://huggingface.co/Aero-Ex/KIMODO-Meta3_llm2vec_NF4) | `text_encoders/Aero-Ex/KIMODO-Meta3_llm2vec_NF4/` |

**4. 重启 ComfyUI，刷新浏览器。** 打开[空白工作流](example_workflows/Kimodo%20导演台.json)，或在画布里搜索 **Kimodo 导演台**，即可[生成第一条动作](#生成第一条动作)。

<details>
<summary><strong>角色要求、贴图与旧版升级</strong></summary>

- 可以导入带蒙皮的 UE5 Manny、Mixamo 或其他人形角色 FBX。自定义角色应能识别出骨盆、头、双臂、手、双腿、脚和前脚掌。
- 要在视窗里看到图片贴图，请在制作软件导出 FBX 时嵌入 PNG 或 JPEG。只有外部图片路径时，预览会使用材质自带的颜色。
- 从旧版升级时，先把旧节点目录移出 `custom_nodes`，再安装新版。旧工作流需要重新添加 **Kimodo 导演台** 并重新编排。已导出的 FBX 可以继续使用。

</details>

## 许可与来源

导演台自有代码采用 [Apache License 2.0](LICENSE)。随包的 NVIDIA Kimodo 推理代码和骨架数据见[上游说明](nv_runtime/UPSTREAM.md)。模型权重及文本编码器另行下载，使用条款见各自下载页。

角色视窗使用 Three.js、fflate 和 Earcut，FBX 依赖由 `requirements.txt` 指定的软件源提供。[Three.js 许可](web/vendor/THREE-LICENSE.txt) · [fflate 许可](web/vendor/FFLATE-LICENSE.txt) · [Earcut 许可](web/vendor/EARCUT-LICENSE.txt) · [FBX 依赖来源](https://gitlab.inria.fr/api/v4/projects/18692/packages/pypi/simple/fbxsdkpy/)
