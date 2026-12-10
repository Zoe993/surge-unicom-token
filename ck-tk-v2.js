// 统一凭证抓取脚本 (Surge)
// 合并：京东、夸克、网易云、极核、115、WorkBuddy + 联通 token。
// 只读：不改请求、不改账号、不做签到。
// 每个凭证的完整值都单独打印在日志里，方便复制；值变化时才弹通知。

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

function save(key, value, appName, title, subtitle, body) {
  var prev = $persistentStore.read(key) || '';
  $persistentStore.write(value, key);
  console.log('[' + appName + '] 已保存: ' + value);
  if (prev !== value) {
    $notification.post(title, subtitle, body);
  } else {
    console.log('[' + appName + '] 和上次一样，不再弹通知');
  }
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
  var cookie = headers['Cookie'] || headers['cookie'] || '';
  var auth = headers['Authorization'] || headers['authorization'] || '';
  var rt = headers['X-Refresh-Token'] || headers['x-refresh-token'] || '';

  // 联通官方 App：dyeTag 请求头里的完整 Cookie（含 ecs_token，真正的鉴权凭证）
  // 同时写入 BoxJS 组件服务的 #ComponentService.ChinaUnicom.Settings.Cookie
  if (/^https?:\/\/m\.client\.10010\.com(?::443)?\/tag-service\/v1\/tag\/dyeTag/.test(url)) {
    var ck = Object.keys(headers).find(function (k) { return k.toLowerCase() === 'cookie'; });
    var ucCookie = ck ? headers[ck] : '';
    if (/(?:^|;)\s*ecs_token=[^;\s]+/.test(ucCookie)) {
      save('UNICOM_COOKIE', ucCookie, '联通Cookie', '联通 Cookie 已获取', '含 ecs_token', '已保存，去 Surge 日志复制完整值');
      try {
        var root = {};
        var raw = $persistentStore.read('#ComponentService');
        if (raw) { root = JSON.parse(raw); }
        if (!root.ChinaUnicom) { root.ChinaUnicom = {}; }
        if (!root.ChinaUnicom.Settings) { root.ChinaUnicom.Settings = {}; }
        root.ChinaUnicom.Settings.Cookie = ucCookie;
        $persistentStore.write(JSON.stringify(root), '#ComponentService');
        console.log('[联通Cookie] 已同步写入 #ComponentService.ChinaUnicom.Settings.Cookie');
      } catch (e) {
        console.log('[联通Cookie] 写入 ComponentService 失败: ' + e);
      }
    } else {
      console.log('[联通Cookie] 未检测到 ecs_token，跳过');
    }
    $done({});
    return;
  }

  // 联通：URL query 里的 token（如 ?version=1.0&token=xxx）
  if (/^https?:\/\/[^/]*(10010\.com|10010\.cn|chinaunicom\.cn|unicom\.com\.cn)/.test(url)) {
    var t = tokenFromUrl(url);
    if (!t) { console.log('[联通] URL 里没有找到 token，跳过'); $done({}); return; }
    save('unicom_token', t.value, '联通', '联通 Token 已获取', '来源: ' + t.from, '已保存，去 Surge 日志复制完整值');
    $done({}); return;
  }

  // 京东：pt_key + pt_pin（短，直接显示在通知里）
  if (/^https:\/\/api\.m\.jd\.com\/client\.action/.test(url)) {
    var ptKey = (cookie.match(/pt_key=([^;]+)/) || [])[1];
    var ptPin = (cookie.match(/pt_pin=([^;]+)/) || [])[1];
    if (!ptKey || !ptPin) { console.log('[京东] 没有找到 pt_key / pt_pin，跳过'); $done({}); return; }
    var jdCookie = 'pt_key=' + ptKey + ';pt_pin=' + ptPin + ';';
    save('JD_COOKIE', jdCookie, '京东', '京东 Cookie 已获取', '账号: ' + safeDecode(ptPin), jdCookie);
    $done({}); return;
  }

  // 夸克：完整 Cookie（很长，通知里只提示去日志复制）
  if (/^https:\/\/drive-m\.quark\.cn/.test(url)) {
    if (!cookie) { console.log('[夸克] 请求里没有 Cookie，跳过'); $done({}); return; }
    save('QUARK_COOKIE', cookie, '夸克', '夸克 Cookie 已获取', '', '已保存，去 Surge 日志复制完整值');
    $done({}); return;
  }

  // 网易云：同时抓 X-antiCheatToken（tk）和 Cookie（须含 MUSIC_U）
  if (/^https?:\/\/music\.163\.com/.test(url)) {
    var act = headers['X-antiCheatToken'] || headers['x-antiCheatToken'] || headers['x-anticheattoken'] || '';
    if (act) {
      save('NETEASE_ANTICHEATTOKEN', act, '网易云Token', '网易云 Token 已获取', '', '已保存，去 Surge 日志复制完整值');
    }
    var mu = (cookie.match(/MUSIC_U=([^;]+)/) || [])[1];
    if (!mu) { console.log('[网易云] 请求里没有 MUSIC_U，跳过'); $done({}); return; }
    save('NETEASE_COOKIE', cookie, '网易云', '网易云 Cookie 已获取', '', '已保存，去 Surge 日志复制完整值');
    $done({}); return;
  }

  // 极核：Authorization Bearer 后面的值
  if (/^https:\/\/h5\.zeehoev\.com/.test(url)) {
    var zm = auth.match(/^Bearer\s+(.+)$/);
    if (!zm) { console.log('[极核] 请求里没有 Authorization Bearer，跳过'); $done({}); return; }
    save('ZEEHO_TOKEN', zm[1].trim(), '极核', '极核 Token 已获取', '', '已保存，去 Surge 日志复制完整值');
    $done({}); return;
  }

  // 115：完整 Cookie（有证书锁定，MITM 可能抓不到）
  if (/^https:\/\/(proapi\.115\.com|115\.com)/.test(url)) {
    if (!cookie) { console.log('[115] 请求里没有 Cookie，跳过'); $done({}); return; }
    save('CK_115', cookie, '115', '115 Cookie 已获取', '', '已保存，去 Surge 日志复制完整值');
    $done({}); return;
  }

  // WorkBuddy 刷新 Token
  if (/^https:\/\/copilot\.tencent\.com\/v2\/plugin\/auth\/token\/refresh/.test(url)) {
    if (!rt) { console.log('[WorkBuddy] 请求里没有 X-Refresh-Token，跳过'); $done({}); return; }
    save('WORKBUDDY_REFRESH_TOKEN', rt, 'WorkBuddy', 'WorkBuddy 刷新 Token 已获取', '', '已保存，去 Surge 日志复制完整值');
    $done({}); return;
  }

  // WorkBuddy：open.workbuddy.cn 的请求
  if (/^https:\/\/open\.workbuddy\.cn\//.test(url)) {
    if (rt) {
      save('WORKBUDDY_REFRESH_TOKEN', rt, 'WorkBuddy', 'WorkBuddy 刷新 Token 已获取', '', '已保存，去 Surge 日志复制完整值');
      $done({}); return;
    }
    var wm = auth.match(/^Bearer\s+(.+)$/);
    if (!wm) { console.log('[WorkBuddy] 请求里没有 Authorization Bearer，跳过'); $done({}); return; }
    save('WORKBUDDY_AT', wm[1].trim(), 'WorkBuddy', 'WorkBuddy Token 已获取', '访问令牌（短期有效）', '已保存，去 Surge 日志复制完整值');
    $done({}); return;
  }

  console.log('[统一抓取] 未匹配到已知 App: ' + url);
  $done({});
}

main();
