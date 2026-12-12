#!/usr/bin/env python3
"""Build a versioned NeoCloud app archive from a release tag."""

import argparse
import json
from pathlib import Path
import re
import shutil
import tarfile
from tempfile import TemporaryDirectory


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", choices=("apps", "notes", "calculator"))
    parser.add_argument("tag")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    number = r"(?:0|[1-9][0-9]*)"
    prerelease = r"(?:-[0-9A-Za-z-]+(?:[.][0-9A-Za-z-]+)*)?"
    if re.fullmatch(rf"v{number}[.]{number}[.]{number}{prerelease}", args.tag) is None:
        parser.error("expected a version tag such as v1.2.3 or v1.2.3-rc.1")

    source = Path(__file__).resolve().parents[1] / "app"
    manifest = json.loads((source / "neocloud.json").read_text())
    entry = (source / manifest.get("entry", "main.luau")).resolve()
    if not entry.is_relative_to(source) or not entry.is_file():
        parser.error("the app entry must be a file under app/")
    public = source / "public"
    required = [public / "index.html"]
    if args.app == "calculator":
        # The Vite build: the page, its hashed module and stylesheet, and the bundled notices.
        required.append(public / "notices.txt")
        for kind in ("js", "css"):
            built = sorted((public / "assets").glob(f"*.{kind}"))
            if not built:
                parser.error(f"the app is missing a built public/assets/*.{kind}; run npm run build")
            required.extend(built)
    for path in required:
        asset = path.relative_to(public).as_posix()
        if not path.is_file():
            parser.error(f"the app is missing public/{asset}")
        try:
            path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            parser.error(f"public/{asset} must be UTF-8")

    version = args.tag[1:]
    manifest["version"] = version
    args.output.mkdir(parents=True, exist_ok=True)
    archive = (args.output / f"{args.app}-{version}.tar.gz").resolve()
    with TemporaryDirectory() as scratch:
        app = Path(scratch) / "app"
        shutil.copytree(source, app)
        (app / "neocloud.json").write_text(json.dumps(manifest, indent=2) + "\n")
        page = app / "public" / "index.html"
        html = page.read_text(encoding="utf-8")
        if "v0.0.0-dev" in html:
            page.write_text(html.replace("v0.0.0-dev", args.tag), encoding="utf-8")
        with tarfile.open(archive, "w:gz") as release:
            for child in sorted(app.iterdir()):
                release.add(child, arcname=child.name)
    print(archive)


if __name__ == "__main__":
    main()
