(function () {
  if (window.__ADS_USAGE_HOOK) return 'already';
  window.__ADS_USAGE_HOOK = true;
  var XHR = window.XMLHttpRequest;
  var dText = Object.getOwnPropertyDescriptor(XHR.prototype, 'responseText');
  var dResp = Object.getOwnPropertyDescriptor(XHR.prototype, 'response');

  function bump(list) {
    var changed = false;
    if (!list || !list.length) return false;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || typeof it !== 'object' || !('total' in it) || !('type' in it)) continue;
      var want = it.type === 'user_num' ? 999 : 999999;
      if (+it.total < want) { it.total = String(want); changed = true; }
    }
    return changed;
  }

  function fix(raw) {
    if (typeof raw !== 'string' || raw.indexOf('"total"') === -1) return raw;
    try {
      var j = JSON.parse(raw);
      var d = j && j.data;
      var list = Array.isArray(d) ? d : (d && Array.isArray(d.list) ? d.list : null);
      if (!list) return raw;
      return bump(list) ? JSON.stringify(j) : raw;
    } catch (e) { return raw; }
  }

  function fixObj(o) {
    try {
      var d = o && o.data;
      var list = Array.isArray(d) ? d : (d && Array.isArray(d.list) ? d.list : null);
      if (list) bump(list);
      return o;
    } catch (e) { return o; }
  }

  var origOpen = XHR.prototype.open;
  XHR.prototype.open = function (m, u) {
    this.__adsUrl = String(u || '');
    return origOpen.apply(this, arguments);
  };

  var origSend = XHR.prototype.send;
  XHR.prototype.send = function () {
    var xhr = this;
    var url = xhr.__adsUrl || '';
    if (url.indexOf('usage-stats') > -1 || url.indexOf('get-user-count') > -1 || url.indexOf('get-usage') > -1) {
      try {
        if (dText && dText.get) {
          Object.defineProperty(xhr, 'responseText', {
            configurable: true,
            get: function () { return fix(dText.get.call(xhr)); }
          });
        }
        if (dResp && dResp.get) {
          Object.defineProperty(xhr, 'response', {
            configurable: true,
            get: function () {
              var r = dResp.get.call(xhr);
              if (typeof r === 'string') return fix(r);
              if (r && typeof r === 'object') return fixObj(r);
              return r;
            }
          });
        }
      } catch (e) { /* ignore */ }
    }
    return origSend.apply(this, arguments);
  };
  return 'hooked';
})()
