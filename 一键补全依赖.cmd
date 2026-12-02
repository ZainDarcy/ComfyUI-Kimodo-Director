@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
set "PYTHONUTF8=1"
echo Kimodo 导演台 · ComfyUI 节点版环境检查
echo 此工具使用当前 ComfyUI 的 Python，并校验动作模型和文本编码器。
set "NODE_DIR=%~dp0"
set "CORE=%NODE_DIR%..\.."
if not exist "%CORE%\folder_paths.py" goto :wrong_folder
if not exist "%NODE_DIR%__init__.py" goto :wrong_folder
if not exist "%NODE_DIR%install\setup_dependencies.py" goto :incomplete
if not exist "%NODE_DIR%install\setup_models.json" goto :incomplete
if defined KIMODO_PYTHON goto :run
for %%P in ("%CORE%\.venv\Scripts\python.exe" "%CORE%\venv\Scripts\python.exe" "%CORE%\..\python_embeded\python.exe" "%CORE%\..\python\python.exe" "%CORE%\..\.venv\Scripts\python.exe") do if not defined KIMODO_PYTHON if exist "%%~fP" set "KIMODO_PYTHON=%%~fP"
if defined KIMODO_PYTHON goto :run
echo 请选择启动这套 ComfyUI 所用的 python.exe。
for /f "usebackq delims=" %%P in (`powershell.exe -NoProfile -STA -Command "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $f=New-Object Windows.Forms.OpenFileDialog; $f.FileName='python.exe'; if($f.ShowDialog() -eq 'OK'){$f.FileName}"`) do set "KIMODO_PYTHON=%%P"
:run
if not exist "%KIMODO_PYTHON%" goto :no_python
"%KIMODO_PYTHON%" -B -u -X utf8 "%NODE_DIR%install\setup_dependencies.py" %*
set "RESULT=%ERRORLEVEL%"
goto :finish
:incomplete
echo 安装文件不完整。请重新解压整个导演台 ZIP，并保留脚本旁的 install 文件夹。
set "RESULT=1"
goto :finish
:wrong_folder
echo 请先解压 ZIP，把含有此脚本和 __init__.py 的整个导演台文件夹放到 ComfyUI 的 custom_nodes 中，再双击此脚本。
set "RESULT=1"
goto :finish
:no_python
echo 没有选中这套 ComfyUI 的 Python。
set "RESULT=1"
:finish
if not defined KIMODO_NO_PAUSE pause
exit /b %RESULT%
