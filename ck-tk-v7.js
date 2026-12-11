// 统一凭证抓取脚本 (Surge) v7
// 每个 App 每次触发都在日志里同时显示 ck 和 tk 两行。
// tk 只显示真正的独立 token；没有独立 token 的 App 显示「未获取」，不再用 Cookie 兜底。
// 通知节流：同一凭证内容没变不通知；内容变了但距上次通知不足 60 秒也不通知。
// 日志格式：[App] ck:值 / [App] tk:值，完整值单独一行，方便复制。
// 只读：不改请求、不改账号、不做签到。不写 BoxJS，只存各自的 key。

var NOTIF_KEY = '__notif_log__';   // 通知节流记录（存各自凭证的上次通知内容与时间）
var THROTTLE_MS = 60 * 1000;       // 1 分钟内不重复通知

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

// 通知节流：内容相同不通知；内容不同但距上次通知 < 60 秒也不通知
function notifyThrottled(key, content, appName, type, subtitle) {
  var log = {};
  var raw = $persistentStore.read(NOTIF_KEY);
  if (raw) { try { log = JSON.parse(raw); } catch (e) { log = {}; } }
  var prev = log[key];
  var now = Date.now();
  if (prev && prev.value === content) return;          // 内容没变，不重复通知
  if (prev && (now - prev.ts) < THROTTLE_MS) return;   // 1 分钟内，不重复通知
  $notification.post(appName + ' ' + type.toUpperCase() + ' 已获取', subtitle || '', '已保存，去 Surge 日志复制完整值');
  log[key] = { value: content, ts: now };
  $persistentStore.write(JSON.stringify(log), NOTIF_KEY);
}

// 存值（变化才写）+ 节流通知
function store(key, value, appName, type, subtitle) {
  if (!value) return;
  var prev = $persistentStore.read(key) || '';
  if (value !== prev) $persistentStore.write(value, key);
  notifyThrottled(key, value, appName, type, subtitle);
}

// 同时显示 ck 和 tk。
// ck: 当前值优先，否则读存储。
// tk: 仅当该 App 有独立 token(tkKey 非空) 才显示真实值/存储值，否则显示「未获取」；绝不写 Cookie 内容。
function savePair(appName, cookie, tokenVal, ckKey, tkKey, tkSubtitle) {
  var ck = cookie || '';
  store(ckKey, ck, appName, 'ck', '');
  if (tkKey && tokenVal) {
    store(tkKey, tokenVal, appName, 'tk', tkSubtitle || '');
  }
  var showCk = ck || $persistentStore.read(ckKey) || '未获取';
  var showTk = '未获取';
  if (tkKey) {
    showTk = tokenVal || $persistentStore.read(tkKey) || '未获取';
  }
  console.log('[' + appName + '] ck: ' + showCk);
  console.log('[' + appName + '] tk: ' + showTk);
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
      console.log('[联通] 未检测到 ecs_token，跳过');
    }
    $done({}); return;
  }

  // 联通：URL query 里的 token（埋点接口，本身无 Cookie，ck 从存储补）
  if (/^https?:\/\/[^/]*(10010\.com|10010\.cn|chinaunicom\.cn|unicom\.com\.cn)/.test(url)) {
    var t = tokenFromUrl(url);
    if (!t) { console.log('[联通] URL 里没有找到 token，跳过'); $done({}); return; }
    savePair('联通', '', t.value, 'UNICOM_COOKIE', 'unicom_token', '来源: ' + t.from);
    $done({}); return;
  }

  // 京东：只从当前请求提取，不混用其他账号或历史 Token。
  if (/^https:\/\/(?:[a-z0-9-]+\.)*jd\.com(?::443)?\//i.test(url)) {
    var ptKey = cookieField(cookie, 'pt_key');
    var ptPin = cookieField(cookie, 'pt_pin');
    var wskey = cookieField(cookie, 'wskey');
    var appPin = cookieField(cookie, 'pin');
    if (ptKey && ptPin) {
      var jdCk = 'pt_key=' + ptKey + ';pt_pin=' + ptPin + ';';
      // 每个账号独立保存；兼容键始终保存同一个当前账号的完整配对。
      var accountKey = 'JD_ACCOUNT_' + encodeURIComponent(ptPin);
      var pair = JSON.stringify({cookie: jdCk, pt_key: ptKey, pt_pin: ptPin});
      $persistentStore.write(pair, accountKey);
      $persistentStore.write(jdCk, 'JD_COOKIE');
      $persistentStore.write(ptKey, 'JD_TOKEN');
      $persistentStore.write(ptPin, 'JD_PIN');
      notifyThrottled(accountKey, jdCk, '京东', 'pt_key', '已捕获 pt_key + pt_pin（未验证有效期）');
      console.log('[京东] ck: ' + jdCk);
      console.log('[京东] tk: ' + ptKey);
    } else if (wskey) {
      if (appPin) {
        $persistentStore.write(JSON.stringify({wskey: wskey, pin: appPin}), 'JD_WSKEY_ACCOUNT_' + encodeURIComponent(appPin));
      }
      console.log('[京东] wskey: ' + wskey);
      console.log('[京东] ck: 未获取完整 pt_key + pt_pin');
      console.log('[京东] tk: 未获取 pt_key（当前只有 App wskey）');
      console.log('[京东] 请在浏览器打开 m.jd.com，登录后访问账户页面；wskey 不等于 pt_key。');
    } else {
      console.log('[京东] ck: 未获取完整 pt_key + pt_pin');
      console.log('[京东] tk: 未获取 pt_key');
      if (ptKey) console.log('[京东] 请求含 pt_key 但缺少 pt_pin，未覆盖已保存账号。');
    }
    $done({}); return;
  }

  // 夸克：只有 Cookie，无独立 token → tk 显示「未获取」
  if (/^https:\/\/drive-m\.quark\.cn/.test(url)) {
    savePair('夸克', cookie, '', 'QUARK_COOKIE', '', '');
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

  // 115：只有 Cookie，无独立 token → tk 显示「未获取」（有证书锁定，MITM 可能抓不到）
  if (/^https:\/\/(proapi\.115\.com|115\.com)/.test(url)) {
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
    savePair('WorkBuddy', cookie, rt || (wm ? wm[1].trim() : ''), 'WORKBUDDY_COOKIE', 'WORKBUDDY_AT', rt ? 'X-Refresh-Token' : 'Bearer');
    $done({}); return;
  }

  console.log('[统一抓取] 未匹配到已知 App: ' + url);
  $done({});
}

main();
