# NVIDIA Kimodo 推理运行时

本目录采用 NVIDIA [Kimodo 固定版本 e1c219c](https://github.com/nv-tlabs/kimodo/tree/e1c219c99b4b94ba48be1fb6a1cbc64ecee4c954)的推理代码和骨架参考数据。保留了上游的 [Apache-2.0 许可](LICENSE)和[第三方归属声明](ATTRIBUTIONS.MD)。模型权重及文本编码器由用户按[节点安装说明](../README.md)另行安装，许可见各自的下载页面。

导演台对随包源码的调整如下。

- 包内模块使用相对路径导入。读取角色绑定姿势时按需加载骨架模块，避免同时初始化模型加载器。
- 生成时将 ComfyUI 的进度回调传入每段采样，并用本次请求的随机数生成器初始化动作噪声。骨架的关节坐标和参考旋转直接取自该版本的上游资源。
