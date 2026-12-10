// 统一凭证抓取脚本 (Surge)
// 合并：联通、京东、夸克、网易云、极核、115、WorkBuddy。
// 每个 App 都同时输出 ck(完整Cookie) 和 tk(token) 两行日志。
// 有独立 token 字段就提取；没有就用完整 Cookie 作为 tk。
// 日志格式：[App] ck:值 / [App] tk:值，完整值单独一行，方便复制；值变化时才弹通知。
// 只读：不改请求、不改账号、不做签到。不写 BoxJS，只存各自的 key。

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

// type: 'ck' 或 'tk'
function save(key, value, appName, type, subtitle) {
  var prev = $persistentStore.read(key) || '';
  $persistentStore.write(value, key);
  console.log('[' + appName + '] ' + type + ': ' + value);
  if (prev !== value) {
    $notification.post(appName + ' ' + type.toUpperCase() + ' 已获取', subtitle || '', '已保存，去 Surge 日志复制完整值');
  } else {
    console.log('[' + appName + '] ' + type + ' 和上次一样，不再弹通知');
  }
}

// 同时输出 ck 和 tk；没有独立 token 时用完整 Cookie 兜底
function savePair(appName, cookie, tokenVal, ckKey, tkKey, tkSubtitle) {
  if (cookie) {
    save(ckKey, cookie, appName, 'ck', '');
  } else {
    console.log('[' + appName + '] ck 没有 Cookie，跳过');
  }
  var tk = tokenVal || cookie;
  if (tk) {
    save(tkKey, tk, appName, 'tk', tkSubtitle || '');
  }
}

// 从请求头里取完整 Cookie（大小写不敏感）
function getCookie(headers) {
  var keys = Object.keys(headers || {});
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === 'cookie') return headers[keys[i]];
  }
  return '';
}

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
  var auth = headers['Authorization'] || headers['authorization'] || '';
  var rt = headers['X-Refresh-Token'] || headers['x-refresh-token'] || '';

  // 联通官方 App：dyeTag 请求头里的完整 Cookie（含 ecs_token）
  if (/^https?:\/\/m\.client\.10010\.com(?::443)?\/tag-service\/v1\/tag\/dyeTag/.test(url)) {
    var ecs = cookieField(cookie, 'ecs_token');
    if (ecs) {
      savePair('联通', cookie, ecs, 'UNICOM_COOKIE', 'UNICOM_TOKEN', 'ecs_token');
    } else {
      console.log('[联通] ck 未检测到 ecs_token，跳过');
    }
    $done({}); return;
  }

  // 联通：URL query 里的 token（埋点接口，无 Cookie）
  if (/^https?:\/\/[^/]*(10010\.com|10010\.cn|chinaunicom\.cn|unicom\.com\.cn)/.test(url)) {
    var t = tokenFromUrl(url);
    if (!t) { console.log('[联通] tk URL 里没有找到 token，跳过'); $done({}); return; }
    save('unicom_token', t.value, '联通', 'tk', '来源: ' + t.from);
    $done({}); return;
  }

  // 京东：完整 Cookie + pt_key（tk）
  if (/^https:\/\/api\.m\.jd\.com\/client\.action/.test(url)) {
    var ptKey = cookieField(cookie, 'pt_key');
    savePair('京东', cookie, ptKey, 'JD_COOKIE', 'JD_TOKEN', 'pt_key');
    $done({}); return;
  }

  // 夸克：完整 Cookie（无独立 token，tk 用 Cookie 兜底）
  if (/^https:\/\/drive-m\.quark\.cn/.test(url)) {
    savePair('夸克', cookie, '', 'QUARK_COOKIE', 'QUARK_TOKEN', '同 ck');
    $done({}); return;
  }

  // 网易云：完整 Cookie + X-antiCheatToken（tk）
  if (/^https?:\/\/music\.163\.com/.test(url)) {
    var act = headers['X-antiCheatToken'] || headers['x-antiCheatToken'] || headers['x-anticheattoken'] || '';
    savePair('网易云', cookie, act, 'NETEASE_COOKIE', 'NETEASE_TOKEN', 'X-antiCheatToken');
    $done({}); return;
  }

  // 极核：完整 Cookie + Authorization Bearer（tk）
  if (/^https:\/\/h5\.zeehoev\.com/.test(url)) {
    var zm = auth.match(/^Bearer\s+(.+)$/);
    savePair('极核', cookie, zm ? zm[1].trim() : '', 'ZEEHO_COOKIE', 'ZEEHO_TOKEN', 'Bearer');
    $done({}); return;
  }

  // 115：完整 Cookie（无独立 token，tk 用 Cookie 兜底；有证书锁定，MITM 可能抓不到）
  if (/^https:\/\/(proapi\.115\.com|115\.com)/.test(url)) {
    savePair('115', cookie, '', 'CK_115', 'TOKEN_115', '同 ck');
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
    savePair('WorkBuddy', cookie, rt || (wm ? wm[1].trim() : ''), 'WORKBUDDY_COOKIE', 'WORKBUDDY_AT', rt ? 'X-Refresh-Token' : 'Bearer');
    $done({}); return;
  }

  console.log('[统一抓取] 未匹配到已知 App: ' + url);
  $done({});
}

main();
