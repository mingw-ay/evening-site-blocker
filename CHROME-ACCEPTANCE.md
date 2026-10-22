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

Not exercised here: full browser restart, real sleep/wake or frozen renderer, actual midnight/19:00 wall-clock transition, live embedded media/PiP, every short-link and external-link entry. These remain extended acceptance items. No runtime source changes were needed during this smoke test. Automated suite remains 42 passing tests; Astra final bounded review was already complete.
