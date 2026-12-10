/**
 * 联通 Token 抓取脚本（本地自用版）
 * 作用：把自己账号响应里的 token 存到 Surge 持久化存储，供自己后续调用。
 * 安全边界：
 *   - 只写入本机 $persistentStore，不联网、不外发、不上报任何服务器。
 *   - 响应原样透传（$done({})），不修改、不劫持。
 *   - 仅在自己设备、自己账号下使用；不要用于任何他人流量。
 *
 * 配置：找到你抓包里的 token 字段路径，填到 TOKEN_PATHS。
 *       支持通用 JSON 字段自动嗅探作为兜底（AUTO_SNIFF = true）。
 */

const STORE_KEY = 'unicom_token';        // 存储键名
const AUTO_SNIFF = true;                  // 通用字段嗅探兜底
// 明确字段路径优先，按你实际接口填写，例如 'data.accessToken' / 'data.token'
const TOKEN_PATHS = [
  // 'data.token',
  // 'data.accessToken',
  // 'data.access_token',
  // 'token',
];
// 嗅探时匹配的字段名关键字（小写）
const KEY_HINTS = ['token', 'accesstoken', 'access_token', 'jwt', 'ticket'];
// token 最小长度，过滤掉短的无意义值
const MIN_LEN = 16;

function log(msg) {
  console.log('[联通Token] ' + msg);
}

function getByPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

// 从请求 URL 的 query 参数里提取（如 ?version=1.0&token=xxx）
function fromUrl() {
  const url = ($request && $request.url) || '';
  const q = url.indexOf('?');
  if (q === -1) return null;
  const params = url.substring(q + 1).split('&');
  for (let i = 0; i < params.length; i++) {
    const eq = params[i].indexOf('=');
    if (eq === -1) continue;
    const rawKey = params[i].substring(0, eq);
    let rawVal = params[i].substring(eq + 1);
    const key = decodeURIComponent(rawKey).toLowerCase();
    try { rawVal = decodeURIComponent(rawVal); } catch (e) {}
    if (KEY_HINTS.some(h => key.indexOf(h) !== -1) && rawVal.length >= MIN_LEN) {
      return { value: rawVal, from: 'url:' + rawKey };
    }
  }
  return null;
}

// 递归嗅探对象里像 token 的字符串
function sniff(obj, depth) {
  if (depth > 6 || obj == null || typeof obj !== 'object') return null;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const r = sniff(obj[i], depth + 1);
      if (r) return r;
    }
    return null;
  }
  const keys = Object.keys(obj);
  // 先匹配字段名
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i].toLowerCase();
    const v = obj[keys[i]];
    if (typeof v === 'string' && v.length >= MIN_LEN &&
        KEY_HINTS.some(h => k.indexOf(h) !== -1)) {
      return { value: v, from: keys[i] };
    }
  }
  // 再递归子对象
  for (let i = 0; i < keys.length; i++) {
    const r = sniff(obj[keys[i]], depth + 1);
    if (r) return r;
  }
  return null;
}

function extract() {
  // 1) 先看请求 URL 的 query 参数（你的包里 token 就在 URL 上）
  const u = fromUrl();
  if (u) return u;

  // 2) 再看响应头（常见 Authorization / token 头）
  const headers = $response.headers || {};
  const hk = Object.keys(headers);
  for (let i = 0; i < hk.length; i++) {
    const name = hk[i].toLowerCase();
    if ((name === 'authorization' || name.indexOf('token') !== -1) &&
        typeof headers[hk[i]] === 'string' && headers[hk[i]].length >= MIN_LEN) {
      return { value: headers[hk[i]], from: 'header:' + hk[i] };
    }
  }

  // 3) 再看响应体 JSON
  const body = $response.body;
  if (!body || typeof body !== 'string') return null;
  let json;
  try {
    json = JSON.parse(body);
  } catch (e) {
    return null; // 非 JSON 不处理
  }

  // 明确路径优先
  for (let i = 0; i < TOKEN_PATHS.length; i++) {
    const v = getByPath(json, TOKEN_PATHS[i]);
    if (typeof v === 'string' && v.length >= MIN_LEN) {
      return { value: v, from: 'path:' + TOKEN_PATHS[i] };
    }
  }
  // 兜底嗅探
  if (AUTO_SNIFF) {
    return sniff(json, 0);
  }
  return null;
}

try {
  const hit = extract();
  if (hit) {
    const old = $persistentStore.read(STORE_KEY) || '';
    $persistentStore.write(hit.value, STORE_KEY);
    // 和你 Universal-CK-Capture 的风格一致：完整值单独打印在日志，方便复制
    console.log('[联通] 已保存: ' + hit.value);
    if (old !== hit.value) {
      $notification.post('联通 Token 已获取', '来源: ' + hit.from, '已保存，去 Surge 日志复制完整值');
    } else {
      console.log('[联通] 和上次一样，不再弹通知');
    }
  }
} catch (e) {
  log('异常：' + e);
}

// 原样透传，绝不改写响应
$done({});
