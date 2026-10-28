# Security review and remediation

## Review identity
Independent Codex chat: 晚间留白扩展安全审查 (`01a1626c-ddfb-77b0-8442-0f331dc88a7d`), Astra xhigh. First review of 1.0.0 completed on 2026-10-22. No installation performed.

## Accepted findings and 1.0.1 changes

| Finding | Remedy | Automated regression |
|---|---|---|
| P2 target iframe omitted | sub_frame block rule; all_frames target-only script | rule coverage, existing-frame media cutoff/events |
| P2 recovery coupled to failing operations | watchdog first; isolated stages; bounded timer retry; storage failure closes conservatively | eight injected failure stages, persistent failure budget, worker restart |
| P3 public rest page work amplification | inert embedded page; exact sender identity/origin/frame checks; single flight + short cache | zero calls in iframe, rejected senders, 50-message coalescing, settings race |
| P3 external-source redirect display risk (not browser-confirmed) | only entry HTML publicly navigable from HTTP/S origins, scripts/styles private | manifest boundary assertions; live navigation matrix pending |
| P3 missing X short link | t.co included in recognition, host permissions, content and DNR policy | positive/negative hostname checks and existing-tab enforcement |

Tests: bundled Node `--test test.cjs security.test.cjs`, 26 passed. No actual browser installation tests; mocks do not prove Chrome permission/redirect behavior.

1.0.1 re-review completed: no blocking findings, one P3 for swallowed tabs.update failures. 1.1.0 fixes this by ignoring only confirmed missing tabs and tests both cases. The user-requested daily quota completed Astra xhigh review and remediation on 2026-10-22. Final bounded review accepted the last P2 fix with no direct deadlock or regression found. 42 Node tests pass; no installation performed.

Remaining manual matrix after approval: address bar/bookmark/internal/external links; new and existing embedded YouTube media; PIP; wake/frozen/BFCache; startup; permission prompt and host scope. User explicitly requested no installation during review.

## 1.1.0 quota review remediation
- Continuous reservations remove timer-jitter undercount.
- Content enforces lease expiry and bounds initial storage/message waits; existing frames enforce shared exhaustion.
- Watchdog independently closes foreground target pages with expired grants. Its minute cadence remains an explicit non-realtime limitation.
- Final watchdog enforcement and tick grants share a queue; latest quota and active/focused target are revalidated. Regression pauses an old window query, completes renewal, then verifies no redirect.
- 42 tests pass. Final bounded review of the queue change passed; no installation.

Final review turn: `01a16286-341f-7ee3-b388-8013a626becc`. Reviewer independently checked renewal-first, redirect-first and redirect-failure orderings; all passed. Manual Chrome acceptance remains required.

## Post-review installation
On 2026-10-22 the user explicitly approved installation and testing. Version 1.1.0 is now loaded in Chrome; core schedule/quota smoke tests passed and test data was reset. See CHROME-ACCEPTANCE.md for exact scope and remaining extended tests. Earlier no-installation statements describe the review stage.

## 1.1.1 独立安全审查 — 2026-10-28

独立只读agent检查全部源码及本次差异，独立运行44项测试和diff检查均通过。未发现本次变更引入的P0/P1/P2或安装阻塞问题；域名、权限、消息来源检查不变，无新增上传、远程代码或依赖。新额度保留同日用量，超额旧记录按耗尽处理。安装门槛：手动保存并重开验证15:30–19:00，目标页重新加载新版内容脚本。文档旧状态已在实测后更新。

## 1.2.0 独立安全审查与有界收尾 — 2026-10-28

独立只读agent全范围审查源码和与1.1.1的差异，独立复跑56项测试通过，未发现P0/P1/P2或阻止安装的问题。检查消息来源、前台顶层休息页校验、iframe、并发/重复点击、存储/规则失败、到期/重启/跨午夜与每日额度隔离。

发现P3：成功放行提示在到期后残留。已清空一次性成功提示，由实时状态呈现放行情况，并新增到期按钮重现/无残留提示/再次延长回归；独立有界复查确认修复充分，相关6项测试通过。最终完整套件57项通过。

跨模块不变量：仅可信前台休息页可授予1或15分钟；持久化成功后再更新规则并回复；有效延长不叠加；每日usage不变；content、worker和DNR按同一到期时间执行；到期本日重新提醒，下一自然日恢复正常策略，未到期授权跨午夜保留。权限和数据上传范围均未扩大。

真实Chrome确认原权限下休息页tab.url验证可通过，两个按钮都成功；无新增权限要求。已有目标页均为新版加载。视觉检查沿用原暗色界面，按钮与说明完整可见；机械检测器缺少HTML解析依赖，降级结果未用于宣称完整视觉审查。
