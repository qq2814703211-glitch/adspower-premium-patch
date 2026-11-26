import io, os, sys

TARGET = os.path.expanduser('~/Library/Application Support/adspower_global/cwd_global/lib/main.min.js')
SHIM = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shim_prepend.js')
MARK = 'ADS-CLOUD-STUB-SHIM'

shim = io.open(SHIM, encoding='utf-8').read()
src = io.open(TARGET, encoding='utf-8').read()

if MARK in src[:8000]:
    print('already patched, nothing to do')
    sys.exit(0)

anchor = '*/'
i = src.find(anchor)
if i < 0 or i > 400:
    print('anchor not found; aborting')
    sys.exit(1)

head = src[:i + len(anchor)]
tail = src[i + len(anchor):]
out = head + '\n' + shim + tail
io.open(TARGET, 'w', encoding='utf-8').write(out)
print('patched', TARGET, len(src), '->', len(out))
