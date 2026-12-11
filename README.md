# CK / TK 凭证抓取合集

Surge 自用模块，支持联通、京东、夸克、网易云、极核、115、WorkBuddy。

## 固定订阅

以后在原文件上增减功能，订阅和脚本地址保持不变，不使用带版本号的文件。

```text
https://raw.githubusercontent.com/Zoe993/surge-unicom-token/main/ck-tk.sgmodule
```

脚本地址：

```text
https://raw.githubusercontent.com/Zoe993/surge-unicom-token/main/ck-tk.js
```

更新后在 Surge 更新模块或刷新脚本缓存。旧版模块请删除，只保留一个合集。

## 行为

- 统一显示 wskey、ck、tk；缺失字段沿用本机缓存，从未获取则显示未获取。
- 同一 App 内容不变时，60 秒内不重复输出凭证日志或通知；发生变化立即输出并通知。
- 京东按账号隔离，不混用不同账号凭证；抓到凭证不代表验证有效期。
- 不修改请求、不签到、不外发凭证；凭证保存于 Surge 本机并以完整值写入脚本日志，不写 BoxJS。
- Surge 自身的执行记录不受脚本日志节流控制。请勿公开分享含凭证的日志。
