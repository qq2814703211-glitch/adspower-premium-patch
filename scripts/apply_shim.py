#!/usr/bin/env python3
"""把云端替身 shim 前置写进本地服务的 main.min.js（幂等）。

用法: apply_shim.py <main.min.js 路径> <shim_prepend.js 路径>
退出码: 0=已打或本次打上  2=目标文件还不存在  1=结构不符没敢动
"""
import io
import os
import re
import shutil
import sys

MARK = 'ADS-CLOUD-STUB-SHIM'


def read(p):
    return io.open(p, encoding='utf-8').read()


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    target, shimp = sys.argv[1], sys.argv[2]
    if not os.path.exists(target):
        print('目标还不存在:', target)
        return 2
    src = read(target)
    shim = read(shimp)
    if not shim.endswith('\n'):
        shim += '\n'

    i = src.find('/*!' + MARK)
    if i > -1:
        j = src.find('\n})();\n', i)
        if j < 0:
            print('已有标记但找不到 shim 结尾，没敢动:', target)
            return 1
        j += len('\n})();\n')
        cur = src[i:j]
        ver = re.search(r'SHIM v(\d+)', shim)
        cver = re.search(r'SHIM v(\d+)', cur)
        if cur == shim:
            print('shim 已是最新，无需改动')
            return 0
        if ver and cver and ver.group(1) == cver.group(1):
            print('shim 版本相同(v%s)，只刷新内容' % ver.group(1))
        out = src[:i] + shim + src[j:]
    else:
        k = src.find('*/')
        if k < 0 or k > 400:
            print('找不到文件头注释结尾，没敢动:', target)
            return 1
        out = src[:k + 2] + '\n' + shim + src[k + 2:]

    bak = target + '.bak-shim'
    if not os.path.exists(bak):
        shutil.copy2(target, bak)
    io.open(target, 'w', encoding='utf-8').write(out)
    print('shim 已写入 %s（%d -> %d，备份 %s）' % (os.path.basename(target), len(src), len(out), os.path.basename(bak)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
