#!/usr/bin/env python3
"""Build the unified endpoint inventory (path, method, files)."""
import re, json, collections

PREFIX = r'(?:sys|fbcc|client|payment|rpav2|mix|user)'
SPA = "_fa53b.CCxTGix7.js"
MAIN = "app_extracted/dist/static/lib/main.min.js"


def clean(p):
    p = p.lstrip('/')
    p = re.sub(r'(?<!/)\$\{[^}]*\}$', '', p)
    p = re.sub(r'\?.*$', '', p)
    p = re.sub(r'\$\{[^}]*\}', '{param}', p)
    p = re.sub(r'\{[^}]*\}', '{param}', p)
    return p.rstrip('/')


inv = collections.defaultdict(lambda: {"methods": set(), "files": set(), "inferred": False})

# 1. SPA call sites
cs = json.load(open("/tmp/api_call_sites.json"))
for p, v in cs.items():
    e = inv[clean(p)]
    e["methods"] |= {m for m in v["methods"] if m != "?"}
    e["files"] |= set(v["files"])

main_src = open(MAIN, encoding='utf-8', errors='replace').read()

# 2. constant name -> path, and constant name -> verb (from .get.call/.post.call)
consts = {}
for m in re.finditer(r't\.([A-Z][A-Z0-9_]+)\s*=\s*"((?:' + PREFIX + r')/[^"]+)"', main_src):
    consts[m.group(1)] = m.group(2)
verb = {}
for m in re.finditer(r'\.(get|post|put|delete)\.call\(this\s*,\s*[A-Za-z_$][\w$.]*\.([A-Z][A-Z0-9_]{2,})', main_src):
    verb[m.group(2)] = m.group(1).upper()

HEUR_GET = re.compile(r'/(get|list|count|info|check|query|detail|lastest|latest)(-|$)')
for name, raw in consts.items():
    p = clean(raw)
    e = inv[p]
    e["files"].add("main.min.js")
    if name in verb:
        e["methods"].add(verb[name])
    elif HEUR_GET.search(p) or p.endswith(('get', '/list')):
        e["methods"].add("GET*")
    else:
        e["methods"].add("POST*")

# 3. registry table in the SPA (authoritative path+method)
spa_src = open(SPA, encoding='utf-8', errors='replace').read()
for m in re.finditer(r'\{key:"([^"]+)",scene:"([^"]*)",method:"([A-Z]+)",path:"([^"]*)"', spa_src):
    e = inv[clean(m.group(4))]
    e["methods"].add(m.group(3))
    e["files"].add("registry")

json.dump({k: {"methods": sorted(v["methods"]), "files": sorted(v["files"])}
           for k, v in sorted(inv.items())}, open("/tmp/inventory.json", "w"), ensure_ascii=False, indent=1)
print("total:", len(inv), "| unknown:", sum(1 for v in inv.values() if not v["methods"]),
      "| inferred-only:", sum(1 for v in inv.values() if all(m.endswith('*') for m in v["methods"])))
print(collections.Counter(k.split('/')[0] for k in inv))
