/**
 * 手动读取已抓取的联通 token（本地自用）
 * 在 Surge 脚本面板运行此脚本，结果只显示在你自己的设备上。
 */

const STORE_KEY = 'unicom_token';
const token = $persistentStore.read(STORE_KEY);

if (token) {
  $done({
    title: '联通 Token（本地）',
    content: token,
    'icon-color': '#007AFF'
  });
} else {
  $done({
    title: '联通 Token',
    content: '尚未抓取到，请先用联通 App 完成一次登录/刷新，并确认模块已启用、MITM 已开启。',
    'icon-color': '#8E8E93'
  });
}
