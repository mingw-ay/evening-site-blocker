# 晚间留白（Evening Site Blocker）

独立、零构建依赖的 Chrome Manifest V3 专注插件，用于限制高干扰网站的访问时段与每日使用额度。

- **默认开放时段**：每天 `15:30 ≤ 当前时间 < 19:00`（本地时区，可在设置页切换截止至 `20:00`）。
- **每日共享额度**：目标站点每日共用 **15 分钟**前台浏览额度，仅聚焦前台标签页计费，本地零点重置，重启不清零。
- **临时继续使用**：拦截页提供「1 分钟后提醒」与「15 分钟后提醒」，放行期间不消耗每日额度，放行成功后返回原拦截页面，到期重新提醒。
- **覆盖站点**：YouTube（`youtube.com`、`youtu.be`）、小红书（`xiaohongshu.com`、`xhslink.com`）、X / Twitter（`x.com`、`twitter.com`、`t.co`）、微信读书（`weread.qq.com`）与 Instagram（`instagram.com`）及其子域名。

## 安装与使用

1. 打开 Chrome `chrome://extensions`，开启右上角**开发者模式**。
2. 点击**加载已解压的扩展程序**，选择本仓库根目录。
3. 点击工具栏扩展图标设置开放时段（默认 `15:30–19:00`）。
4. 首次安装或重载后，刷新已打开的目标网站标签页以注入内容脚本。

## 运行测试

无需安装第三方依赖，使用 Node.js 内置测试运行器直接执行全部 **61 项**自动化测试（覆盖时间边界、共享额度并发、安全与发送者校验、临时放行与故障恢复）：

```bash
node --test test.cjs security.test.cjs snooze.test.cjs
```

## 权限与隐私边界

- **最小主机权限**：仅声明上述五个目标站点及对应短链域名，**不申请**全局 `tabs`、`history`、`webNavigation`、`cookies`、`nativeMessaging` 或 `<all_urls>` 权限。
- **零遥测与本地存储**：无第三方依赖、远程脚本、网络上传或统计 SDK；不记录浏览历史或具体访问网址，仅在 `chrome.storage.local` 保存时段设置、当日本地日期、共享额度与临时放行到期时间。
- **权限说明**：
  - `storage`：本地保存配置与当日用量，不同步。
  - `alarms`：维护时段边界闹钟、每分钟 watchdog 及重启/唤醒恢复。
  - `declarativeNetRequestWithHostAccess`：在浏览器网络层拦截目标站点的顶层与 `sub_frame` 导航。
  - 指定站点权限：对已打开的目标页执行定时校验、到期暂停媒体并跳转至本地休息页（不读取或提取网页内容）。

## 设计要点与已知边界

- **多路径协同与保守失败**：新导航由 `declarativeNetRequest` 拦截，已打开页面由内容脚本轮询与后台 watchdog 兜底；存储、规则更新、闹钟、标签页处理与徽章更新彼此隔离错误，读取/写入失败时采取保守关闭策略，不发放未持久化的额度。
- **严格消息来源校验**：后台仅接受本扩展顶层受信任页面的状态与临时放行请求，拒绝第三方网页、iframe 或失焦窗口的越权调用；并发状态请求合并处理。
- **自律工具定位**：仅作用于安装该扩展的当前 Chrome Profile（各 Profile 独立计费），不限制原生 App、其他浏览器或设备；卸载、禁用扩展或修改系统时间可绕过，非防篡改家长控制。系统休眠或标签页冻结可能导致执行略有延迟，唤醒后自动校正。

## 设计与审查文档

- 产品需求：[PRODUCT.md](PRODUCT.md)
- 视觉与交互约束：[DESIGN.md](DESIGN.md)
- 安全审查与修复记录：[SECURITY-REVIEW.md](SECURITY-REVIEW.md)
- Chrome 真机验收记录：[CHROME-ACCEPTANCE.md](CHROME-ACCEPTANCE.md)

## 演进记录

- **1.0.0 — 1.0.1（2026-10-22）**：完成基础时段拦截、目标域名 `sub_frame` 拦截、后台分级容错与 `1/5/15s` 有界重试、休息页防嵌入滥用校验及 `t.co` 短链纳入。
- **1.1.0 — 1.1.1（2026-10-22 — 10-28）**：新增多站共享每日额度（连续 1 秒预留、后台串行扣费、watchdog 独立复核）并调整为默认 `15:30–19:00` + 共享 15 分钟。
- **1.2.0（2026-10-28）**：拦截页新增可重复的 1 分钟 / 15 分钟临时放行，独立于每日额度且跨休眠/重启按实际挂钟时间生效。
- **1.2.1（2026-11-05 — 11-16）**：纳入 Instagram 及子域名；支持临时放行成功后自动回到原被拦截页面。

## 参考来源

原创实现，不复制第三方扩展源码。规则概念参考 [LeechBlock](https://www.proginosko.com/leechblock/documentation/)，具体实现依据 Chrome 官方 [declarativeNetRequest](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) 与 [alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms) 文档。
