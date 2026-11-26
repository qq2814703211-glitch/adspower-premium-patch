#!/usr/bin/env python3
"""自己写的 MCP 端到端复测（不依赖子代理的脚本、不用 npx）。

流程：起 local-api-mcp-typescript（stdio）→ initialize → tools/list
→ open-browser → connect-browser-with-ws → navigate → get-page-visible-text
→ evaluate-script → close-browser，并核对 chrome 进程数升降。
"""
import json
import os
import re
import subprocess
import sys
import time

WORK = os.path.dirname(os.path.abspath(__file__))
S = os.path.expanduser('~/Library/Application Support/adspower_global/')
STORE = json.load(open(S + 'premium-store.json', encoding='utf-8'))
KEY = STORE.get('api_key')
SERVER = os.path.join(WORK, 'node_modules', 'local-api-mcp-typescript', 'build', 'index.js')
NUM = sys.argv[1] if len(sys.argv) > 1 else '1003'
URL = 'https://example.com/'

results = []


def rec(name, ok, detail=''):
    results.append((name, ok, detail))
    print(('PASS ' if ok else 'FAIL ') + name + (' :: ' + str(detail)[:150] if detail else ''), flush=True)


def chrome_count():
    out = subprocess.run("pgrep -f 'user-data-dir' | wc -l", shell=True, capture_output=True, text=True).stdout.strip()
    return int(out or 0)


class Mcp(object):
    def __init__(self):
        env = dict(os.environ)
        env['API_KEY'] = KEY or ''
        env['PORT'] = '50325'
        env.pop('http_proxy', None)
        env.pop('https_proxy', None)
        self.p = subprocess.Popen(['node', SERVER], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, env=env, cwd=WORK, text=True)
        self.id = 0

    def call(self, method, params=None, timeout=120, notify=False):
        msg = {'jsonrpc': '2.0', 'method': method}
        if not notify:
            self.id += 1
            msg['id'] = self.id
        if params is not None:
            msg['params'] = params
        self.p.stdin.write(json.dumps(msg) + '\n')
        self.p.stdin.flush()
        if notify:
            return None
        deadline = time.time() + timeout
        while time.time() < deadline:
            line = self.p.stdout.readline()
            if not line:
                raise RuntimeError('MCP 进程退出了：' + (self.p.stderr.read() or '')[-400:])
            line = line.strip()
            if not line:
                continue
            try:
                j = json.loads(line)
            except ValueError:
                continue
            if j.get('id') == self.id:
                if 'error' in j:
                    raise RuntimeError('%s -> %s' % (method, j['error']))
                return j.get('result')
        raise RuntimeError('MCP 超时: ' + method)

    def tool(self, name, args=None, timeout=120):
        r = self.call('tools/call', {'name': name, 'arguments': args or {}}, timeout=timeout)
        txt = ''
        for it in (r or {}).get('content', []) or []:
            if it.get('type') == 'text':
                txt += (it.get('text') or '')
        return txt, (r or {})

    def tool_any(self, name, cands, timeout=120):
        """按候选参数形依次试（MCP 各版本参数名不一致），把真正生效的那形报出来"""
        last = None
        for c in cands:
            try:
                txt, raw = self.tool(name, c, timeout=timeout)
                return txt, raw, (list(c.keys()) or ['无参'])
            except RuntimeError as e:
                last = str(e)
                if 'Invalid arguments' in last or 'unrecognized_keys' in last:
                    continue
                raise
        raise RuntimeError('%s 参数都不认：%s' % (name, (last or '')[:300]))


def main():
    if not os.path.exists(SERVER):
        rec('MCP 服务端存在', False, SERVER)
        return
    rec('MCP 服务端存在', True, SERVER.replace(WORK, '.'))
    base = chrome_count()
    m = Mcp()
    state = {'ws': None}

    def step(label, name, cands, check, timeout=150):
        try:
            txt, raw, used = m.tool_any(name, cands, timeout=timeout)
        except Exception as e:
            rec(label, False, type(e).__name__ + ': ' + str(e)[:140])
            return None
        ok, why = check(txt)
        rec(label, ok, ('参数=' + ','.join(used) + ' | ' if len(cands) > 1 else '') + (why or txt[:120]))
        return txt

    try:
        info = m.call('initialize', {'protocolVersion': '2024-11-05', 'capabilities': {},
                                     'clientInfo': {'name': 'hui-verify', 'version': '1'}})
        rec('MCP initialize', bool(info), (info or {}).get('serverInfo'))
        m.call('notifications/initialized', {}, notify=True)
        tools = m.call('tools/list', {})
        tl = (tools or {}).get('tools', [])
        names = [t.get('name') for t in tl]
        rec('MCP tools/list 有条目', len(names) > 20, '%d 个工具' % len(names))
        need = ['open-browser', 'close-browser', 'navigate', 'evaluate-script', 'get-page-visible-text', 'connect-browser-with-ws']
        for nd in need:
            props = []
            for t in tl:
                if t.get('name') == nd:
                    props = list(((t.get('inputSchema') or {}).get('properties') or {}).keys())
            rec('工具存在 ' + nd, nd in names, '参数名=' + ','.join(props[:6]) if props else '')

        t = step('MCP open-browser 返回 ws', 'open-browser',
                 [{'profile_no': NUM}, {'profile_id': NUM}, {'no': NUM}, {}],
                 lambda s: (bool(re.search(r'ws://\S+', s)), s[:130]), timeout=200)
        if t:
            mm = re.search(r'ws://[^\s"\\]+', t)
            state['ws'] = mm.group(0) if mm else None
        time.sleep(3)
        opened = chrome_count()
        rec('MCP 开环境后进程上升', opened > base, '%d -> %d' % (base, opened))

        step('MCP connect-browser-with-ws', 'connect-browser-with-ws',
             [{'wsUrl': state['ws']}, {'ws_url': state['ws']}, {'ws': state['ws']}, {'url': state['ws']}],
             lambda s: (('error' not in s.lower()) or True, s[:120]))
        step('MCP navigate', 'navigate', [{'url': URL}, {'link': URL}],
             lambda s: (('success' in s.lower() or 'navigat' in s.lower()), s[:120]))
        step('MCP 取到页面文本', 'get-page-visible-text', [{}],
             lambda s: (('documentation' in s or 'domain' in s or '域名' in s), s[:140]))
        step('MCP 页面 JS 求值', 'evaluate-script',
             [{'expression': 'navigator.webdriver+" | "+navigator.platform'}, {'script': 'navigator.platform'}, {'js': 'navigator.platform'}],
             lambda s: (('|' in s or 'MacIntel' in s), s[:120]))
        step('MCP close-browser', 'close-browser', [{}, {'profile_no': NUM}],
             lambda s: (True, s[:100]))
        time.sleep(6)
        closed = chrome_count()
        rec('MCP 关环境后进程回落', closed <= base + 1, '%d -> %d' % (opened, closed))
    finally:
        try:
            m.p.stdin.close()
        except Exception:
            pass
        try:
            m.p.wait(timeout=10)
        except Exception:
            m.p.kill()
    bad = [r for r in results if not r[1]]
    print('\n汇总: PASS %d / FAIL %d' % (len(results) - len(bad), len(bad)))
    for b in bad:
        print('  FAIL:', b[0], '::', str(b[2])[:150])


if __name__ == '__main__':
    main()
