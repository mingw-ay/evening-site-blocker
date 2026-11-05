# Evening Site Blocker
Personal local Chrome extension. Daily allow window defaults to 15:30–19:00; end time editable to 20:00. Targets WeRead, YouTube, Xiaohongshu, Twitter/X and Instagram.
All targets share a fixed 15-minute daily quota, local to this Chrome profile, reset at local midnight. Count only focused foreground target tabs, using persisted one-second reservations shared across tabs. Background playback and embedded targets do not accrue foreground usage. No Apple Screen Time integration, telemetry, account, server, or cross-device sync. Only target host access. Self-control tool, not tamper-proof parental control. Browser scheduling can delay enforcement. Version 1.2.0 passed independent security review and Chrome smoke tests on 2026-10-28; extended sleep/midnight testing remains deferred.

Version 1.2.0 adds repeatable 1- or 15-minute wall-clock extensions on the reminder page. They override both schedule and daily quota without changing quota usage, and show the reminder again on expiry. One shared extension covers all targets. No new permissions or original-URL retention.

Version 1.2.1 adds instagram.com and its subdomains to the same rules. Quota remains independent per Chrome profile.
