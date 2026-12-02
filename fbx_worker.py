"""Entry point for the isolated FBX SDK process in source and binary installs."""
import json
import os
from pathlib import Path
import sys
import traceback

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    try:
        operation, source, target = sys.argv[1:]
        if operation == "bake":
            from character_fbx import main
            main(Path(source), target)
        elif operation == "bind":
            from reference_fbx import read
            read(Path(source), Path(target))
        elif operation == "edit":
            from timeline_edits import write
            write(Path(source), Path(target), json.load(sys.stdin))
        else:
            raise ValueError(f"未知的 FBX 操作 {operation}")
    except Exception:
        traceback.print_exc()
        sys.stderr.flush()
        os._exit(1)
    # Some Windows SDK bindings crash during interpreter shutdown.
    os._exit(0)
