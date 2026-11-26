import io, os, sys

T = '/Users/dearglory/Global-session/adspower-re-20261107/app_full/dist/premium-backend.js'
B = '/Users/dearglory/Global-session/adspower-re-20261107/cloud_stub_block.js'
MARK = 'local cloud stand-in'

src = io.open(T, encoding='utf-8').read()
block = io.open(B, encoding='utf-8').read()

if MARK in src:
    print('stub block already present')
else:
    anchor = '// ---------------------------------------------------------------- CDP Fetch'
    i = src.find(anchor)
    if i < 0:
        print('anchor missing; abort')
        sys.exit(1)
    src = src[:i] + block + '\n' + src[i:]
    print('inserted stub block')

old = "  startAutomationApi();\n"
new = "  startAutomationApi();\n  try { startCloudStub(); } catch (e) { log('cloud stub start failed', e && e.message); }\n"
if 'startCloudStub();' not in src:
    if old not in src:
        print('whenReady anchor missing; abort')
        sys.exit(1)
    src = src.replace(old, new, 1)
    print('hooked startCloudStub')

io.open(T, 'w', encoding='utf-8').write(src)
print('written', len(src))
