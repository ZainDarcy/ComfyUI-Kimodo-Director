from importlib.machinery import PathFinder

if PathFinder.find_spec("director_node", __path__) is None:
    raise ImportError("未找到与当前 Python 匹配的导演台核心。此节点发行包适用于 Windows x64 CPython 3.12，请确认节点包解压完整。")

from .director_node import KimodoDirector
from .timeline_routes import routes
from server import PromptServer

for route in routes:
    getattr(PromptServer.instance.routes, route.method.lower())(route.path, **route.kwargs)(route.handler)

NODE_CLASS_MAPPINGS = {"KimodoDirector": KimodoDirector}
NODE_DISPLAY_NAME_MAPPINGS = {"KimodoDirector": "Kimodo 导演台"}
WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
