"""Copy the local Unity SDK into the ignored Assets directory."""
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent.parent / "multiplayer-api/sdks/unity/Multiplayer"
if not (source / "Client.cs").is_file():
    sys.exit("Pass the SDK Multiplayer directory containing Client.cs.")
target = root / "Assets/Multiplayer"
shutil.copytree(source, target, dirs_exist_ok=True, ignore=shutil.ignore_patterns("Dvs", "Dvs.meta"))
print(f"SDK ready in {target}")
