# Chrome acceptance — 2026-10-22

Installed version: 1.1.0, source commit 56b0544. Loaded unpacked into the existing Chrome profile after explicit user confirmation. Extension ID: pbiedljngcjganpobofiejohcohohbkm.

All browser operations used Computer Use. DevTools Console rejected pasting; that protection was not bypassed and no console code was executed. Test fixtures were edited through Application → Extension storage → Local. The initial store was empty.

| Check | Observed result |
|---|---|
| Installation and initial UI | Extension loaded; settings showed 12:00–19:00 and 30 minutes remaining. |
| Outside allowed interval | Temporary schedule 00:00–00:01 redirected navigations to YouTube, X, Xiaohongshu and WeRead to the local rest page. |
| Save and reopen interval | Settings controls saved 12:00–19:00, showed saved/applied and access allowed; WeRead home page loaded. |
| Foreground accounting | Local usage increased to 11,490ms during foreground WeRead use. |
| Inactive target | Switching to the extension settings/DevTools left usage unchanged at 11,490ms on refresh. |
| Exhaustion boundary | Seeded used=1,795,000ms (29m55s), then foregrounded WeRead. Within the subsequent several-second observation it redirected to the rest page saying today's 30 minutes were used. Persisted used reached exactly 1,800,000ms. |
| Shared cap | After WeRead exhausted the quota, navigation to YouTube was also blocked. |
| Unrelated site | Example Domain and this private GitHub repository loaded despite exhausted quota. |
| Persistence | Reloaded the extension; settings still showed zero remaining. This was extension reload, not full browser restart. |
| Date rollover logic | Seeded yesterday's date with exhausted quota; reopening settings showed 30 minutes for today. This was a fixture test, not an actual midnight wait. |
| Scope | Chrome listed only the eight target/short-link patterns. Incognito remained off. File-URL access was turned off; no extra host grants. |
| Cleanup | Restored schedule 12:00–19:00 and usage={day:"2026-10-22",used:0,until:0}; verified the settings page showed 30 minutes remaining. DevTools closed; no target pages left running. |

The exhaustion test accelerated the starting balance; it was not an uninterrupted 30-minute endurance run. It exercised the installed extension's real accounting and enforcement across the final five seconds.

Not exercised here: real sleep/wake or frozen renderer, actual midnight/19:00 wall-clock transition, live embedded media/PiP, every short-link and external-link entry. These remain extended acceptance items. No runtime source changes were needed during this smoke test. Automated suite remains 42 passing tests; Astra final bounded review was already complete.

## Full Chrome restart follow-up — 2026-10-22

Two complete Quit Google Chrome → relaunch cycles were performed through Computer Use. In each cycle the app inventory confirmed Chrome was no longer running before relaunch; the same Luke profile and original tabs were restored.

| Check | Observed result |
|---|---|
| Exhausted quota survives restart | Seeded today's used=1,800,000ms and until=0 with schedule 12:00–19:00. After full restart settings still showed zero remaining and the same schedule. A fresh YouTube navigation redirected to the rest page explicitly saying today's 30 minutes were used. |
| Closed schedule survives restart | Seeded used=0, until=0 and temporary schedule 00:00–00:01. After full restart settings retained that schedule and 30 minutes remaining. A fresh WeRead navigation redirected to the rest page displaying the closed interval, independently of quota exhaustion. |
| Final cleanup | Closed the test target tab. Saved 12:00–19:00 through the settings controls; UI confirmed saved/applied, access allowed and 30 minutes remaining. No target pages remained running; original tabs were preserved. |

Real sleep/wake was explicitly deferred by the user. These checks do not establish sleep/wake behavior, an actual time-boundary crossing during downtime, or full 30-minute endurance. No implementation changes were needed.

## 1.1.1 更新验收 — 2026-10-28

独立安全审查通过后，在原Luke配置重载扩展，管理页确认1.1.1已启用。

- 设置页保存15:30–19:00，刷新后仍为该时段，每日总额度15分钟。
- 时段外分别导航X、小红书、微信读书、m.youtube.com，均落到显示15:30–19:00的本地休息页。
- 通过DevTools Application → Extension storage临时设置00:00–23:59和当日used=890000、until=0；新开微信读书首页正常加载，随后自动跳到“今天的15分钟已用完”。存储最终used恰为900000ms；再访问X仍被共享额度拦截。
- 关闭目标测试页，恢复测试前原始usage记录及正式15:30–19:00；刷新设置确认今日剩余15/15分钟，关闭DevTools。未清除用户原有使用记录。
- 非目标example.com测试未取得明确加载结果，不计作通过；相关域名隔离自动测试通过。

这是加速至最后10秒的真实计时/耗尽验证，并非连续15分钟耐久测试。未重做完整Chrome重启、实际15:30/19:00及午夜跨界、休眠、PiP/iframe延伸验收。测试只操作本地扩展存储和页面，无Console脚本。
