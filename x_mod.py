import re, sys
s = open('/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js', encoding='utf-8', errors='replace').read()

def mod(num):
    for pat in ('%d:function(' % num, '%d:(e,t,n)=>' % num, '%d:(e,t)=>' % num):
        i = s.find(pat)
        if i >= 0:
            return i
    return -1

def show(num, limit=6000):
    i = mod(num)
    if i < 0:
        print('NOT FOUND', num); return
    print('=== module', num, 'at', i)
    print(s[i:i+limit].replace('\n', ' '))

for a in sys.argv[1:]:
    show(int(a))
    print()
