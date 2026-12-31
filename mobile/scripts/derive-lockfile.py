"""Derives mobile/pnpm-lock.yaml from frontend/pnpm-lock.yaml for offline installs.

Usage, from mobile/:
    python3 -I scripts/derive-lockfile.py ../frontend/pnpm-lock.yaml package.json pnpm-lock.yaml

Only the importer "." is replaced by the packages of package.json, taken
unchanged from the frontend's importer; a package the frontend does not have
is an error. pnpm-workspace.yaml must stay a copy of the frontend's. Install
with: pnpm install --offline --frozen-lockfile --trust-lockfile
"""
import json
import sys

import yaml

source, package, target = sys.argv[1:4]
with open(source, encoding="utf-8") as f:
    docs = list(yaml.safe_load_all(f))
with open(package, encoding="utf-8") as f:
    want = json.load(f)
main = docs[-1]
importer = main["importers"]["."]
sections = ("dependencies", "devDependencies")
new = {}
for section in sections:
    for name, version in want.get(section, {}).items():
        entry = next((importer[s][name] for s in sections if name in importer.get(s, {})), None)
        if entry is None:
            sys.exit(f"not in the frontend: {name}")
        if entry["specifier"] != version:
            sys.exit(f"{name}: package.json has {version}, the frontend {entry['specifier']}")
        new.setdefault(section, {})[name] = entry
main["importers"]["."] = new
text = yaml.safe_dump_all(docs, sort_keys=False, explicit_start=False)
with open(target, "w", encoding="utf-8") as f:
    f.write("---\n")
    f.write(text.replace("\n...\n", "\n").replace("\n---\n", "\n\n---\n"))
