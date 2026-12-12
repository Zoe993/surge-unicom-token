// 统一凭证抓取: wskey/ck/tk 缓存展示；相同内容60秒内静默；京东按账号隔离。
var THROTTLE_MS = 60000;
function safeDecode(s) { try { return decodeURIComponent(s); } catch(e) { return s; } }
function readJSON(key) {
  try {
    var value = JSON.parse($persistentStore.read(key) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch(e) { return {}; }
}
function report(app, scope, values, legacy) {
  var key = '__credentials_v8__' + scope;
  var state = readJSON(key);
  var fields = ['wskey','ck','tk'];
  fields.forEach(function(f) {
    if (values[f]) state[f] = values[f];
    if (!state[f] && legacy && legacy[f]) state[f] = $persistentStore.read(legacy[f]) || '';
  });
  var snapshot = JSON.stringify(fields.map(function(f) { return state[f] || ''; }));
  var now = Date.now();
  var unchanged = snapshot === state.lastOutput;
  if (unchanged && now - (state.lastOutputAt || 0) < THROTTLE_MS) return;
  fields.forEach(function(f) { console.log('[' + app + '] ' + f + ': ' + (state[f] || '未获取')); });
  if (!unchanged && fields.some(function(f) { return !!state[f]; })) {
    $notification.post(app + ' 凭证已更新', '', '已保存，去 Surge 日志复制完整值');
  }
  state.lastOutput = snapshot; state.lastOutputAt = now;
  $persistentStore.write(JSON.stringify(state), key);
  if (legacy) fields.forEach(function(f) { if (legacy[f] && state[f]) $persistentStore.write(state[f], legacy[f]); });
}
function savePair(app, cookie, token, ckKey, tkKey) {
  // 旧 WorkBuddy 综合缓存无法区分 AT/刷新令牌，按类型重建并回读各自旧键。
  var scope = app === 'WorkBuddy' ? app + ':' + tkKey : app;
  report(app, scope, {ck:cookie, tk:token, wskey:cookieField(cookie || '', 'wskey')}, {ck:ckKey, tk:tkKey});
}

// 从请求头里取完整 Cookie（大小写不敏感）
function getHeader(headers, name) {
  var keys = Object.keys(headers || {});
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === name.toLowerCase()) return headers[keys[i]];
  }
  return '';
}
function getCookie(headers) { return getHeader(headers, 'Cookie'); }

// 从 Cookie 里取指定字段的值
function cookieField(cookie, name) {
  var m = cookie.match(new RegExp('(?:^|;)\\s*' + name + '=([^;]+)'));
  return m ? m[1].trim() : '';
}

// 从 URL query 里提取 token 参数（如 ?version=1.0&token=xxx）
function tokenFromUrl(url) {
  var q = url.indexOf('?');
  if (q === -1) return null;
  var params = url.substring(q + 1).split('&');
  for (var i = 0; i < params.length; i++) {
    var eq = params[i].indexOf('=');
    if (eq === -1) continue;
    var rawKey = params[i].substring(0, eq);
    var rawVal = params[i].substring(eq + 1);
    var key = safeDecode(rawKey).toLowerCase();
    if (key.indexOf('token') !== -1 && rawVal.length >= 16) {
      return { value: safeDecode(rawVal), from: 'url:' + rawKey };
    }
  }
  return null;
}

function main() {
  var url = ($request && $request.url) || '';
  var headers = ($request && $request.headers) || {};
  var cookie = getCookie(headers);
  var auth = getHeader(headers, 'Authorization');
  var rt = getHeader(headers, 'X-Refresh-Token');

  // 联通官方 App：dyeTag 请求头里的完整 Cookie（含 ecs_token）
  if (/^https?:\/\/m\.client\.10010\.com(?::443)?\/tag-service\/v1\/tag\/dyeTag/.test(url)) {
    var ecs = cookieField(cookie, 'ecs_token');
    savePair('联通', cookie, ecs, 'UNICOM_COOKIE', 'UNICOM_TOKEN');
    $done({}); return;
  }

  // 联通：URL query 里的 token（埋点接口，本身无 Cookie，ck 从存储补）
  if (/^https?:\/\/(?:[a-z0-9-]+\.)*(?:10010\.com|10010\.cn|chinaunicom\.cn|unicom\.com\.cn)(?::\d+)?(?:[/?#]|$)/.test(url)) {
    var t = tokenFromUrl(url);
    savePair('联通', cookie, t ? t.value : '', 'UNICOM_COOKIE', 'UNICOM_TOKEN');
    $done({}); return;
  }

  // 京东按账号复用缓存；没有账号信息时使用独立的未识别缓存。
  if (/^https:\/\/(?:[a-z0-9-]+\.)*jd\.com(?::443)?\//i.test(url)) {
    var ptKey = cookieField(cookie, 'pt_key');
    var pin = cookieField(cookie, 'pt_pin') || cookieField(cookie, 'pin');
    var wskey = cookieField(cookie, 'wskey');
    var scope = pin ? 'JD:' + encodeURIComponent(safeDecode(pin)) : 'JD:unknown';
    var previous = pin ? readJSON('JD_ACCOUNT_' + encodeURIComponent(pin)) : {};
    var oldWs = pin ? readJSON('JD_WSKEY_ACCOUNT_' + encodeURIComponent(pin)) : {};
    var oldPin = $persistentStore.read('JD_PIN') || '';
    var same = pin && safeDecode(oldPin) === safeDecode(pin);
    var fullCk = ptKey && cookieField(cookie,'pt_pin') ? 'pt_key=' + ptKey + ';pt_pin=' + cookieField(cookie,'pt_pin') + ';' : '';
    report('京东', scope, {
      wskey:wskey || oldWs.wskey || '',
      ck:fullCk || previous.cookie || (same ? $persistentStore.read('JD_COOKIE') : ''),
      tk:ptKey || previous.pt_key || (same ? $persistentStore.read('JD_TOKEN') : '')
    });
    if (fullCk) {
      $persistentStore.write(JSON.stringify({cookie:fullCk,pt_key:ptKey,pt_pin:pin}), 'JD_ACCOUNT_' + encodeURIComponent(pin));
      $persistentStore.write(fullCk,'JD_COOKIE'); $persistentStore.write(ptKey,'JD_TOKEN'); $persistentStore.write(pin,'JD_PIN');
    }
    if (wskey && pin) $persistentStore.write(JSON.stringify({wskey:wskey,pin:pin}), 'JD_WSKEY_ACCOUNT_' + encodeURIComponent(pin));
    $done({}); return;
  }

  // 夸克：只有 Cookie，无独立 token → tk 显示「未获取」
  if (/^https:\/\/drive-m\.quark\.cn(?::\d+)?(?:[/?#]|$)/.test(url)) {
    savePair('夸克', cookie, '', 'QUARK_COOKIE', '', '');
    $done({}); return;
  }

  // 网易云：完整 Cookie + X-antiCheatToken（tk）
  if (/^https?:\/\/music\.163\.com(?::\d+)?(?:[/?#]|$)/.test(url)) {
    var act = getHeader(headers, 'X-antiCheatToken');
    savePair('网易云', cookie, act, 'NETEASE_COOKIE', 'NETEASE_TOKEN', 'X-antiCheatToken');
    $done({}); return;
  }

  // 极核：完整 Cookie + Authorization Bearer（tk）
  if (/^https:\/\/h5\.zeehoev\.com(?::\d+)?(?:[/?#]|$)/.test(url)) {
    var zm = auth.match(/^Bearer\s+(.+)$/);
    savePair('极核', cookie, zm ? zm[1].trim() : '', 'ZEEHO_COOKIE', 'ZEEHO_TOKEN', 'Bearer');
    $done({}); return;
  }

  // 115：只有 Cookie，无独立 token → tk 显示「未获取」（有证书锁定，MITM 可能抓不到）
  if (/^https:\/\/(proapi\.115\.com|115\.com)(?::\d+)?(?:[/?#]|$)/.test(url)) {
    savePair('115', cookie, '', 'CK_115', '', '');
    $done({}); return;
  }

  // WorkBuddy 刷新 Token：完整 Cookie + X-Refresh-Token（tk）
  if (/^https:\/\/copilot\.tencent\.com\/v2\/plugin\/auth\/token\/refresh/.test(url)) {
    savePair('WorkBuddy', cookie, rt, 'WORKBUDDY_COOKIE', 'WORKBUDDY_REFRESH_TOKEN', 'X-Refresh-Token');
    $done({}); return;
  }

  // WorkBuddy：open.workbuddy.cn 的请求
  if (/^https:\/\/open\.workbuddy\.cn\//.test(url)) {
    var wm = auth.match(/^Bearer\s+(.+)$/);
    savePair('WorkBuddy', cookie, rt || (wm ? wm[1].trim() : ''), 'WORKBUDDY_COOKIE', rt ? 'WORKBUDDY_REFRESH_TOKEN' : 'WORKBUDDY_AT', rt ? 'X-Refresh-Token' : 'Bearer');
    $done({}); return;
  }

  console.log('[统一抓取] 未匹配到已知 App: ' + url);
  $done({});
}

main();
