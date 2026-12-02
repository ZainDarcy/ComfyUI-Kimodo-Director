# Kimodo 导演台

把动作描述写在时间线上，在角色脚下画路线，在关键帧摆姿势。Kimodo 生成候选动作，你可以同屏比较，挑一个导出为 FBX。导演台有 Windows 独立版和 ComfyUI 节点版。

| 想怎么用 | 安装方式 | 首次配置 |
| --- | --- | --- |
| 直接打开 Windows 应用 | [下载独立版 EXE](https://github.com/ZainDarcy/ComfyUI-Kimodo-Director/releases/latest/download/KimodoDirector.exe) | 双击 EXE，选目录，点 **一键安装并打开**。应用准备自己的 Python、PyTorch 和模型，从零下载约 **7.83 GB**。 |
| 在已有的 ComfyUI 工作流里用 | [用 Git 安装](#comfyui-节点版) 或 [下载节点 ZIP](https://github.com/ZainDarcy/ComfyUI-Kimodo-Director/releases/latest/download/ComfyUI-Kimodo-Director-win-x64-cp312.zip) | 将节点放入 `custom_nodes`，双击节点目录内的 **一键补全依赖.cmd**。工具沿用 ComfyUI 的 Python 和 PyTorch，补齐缺少的依赖和模型。默认模型从零下载约 **5.8 GB**，缺少的 Python 包另计。 |

[全部版本和发布说明](https://github.com/ZainDarcy/ComfyUI-Kimodo-Director/releases) · [生成第一条动作](#生成第一条动作) · [比较候选并导出](#比较候选并导出) · [节点版空白工作流](example_workflows/Kimodo%20导演台.json)

![Kimodo 导演台的编排页。上方视窗显示角色和路线，下方时间线显示动作描述和路点](docs/images/director-overview.webp)

## Windows 独立版

双击 `KimodoDirector.exe`。首次打开会显示**环境管理**，可以直接粘贴统一根目录，也可以分别设置运行环境、模型、下载缓存、作品库和导出目录。安装完成后自动进入导演台，以后双击同一个 EXE 即可打开。动作生成需要支持 CUDA 13 的 NVIDIA 显卡和驱动。

两版默认下载同一版本的 **Kimodo SOMA-RP v1** 和 **LLM2Vec NF4**。如果已经在 ComfyUI 装好这两个模型，可在独立版把**模型**目录指向同时包含 `Kimodo/` 和 `text_encoders/` 的模型根目录，再点一键安装。已有文件校验通过即可复用，独立版的运行环境和缓存可另选位置。已将两个模型分盘存放的节点版用户可查看下方的共享路径设置。

独立版首次配置建议预留 **13 GB**（同一 NTFS 卷）。默认模型通过 HF Mirror 下载。独立版的 Python、PyTorch 和其余在线运行组件分别使用 npmmirror、南京大学和清华大学镜像。更新时，关闭独立版窗口，下载新版 EXE 并打开，沿用原来的配置和作品库。

## ComfyUI 节点版

本节点发行包适用于 Windows x64、NVIDIA 显卡以及使用 **64 位 CPython 3.12** 的 ComfyUI。各 Python 版本需要匹配的编译核心。

1. **安装节点，Git 和 ZIP 任选一种。** 找到平时启动的那套 ComfyUI，在含有 `main.py` 的目录里打开 `custom_nodes`。

   **使用 Git** 时，在这个 `custom_nodes` 目录打开终端，运行下面的命令。Git 会创建 `ComfyUI-Kimodo-Director` 文件夹。

   ```powershell
   git clone https://github.com/ZainDarcy/ComfyUI-Kimodo-Director.git
   ```

   **使用 ZIP** 时，把压缩包里含有 `__init__.py` 的整个 `ComfyUI-Kimodo-Director` 文件夹解压到同一个 `custom_nodes`。

2. **双击 `一键补全依赖.cmd`。** 它就在刚放好的导演台文件夹里，旁边能看到 `__init__.py` 和 `install`。窗口会显示选用的 Python、模型目录和需要补全的文件。首次从零下载模型约 **5.8 GB**；已有同版模型会校验复用，缺的配置和整套 `stats` 会自动补齐。如果旧模型单独存在别的盘，可以把装有模型的文件夹拖到这个脚本上。下载中断后可再次双击。
3. **看到「依赖已就绪」后，打开导演台。** 用原来的启动器启动或重启 ComfyUI，刷新浏览器。双击画布空白处，搜索 **Kimodo 导演台**。在 **生成设置 → 动作模型** 里应能看到 `Kimodo-SOMA-RP-v1`。

两种方式安装后的目录结构相同。

```text
ComfyUI/
└── custom_nodes/
    └── ComfyUI-Kimodo-Director/
        ├── 一键补全依赖.cmd
        ├── __init__.py
        └── install/
```

**以后更新**时，Git 用户在已有的 `custom_nodes/ComfyUI-Kimodo-Director` 目录打开终端，运行 `git pull --ff-only`。ZIP 用户先将旧节点目录移到 `custom_nodes` 外，再解压新包。更新后运行一次 `一键补全依赖.cmd`，重新启动 ComfyUI 并刷新页面。已校验的模型可以继续使用。[手动安装与共享模型路径](#手动安装与共享模型路径)

## 生成第一条动作

试着让角色**往前走两步，同时用右手挥手**。第一次只写一句话就能生成，路线和姿势可以等看过结果再加。

1. 独立版直接打开导演台。节点版双击 ComfyUI 画布的空白处，搜索 **Kimodo 导演台**。新建编排默认使用 **UE5 Manny**，也可以在角色菜单选择 **UE4 Mannequin**，或点 **导入角色 FBX…** 选用自己的带骨骼和蒙皮的人形角色。
2. 保留时间线默认的 **2 秒（60 帧）**，点 **＋ 写动作描述**，输入下面这句。也可以用 **动作预设** 组合描述，再自己改词。

   > A person takes two steps forward and waves with their right hand.

3. 打开 **生成设置**，将 **候选数量** 设为 **2**，点 **生成动作**。中央会显示排队、采样和制作预览的进度，完成后进入 **动作库**。节点版也可以用 ComfyUI 的 **运行** 提交当前编排。独立版可以在生成中关窗，保持电脑开机，重新打开同一作品库可查看原任务。

需要更长的动作，可以直接改时间线的 **总时长**。需要先挥手再放下手，可以把播放头停在分界帧，点 **动作描述** 轨旁的 **＋**，为后半段写第二句。

## 精调路线与姿势

**想让角色走到指定位置**，选 **路线 → 画路线**，在起始帧和到达帧各点一次 **＋ 本帧路点**。在视窗拖终点决定走到哪里，在时间线上拖路点的菱形决定哪一帧到。只在意落点时，选 **只定到达点**，中间怎么走交给 Kimodo。

![在时间线上选中两个路点之间的色带，编辑这段路线的行进曲线](docs/images/route-curve.webp)

**想改拐弯和快慢**，先点时间线上两个菱形之间的色带。拖视窗里标着 **拖动弧度** 的手柄可以改变路线形状。点 **速度曲线** 下方显示当前速度的按钮（默认 **匀速**），可以拖曲线手柄。图中选了 **缓入缓出**，第 25 帧走完了全程的 36%。

**想改挥手的姿势**，把播放头停在目标帧，选 **关键姿势**，在角色身上选中右手并拖动手柄。沿连续路线可以直接在中间帧给手脚定位置。时间线上的菱形标出你指定了哪些帧。

## 比较候选并导出

![两条鼓掌候选在动作库中同步播放，分别关闭标签前的眼睛后，只留下编排路线](docs/images/candidate-playback.webp)

候选按各自的原始走位在同一个世界坐标里播放。青色和橙色分别标出前两条候选，脚下的名字也用对应的颜色。点人物或名字选中动作。点名字前的眼睛隐藏人物与它的走位线，再点同一处就会显示。所有人物都可以暂时隐藏，只看编排路线。

有路线时，**编排目标** 显示金色虚线和路点。要对照整段走位，在 3D 视窗下沿勾选 **实际走位**。选中的路线用实线，其余用各自颜色的短虚线。两条动作走到同一处时会重叠，可以点 **只看选中** 单看。在 **Kimodo 原片** 和 **角色回放** 之间切换，可以分别看模型生成的骨架动作，以及它在目标角色身上的效果。

| 你想得到什么 | 在角色回放里选什么 |
| --- | --- |
| 角色按动画里的路线往前走 | **随动作移动（RM）**，保留水平行进 |
| 游戏自己控制角色移动，动画在原地播放 | **原地播放（IP）**，去掉水平行进 |

确定动作和版本后，点右上角的 **导出**。独立版可从顶栏 **打开导出目录** 找到成品。节点版保存在 ComfyUI 输出目录的 `Kimodo 导演台/` 下。

<details>
<summary><strong>换角色、修改动作或找回编排</strong></summary>

- **换角色**　在动作库视窗的角色菜单选择另一个角色，或导入新的 FBX，即可用同一份原片回放。
- **改一小段**　选定帧段，点 **修改动作**，调整关节后 **保存新版本**。也可以从回放中取某一帧的姿势，确认目标帧后放回编排。
- **继续上次的编排**　在动作库选中记录，点 **恢复此次编排**。想沿用同一个随机种子做对照，可以在 **生成设置** 中填写 **种子** 并勾选 **固定**。
- **管理项目**　在 **保存编排** 旁选择这次作品归入的项目。动作库里可以按项目、角色和收藏筛选。独立版自动保存到环境管理里选定的作品库。节点版的编排和动作库记录随 ComfyUI 工作流保存，原片和角色回放文件位于 ComfyUI 用户目录的 `Kimodo-Director/workspaces/`。

</details>

## 手动安装与共享模型路径

节点版默认从 HF Mirror 补全模型。缺少的 Python 包由当前 ComfyUI 环境的 pip 安装，FBX 绑定使用依赖清单指定的额外软件源。需要自定义节点版的模型目录时，请展开下面的说明。

<details>
<summary><strong>自定义路径与手动安装</strong></summary>

- 如果脚本弹出 Python 选择窗口，选择平时启动这套 ComfyUI 的 `python.exe`。常见位置有 `python_embeded\python.exe`、`python\python.exe` 和 `.venv\Scripts\python.exe`。
- 如果启动器另行指定模型根目录，在节点文件夹的 PowerShell 运行 `.\一键补全依赖.cmd --models-dir "模型目录"`。工具会自动读取 ComfyUI 根目录的 `extra_model_paths.yaml`。其他共享模型配置可用 `--extra-model-paths-config "配置文件"` 指定。只检查安装状态可使用 `.\一键补全依赖.cmd --check`。
- 手动安装 Python 依赖时，先激活这套 ComfyUI 的 Python 环境，在节点文件夹运行 `python -m pip install -r requirements.txt`。
- 手动下载时保留下表中的原始文件名和子目录。路径以当前 ComfyUI 的 `models` 文件夹为起点。双击安装默认使用国内模型镜像。

| 下载 | 存放位置 |
| --- | --- |
| [Kimodo 动作模型 · SOMA-RP v1](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1) | `Kimodo/Kimodo-SOMA-RP-v1/`，包含 `config.yaml`、`model.safetensors` 和 `stats/` |
| [配套文本编码器 · NF4](https://huggingface.co/Aero-Ex/KIMODO-Meta3_llm2vec_NF4) | `text_encoders/Aero-Ex/KIMODO-Meta3_llm2vec_NF4/` |

</details>

<details>
<summary><strong>角色要求、贴图与旧版升级</strong></summary>

- 可以导入带蒙皮的 UE5 Manny、Mixamo 或其他人形角色 FBX。自定义角色应能识别出骨盆、头、双臂、手、双腿、脚和前脚掌。
- 要在视窗里看到图片贴图，请在制作软件导出 FBX 时嵌入 PNG 或 JPEG。只有外部图片路径时，预览会使用材质自带的颜色。
- 从旧版升级时，先把旧节点目录移出 `custom_nodes`，再安装新版。旧工作流需要重新添加 **Kimodo 导演台** 并重新编排。已导出的 FBX 可以继续使用。

</details>

## 许可与来源

导演台自有代码采用 [Apache License 2.0](LICENSE)。随包的 NVIDIA Kimodo 推理代码和骨架数据见[上游说明](nv_runtime/UPSTREAM.md)。模型权重及文本编码器另行下载，使用条款见各自下载页。

随包的 **UE5 Manny**（`SKM_Manny`）和 **UE4 Mannequin**（`SK_Mannequin`）来自 Epic Games 的 Unreal Engine 模板，已导出为带蒙皮的 FBX。两份角色资源归 Epic Games 所有，按其引擎许可第 5(b) 节关于 Examples 的条款分发。[Unreal Engine 许可协议](https://www.unrealengine.com/eula/unreal)

角色视窗使用 Three.js、fflate 和 Earcut，FBX 依赖由 `requirements.txt` 指定的软件源提供。[Three.js 许可](web/vendor/THREE-LICENSE.txt) · [fflate 许可](web/vendor/FFLATE-LICENSE.txt) · [Earcut 许可](web/vendor/EARCUT-LICENSE.txt) · [FBX 依赖来源](https://gitlab.inria.fr/api/v4/projects/18692/packages/pypi/simple/fbxsdkpy/)
