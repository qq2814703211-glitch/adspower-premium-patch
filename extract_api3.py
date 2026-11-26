#!/usr/bin/env python3
"""Extract endpoints with method resolved inside the enclosing object literal."""
import re, json, sys, collections

PREFIX = r'(?:sys|fbcc|client|payment|rpav2|mix|user)'
URL_LIT = re.compile(r'url\s*:\s*(["\'`])((?:\$\{[^}]{0,40}\})?/?' + PREFIX + r'/[^"\'`\s]*)["\'`]')
GET_LIT = re.compile(r'\.(get|post|put|delete)\(\s*([`"\'])((?:\$\{[^}]{0,40}\})?/?' + PREFIX + r'/[^"\'`\s]*)\2', re.I)
METHOD = re.compile(r'method\s*:\s*(["\'])(get|post|put|delete|patch)\1', re.I)
SKIP = ('sys/class/', 'sys/firmware/', 'sys/bus/', 'client/class/', 'client/kernel/',
        'client/dev/', 'client/fs/', 'sys/kernel/', 'sys/dev/')


def enclosing_object(s, pos):
    """Innermost unmatched '{' before pos, then its matching '}'."""
    depth = 0
    i = pos
    start = None
    while i > max(0, pos - 900):
        c = s[i]
        if c == '}':
            depth += 1
        elif c == '{':
            if depth == 0:
                start = i
                break
            depth -= 1
        i -= 1
    if start is None:
        return None
    # forward match
    depth = 0
    j = start
    limit = min(len(s), start + 1200)
    while j < limit:
        c = s[j]
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return s[start:j + 1], start
        elif c in '"\'':
            q = c
            j += 1
            while j < limit and s[j] != q:
                if s[j] == '\\':
                    j += 1
                j += 1
        j += 1
    return s[start:limit], start


def norm(path):
    path = re.sub(r'^\$\{[^}]*\}', '', path).lstrip('/')
    path = re.sub(r'\$\{[^}]*\}', '{param}', path)
    path = re.sub(r'\{[^}]*\}', '{param}', path)
    return path.split('?')[0].rstrip('/')


def scan(f):
    s = open(f, encoding='utf-8', errors='replace').read()
    out = {}
    hits = [(m.start(), m.group(2), None) for m in URL_LIT.finditer(s)]
    hits += [(m.start(), m.group(3), m.group(1).upper()) for m in GET_LIT.finditer(s)]
    for pos, raw, meth in sorted(hits):
        p = norm(raw)
        if not re.match(r'^(' + PREFIX + r')/[a-zA-Z0-9_\-/]', p) or p.startswith(SKIP):
            continue
        m = meth
        obj = enclosing_object(s, pos)
        if not m and obj:
            mm = METHOD.search(obj[0])
            if mm:
                m = mm.group(2).upper()
        rec = out.setdefault(p, {"files": set(), "methods": collections.Counter(), "ctx": []})
        rec["files"].add(f.split('/')[-1])
        rec["methods"][m or "?"] += 1
        if len(rec["ctx"]) < 2:
            rec["ctx"].append(s[max(0, pos - 200):pos + 150].replace("\n", " "))
    return out


if __name__ == "__main__":
    agg = {}
    for f in sys.argv[1:]:
        for k, v in scan(f).items():
            a = agg.setdefault(k, {"files": set(), "methods": collections.Counter(), "ctx": []})
            a["files"] |= v["files"]
            a["methods"].update(v["methods"])
            for c in v["ctx"]:
                if len(a["ctx"]) < 2:
                    a["ctx"].append(c)
    ser = {k: {"files": sorted(v["files"]), "methods": dict(v["methods"]), "ctx": v["ctx"]}
           for k, v in sorted(agg.items())}
    json.dump(ser, open("/tmp/api_call_sites.json", "w"), ensure_ascii=False, indent=1)
    print("unique:", len(ser), "| unresolved method:", sum(1 for v in ser.values() if "?" in v["methods"]))
    print(collections.Counter(k.split('/')[0] for k in ser))
    print(collections.Counter(next(iter(v["methods"])) for v in ser.values()))
