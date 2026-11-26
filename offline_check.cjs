// Offline load check: serve spa/ and boot it in headless chromium.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = process.argv[2];
const PORT = 8765;
const MIME = {
    '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
    '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
    '.ico': 'image/x-icon', '.wasm': 'application/wasm',
};

const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(ROOT, p);
    if (p === '/' || p === '') file = path.join(ROOT, 'index.html');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        // SPA history fallback, like the real server
        if (!path.extname(p)) {
            file = path.join(ROOT, 'index.html');
        } else {
            res.statusCode = 404;
            return res.end('404');
        }
    }
    const ext = path.extname(file).toLowerCase();
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
});

(async () => {
    await new Promise(r => server.listen(PORT, '127.0.0.1', r));
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME_BIN || undefined,
        args: ['--no-sandbox'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    const bad = [];
    const errors = [];
    page.on('response', r => {
        if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`);
    });
    page.on('requestfailed', r => bad.push(`FAIL ${r.url()} ${r.failure()?.errorText || ''}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 300)));

    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(4000);

    const info = await page.evaluate(() => ({
        title: document.title,
        appLen: (document.getElementById('app')?.innerHTML || '').length,
        scripts: [...document.querySelectorAll('script[src]')].map(s => s.src.split('/').pop()),
        bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
        hasLoginForm: !!document.querySelector('input[type=password], input[name=password], input[placeholder*="ail"]'),
    }));
    await page.screenshot({ path: 'offline_load.png', fullPage: false });
    console.log(JSON.stringify({ ...info, bad: [...new Set(bad)], errors: [...new Set(errors)] }, null, 1));

    await browser.close();
    server.close();
    process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
