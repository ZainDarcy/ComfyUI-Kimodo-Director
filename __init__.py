from .timeline_director import TimelineDirector
from .timeline_routes import routes
from server import PromptServer

for route in routes:
    getattr(PromptServer.instance.routes, route.method.lower())(route.path, **route.kwargs)(route.handler)

NODE_CLASS_MAPPINGS = {"KimodoTimelineDirector": TimelineDirector}
NODE_DISPLAY_NAME_MAPPINGS = {"KimodoTimelineDirector": "Kimodo 时间线导演台"}
WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
