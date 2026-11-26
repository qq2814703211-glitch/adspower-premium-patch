// ---------------------------------------------------------------- local cloud stand-in
// AdsPower 的本地服务（cwd_global/lib/main.min.js）用 axios 直连 api-global.adspower.net：
// 会员态判断在云端，所以列表/分组/标签/代理全被 3500 挡掉，get-company-config 还会 30s 超时
// （open-browser 因此报 Profile does not exist）。渲染层的 CDP 拦截管不到这条链路。
//
// 这里的做法：main.min.js 顶部有 shim 把「本地能答」的云端路径改写到 127.0.0.1:20731，
// 由这个服务按本地档案库作答；shim 只改写这些路径，其余（登录、client/*、统计等）
// 仍在本地服务进程里原样发往真云端，body/header 都不用重放。
const CLOUD_PORT = Number(process.env.ADS_CLOUD_PORT || 20731);
let cloudStubSrv = null;

function stubGroupName(batchId) {
  const st = loadStore();
  const id = String(batchId || '0');
  const g = (st.groups || []).filter((x) => String(x.batch_id) === id)[0];
  if (g) return g.batch_name || '';
  return id === '0' ? '未分组' : '';
}

function stubNum(p) { return String(p.number || p.acc_id || ''); }

function stubRow(p, idx) {
  const fc = p.fingerprint_config || {};
  const pc = p.user_proxy_config || {};
  const id = String(p.id || '');
  const num = stubNum(p);
  const name = p.name || '';
  const gid = String(p.batch_id || '0');
  const gname = stubGroupName(gid);
  const ct = p.created_time || '';
  const lo = p.last_openfb_time || '';
  return {
    id: id, user_id: id, profile_id: id,
    serial_number: num, acc_id: num, number: num, profile_no: num, profile_serial_number: num,
    name: name, profile_name: name,
    group_id: gid, batch_id: gid, group_name: gname, batch_name: gname,
    domain_name: p.domain_name || '', platform: p.domain_name || '',
    ip: p.ip || '', ip_country: p.ip_country || '', ip_region: p.ip_region || '', ip_city: p.ip_city || '',
    ipchecker: p.ipchecker || 'ip2location', proxy_soft: pc.proxy_soft || 'no_proxy',
    remark: p.login_user_comment || '', login_user_comment: p.login_user_comment || '',
    username: p.login_user || '', login_user: p.login_user || '', password: p.password || '',
    created_time: ct, created_at: ct, last_open_time: lo, last_openfb_time: lo,
    open_status: 0, is_open: '0', status: '1', is_del: '0', can_edit: '1',
    sys_app_cate_id: String(p.sys_app_cate_id || '0'), category_id: String(p.sys_app_cate_id || '0'),
    openfb_urls: p.openfb_tab || [], tabs: p.openfb_tab || [],
    fbcc_user_tag: [], profile_tags: [], fbcc_user_tag_ids: [],
    storage_strategy: p.storage_strategy || '0',
    browser_kernel_config: fc.browser_kernel_config || { version: '156', type: 'chrome' },
    user_proxy_config: pc, fingerprint_config: fc,
    ua: fc.ua || '', random_ua: fc.random_ua || { ua_browser: '', ua_version: '', ua_system_version: '' }
  };
}

// 开关环境要把整份档案交给本地服务：fingerprint_config / user_proxy_config 必须是对象
function stubProfileFull(p) {
  const c = JSON.parse(JSON.stringify(p));
  const fc = c.fingerprint_config || {};
  c.fingerprint_config = fc;
  c.browser_kernel_config = fc.browser_kernel_config || { version: '156', type: 'chrome' };
  if (!c.user_proxy_config || typeof c.user_proxy_config !== 'object') c.user_proxy_config = Object.assign({}, DEFAULT_PROXY);
  c.proxy_config = c.user_proxy_config;
  c.name = c.name || '';
  c.openfb_tab = c.openfb_tab || [];
  c.storage_strategy = c.storage_strategy || '0';
  return c;
}

function stubFilter(params, body) {
  const st = loadStore();
  const ids = [];
  const nos = [];
  const push = (arr, v) => {
    if (v === undefined || v === null || v === '' || v === 'all') return;
    String(v).split(',').forEach((s) => { const t = s.trim(); if (t && t !== 'all') arr.push(t); });
  };
  [params.user_id, params.user_ids, params.ids, params.profile_id, body.user_id, body.user_ids, body.ids, body.profile_id].forEach((v) => push(ids, v));
  [params.serial_number, params.acc_id, params.profile_no, params.number, body.serial_number, body.acc_id, body.profile_no].forEach((v) => push(nos, v));
  let gid = '';
  [params.group_id, body.group_id, params.batch_id, body.batch_id].forEach((v) => { if (!gid && v !== undefined && v !== null && v !== '' && v !== 'all') gid = String(v); });
  let kw = params.name || body.name || params.keyword || body.keyword || '';
  if (!kw && params.search) {
    try {
      const s = JSON.parse(params.search);
      ((s && s.and) || []).forEach((c) => { if (!kw && c && c.val && (c.field === 'name' || c.field === 'login_user_comment')) kw = String(c.val); });
    } catch (e) {}
  }
  const all = st.order.map((id) => st.profiles[id]).filter(Boolean).filter((p) => {
    const pid = String(p.id);
    if (ids.length && ids.indexOf(pid) < 0 && ids.indexOf(String(p.number)) < 0 && ids.indexOf(String(p.acc_id)) < 0) return false;
    if (nos.length && nos.indexOf(stubNum(p)) < 0 && nos.indexOf(String(p.acc_id)) < 0) return false;
    if (gid && gid !== String(p.batch_id || '0')) return false;
    if (kw && String(p.name || '').toLowerCase().indexOf(String(kw).toLowerCase()) < 0) return false;
    return true;
  });
  const page = Math.max(1, parseInt(params.page || body.page || '1', 10) || 1);
  const size = Math.max(1, parseInt(params.page_size || params.limit || body.page_size || body.limit || '50', 10) || 50);
  return { all: all, page: page, size: size, slice: all.slice((page - 1) * size, (page - 1) * size + size) };
}

function stubListPayload(params, body) {
  const f = stubFilter(params, body);
  const rows = f.slice.map((p, i) => stubRow(p, i));
  return {
    code: 0, msg: 'success',
    data: {
      list: rows, page: f.page, page_size: f.size, limit: f.size,
      total: f.all.length, total_count: f.all.length,
      total_pages: Math.max(1, Math.ceil(f.all.length / f.size))
    }
  };
}

function stubGroupRows() {
  const st = loadStore();
  const rows = (st.groups || []).map((g, i) => {
    const n = String(st.order.filter((id) => String((st.profiles[id] || {}).batch_id || '0') === String(g.batch_id)).length);
    return {
      id: g.batch_id, batch_id: g.batch_id, group_id: g.batch_id,
      name: g.batch_name, batch_name: g.batch_name, group_name: g.batch_name,
      remark: g.remark || '', status: '1', is_default: '0',
      user_num: n, num: n, account_num: n, total: n, count: n,
      success_num: '0', fail_num: '0', success_num_total: '0',
      created_time: g.created_time || '', create_time: g.created_time || '',
      creator: '', email: '', create_user: '', list_position: String(i + 1)
    };
  });
  const un = String(st.order.filter((id) => String((st.profiles[id] || {}).batch_id || '0') === '0').length);
  rows.unshift({
    id: '0', batch_id: '0', group_id: '0', name: '未分组', batch_name: '未分组', group_name: '未分组',
    remark: '', status: '1', is_default: '1', user_num: un, num: un, account_num: un, total: un, count: un,
    success_num: '0', fail_num: '0', success_num_total: '0', created_time: '', create_time: '',
    creator: '', email: '', create_user: '', list_position: '0'
  });
  return rows;
}

function cloudAnswer(pathname, method, params, body) {
  const st = loadStore();
  const p = String(pathname || '/').replace(/\/+$/, '') || '/';

  if (p === '/sys/config/global-val/get-local-api-limit') {
    return { code: 0, msg: 'success', data: {} };
  }

  if (p === '/sys/config/global-val/get-val') {
    const keys = String(params.key || '').split(',').filter(Boolean);
    const list = {};
    keys.forEach((k) => { list[k] = k === 'PLATFORM_CONFIG' ? {} : []; });
    return { code: 0, msg: 'success', data: { list: list } };
  }

  if (p === '/sys/application/application/cate-list') {
    return { code: 0, msg: 'success', data: { list: [], page: 1, page_size: 50, total: '0' } };
  }

  if (p === '/sys/company/company/get-company-config') {
    const list = {
      ip_auto_proxy: '0', auto_proxy: '0', openfb_tab: '0', openfb_cookie: '0', openfb_bookmarks: '0',
      sync_password: '0', custom_icon: '0', custom_icon_position: '0', custom_icon_text_only: '0',
      luminati_session: '0', fb_network_acceleration_open: '0', browser_bookmarks: '',
      ignore_agent_config: '', name: '', browser_security_lock: '0', browser_security_lock_ignore_ids: '',
      timezone_geolocation: '0', open_google_api: '0', sync_browser_cache: '0', sync_localstorage_cache: '0',
      sync_indexeddb_cache: '0', sync_extension_cache: '0', sync_history: '0', sync_passkey: '0',
      translate_webpages: '0', disable_image: '0', blacklist: '', whitelist: '', url_list_user_role_active: '0',
      image_size: '', disable_video: '0', no_detect_tab: '0', browser_bookmarks_config: '',
      not_sync_cache_not_open: '0', not_find_proxy_not_open: '0', not_match_country_not_open: '0',
      domain_https: '0', del_slow_storage_switch: '0', del_slow_storage_content: '',
      disabled_browser_plugin_install_remove: '0', ban_dev_tools: '0', virtual_camera: '0', new_mobile_mode: '0',
      application_center: [], ip_scan_channel: 'ip2location'
    };
    return { code: 0, msg: 'success', data: { list: list, page: 1, page_size: 1, total: '1' } };
  }

  // ---- 环境档案：列表
  if (p === '/fbcc/local-api/get-user-list' || p === '/fbcc/user/get-user-list') {
    return stubListPayload(params, body);
  }
  if (p === '/fbcc/local-api/get-user-fb-list' || p === '/fbcc/local-api/fbbird-user-list' ||
      p === '/fbcc/local-api/get-sys-user-list-by-api' || p === '/fbcc/local-api/list-fbcc-user-recycle-by-api' ||
      p === '/fbcc/local-api/list-fbcc-user-tag-by-api' || p === '/fbcc/local-api/get-proxy-list-by-api' ||
      p === '/fbcc/user/get-open-app-list') {
    return { code: 0, msg: 'success', data: { list: [], page: 1, page_size: 50, total: '0', total_count: 0 } };
  }
  if (p === '/fbcc/local-api/get-traffic-usage-by-api') {
    return { code: 0, msg: 'success', data: { list: [], total: '0', used: '0', traffic_total: '0', traffic_used: '0' } };
  }

  // ---- 开关环境：本地服务要整份档案
  if (p === '/fbcc/user/get-open-user-list') {
    const f = stubFilter(params, body);
    const hit = f.all[0];
    if (!hit) return { code: 0, msg: 'success', data: { list: [], page: 1, page_size: 50, total: '0' } };
    const row = stubProfileFull(hit);
    return { code: 0, msg: 'success', data: { list: [row], page: 1, page_size: 50, total: '1', total_count: 1 } };
  }
  if (p === '/fbcc/local-api/user-detail') {
    const f = stubFilter(params, body);
    const hit = f.all[0];
    if (!hit) return { code: -1, msg: 'Profile does not exist' };
    return { code: 0, msg: 'success', data: stubProfileFull(hit) };
  }

  // ---- 环境档案：增 / 改 / 删
  if (p === '/fbcc/user/create-user' || p === '/fbcc/user/single-import-user') {
    const r = createProfile(body);
    return r;
  }
  if (p === '/fbcc/user/update-user' || p === '/fbcc/user/update-user-info') {
    return updateProfile(body);
  }
  if (p === '/fbcc/user/batch-del' || p === '/fbcc/user/batch-del-v2' || p === '/fbcc/user/delete') {
    return deleteProfiles(body);
  }
  if (p === '/fbcc/user/get-user-count') {
    return { code: 0, msg: 'success', data: { total: String(st.order.length) } };
  }
  if (p === '/fbcc/user/check-security-lock-account' || p === '/fbcc/user/check-user-show-tips' || p === '/fbcc/user/none-exists') {
    const f = stubFilter(params, body);
    log('STUB-CHECK', p.slice(-28), 'ids=' + String(body.ids || params.ids || '').slice(0, 60), 'ok=' + f.all.length);
    return { code: 0, msg: 'success', data: { count: String(f.all.length), error_type: '', list: [] } };
  }

  // ---- 分组
  if (p === '/fbcc/local-api/get-sys-user-group-list-by-api' || p === '/fbcc/batch/get-batch-list' ||
      p === '/fbcc/batch/get-user-batch-list') {
    const rows = stubGroupRows();
    return { code: 0, msg: 'success', data: { list: rows, page: 1, page_size: 50, total: rows.length, total_count: rows.length } };
  }
  if (p === '/fbcc/batch/get-user-batch-count') {
    return { code: 0, msg: 'success', data: { total: String(stubGroupRows().length) } };
  }
  if (p === '/fbcc/batch/create-batch') {
    if (!st.groups) st.groups = [];
    const gid = genId();
    st.groups.push({ batch_id: gid, batch_name: body.batch_name || body.name || ('group-' + (st.groups.length + 1)), remark: body.remark || '', created_time: String(Math.floor(Date.now() / 1000)) });
    saveStore();
    log('STUB-GROUP-CREATE', gid, body.batch_name || body.name || '');
    return { code: 0, msg: 'success', data: { batch_id: gid, group_id: gid } };
  }
  if (p === '/fbcc/local-api/update-batch-name') {
    const gid = String(body.batch_id || params.batch_id || '');
    const g = (st.groups || []).filter((x) => String(x.batch_id) === gid)[0];
    if (g) { g.batch_name = body.batch_name || body.name || g.batch_name; saveStore(); }
    log('STUB-GROUP-RENAME', gid, g ? g.batch_name : 'miss');
    return { code: 0, msg: 'success', data: {} };
  }

  // ---- 代理相关写路径：本地不维护代理池，直接成功，避免 3500
  if (/^\/fbcc\/local-api\/(create|update|delete)-proxy-by-api$/.test(p) ||
      p === '/fbcc/local-api/batch-update-fingerprint-by-api') {
    if (p === '/fbcc/local-api/batch-update-fingerprint-by-api') {
      const ids = String(body.ids || params.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
      ids.forEach((id) => {
        const t = st.profiles[id];
        if (!t) return;
        if (body.fingerprint_config) { try { t.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {} }
      });
      saveStore();
    }
    return { code: 0, msg: 'success', data: {} };
  }

  return null;
}

function startCloudStub() {
  if (cloudStubSrv) return cloudStubSrv;
  cloudStubSrv = http.createServer((req, res) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size < 8 * 1024 * 1024) chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const u = String(req.url || '/');
      const qi = u.indexOf('?');
      const pathname = (qi >= 0 ? u.slice(0, qi) : u).replace(/\/+$/, '') || '/';
      const params = parseForm(qi >= 0 ? u.slice(qi + 1) : '');
      let body = {};
      if (raw) {
        try { body = JSON.parse(raw); } catch (e) { body = parseForm(raw); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
      }
      let out = null;
      try {
        out = cloudAnswer(pathname, req.method, params, body);
      } catch (e) {
        log('CLOUD-STUB-ERR', pathname, (e && e.message) || String(e));
        out = { code: -1, msg: 'ads-cloud-stub error: ' + ((e && e.message) || 'unknown') };
      }
      if (!out) {
        log('CLOUD-STUB-MISS', req.method, pathname);
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: -1, msg: 'ads-cloud-stub: no local answer for ' + pathname }));
        return;
      }
      try { log('CLOUD-STUB', req.method, pathname, 'code=' + out.code); } catch (e) {}
      const buf = Buffer.from(JSON.stringify(out), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length });
      res.end(buf);
    });
  });
  cloudStubSrv.on('error', (e) => log('CLOUD-STUB-LISTEN-ERR', (e && e.message) || String(e)));
  cloudStubSrv.listen(CLOUD_PORT, '127.0.0.1', () => log('cloud stub listening', CLOUD_PORT));
  return cloudStubSrv;
}
