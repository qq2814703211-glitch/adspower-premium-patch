#!/usr/bin/env python3
"""把 main.min.js 恢复到「只有文件头 + 一份 shim」的干净状态，再插入当前 shim。"""
import io
import os
import sys

MARK = 'ADS-CLOUD-STUB-SHIM'
END = '\n})();\n'
target = sys.argv[1]
shimp = sys.argv[2]

s = io.open(target, encoding='utf-8').read()
shim = io.open(shimp, encoding='utf-8').read()
if not shim.endswith('\n'):
    shim += '\n'

i = s.find(MARK)
if i < 0:
    print('没有 shim，直接插入')
    line_start = s.find('*/') + 2
    head, tail = s[:line_start], s[line_start:]
else:
    line_start = s.rfind('\n', 0, i) + 1
    head = s[:line_start]
    tail = s[line_start:]
    cuts = 0
    while tail.lstrip().startswith('/*!' + ' ' + MARK) or tail.lstrip().startswith('/*!' + MARK):
        j = tail.find(END)
        if j < 0:
            print('警告：找不到段尾')
            break
        tail = tail[j + len(END):]
        cuts += 1
        if cuts > 6:
            break
    sys.stderr.write('剥掉的 shim 段数: %d\n' % cuts)

out = head.rstrip('\n') + '\n' + shim + tail.lstrip('\n')
same = (out == s)
io.open(target, 'w', encoding='utf-8').write(out)
print('剥掉的 shim 段数: %d' % locals().get('cuts', 0), file=sys.stderr)
print('NEW' if not same else 'ALREADY')
print('标记次数: %d | norm 次数: %d | 大小: %d' % (out.count(MARK), out.count('function norm'), len(out)), file=sys.stderr)
