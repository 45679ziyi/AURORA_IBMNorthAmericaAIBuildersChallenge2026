# Recording notes — AURORA showpiece

## Resolution and setup

- Capture at **1440 × 900** (or 1920 × 1080 with the browser at 100% zoom). The app is responsive down to 390 px.
- Dark theme is the intended look for the signature visuals (theme control is in the global header). Light theme also passes contrast checks.
- Record the browser, not the terminal. Use presenter `H` to hide the control chrome for a clean frame; press `H` again to bring it back.

## Presenter shortcuts (desktop)

| Key | Action |
|---|---|
| `Space` | Play / pause the virtual clock |
| `→` | Jump to the next signal |
| `1` | Jump to 10:05 — the cooling fault |
| `2` | Jump to 10:35 — the approval |
| `3` | Jump to 11:40 — Wi-Fi degraded |
| `4` | Jump to 12:15 — the Career Fair conflict |
| `P` | Cycle persona |
| `T` | Cycle tenant |
| `H` | Hide / show the control chrome |
| `C` | Caption strip (off by default) |
| `?` | Key legend |
| `Esc` | Close the legend / opening / panel |

Shortcuts are ignored while focus is in an input, textarea, select or
contenteditable element. Click the page background once if a key does nothing.

## Deterministic reset and replay

1. Click **Reset** in the Demo bar (rewinds to 07:00 and rebuilds the day's engine records).
2. Or restart: click **Start the day** in the global header; it calls
   `POST /sim/start {"scenario_id":"connected_campus_day"}` and reloads.
3. Or from the API:
   ```bash
   curl -X POST -H "X-Demo-Tenant: sbu_demo" -H "X-Demo-Actor: student_alex" \
     -H "Content-Type: application/json" \
     -d '{"scenario_id":"connected_campus_day"}' \
     http://127.0.0.1:8000/api/v1/sim/start
   ```
4. The day is deterministic: same tenant + same anchor date → same events,
   same work items, same notifications, same projections.

## Pre-flight checklist

- [ ] `cd backend && source .venv/bin/activate && pytest -q` → 503 passed, 3 skipped.
- [ ] `cd frontend && npm run type-check` → 0 errors; `npm run build` → success.
- [ ] Backend and Vite are running; `http://localhost:5173` loads.
- [ ] Tenant **SBU Demo**, persona **Alex (Student)**, click **Start the day**.
- [ ] At 12:20 the signal flow reads 11 / 2 / 8 / 1 and the Event Spine is **resolved**.
- [ ] Facilities as **Morgan** shows the map and two work items; no duplicate map.
- [ ] A full dry run of the 3-minute script (`DEMO_SCRIPT_3MIN.md`) with a timer.
- [ ] A recorded backup of the dry run exists, in case the live demo fails.

## Clean frames vs. the live demo

The header's **Demo elements / Clean view** button toggles every demo-only
element: the simulation bar, `SIMULATION` badges, the demo persona switcher and
chip, the presenter hint, the opening overlay and "Demo data" chips. It is for
still screenshots and clean B-roll only.

- For a customer/clean still: switch it to **Clean view**. Navigation, inbox,
  theme and the tenant switcher keep working.
- For the live demo: switch it back to **Demo elements**. The audience should
  see the SIMULATION bar and the `DEMO PERSONA, NOT AUTHENTICATION` chip.
- The explanatory notes ("acknowledgments are simulated", "synthetic
  deterministic series", "AI provider is mock") stay visible either way.

## What to say — and not to say

Say:
- "simulated", "synthetic", "computed from the simulated day".
- "the server enforces the denial" / "the policy is real".
- "one canonical event, role-appropriate projections".

Do **not** say:
- "live integration", "connected to SOLAR/Brightspace" (all feeds are synthetic).
- "FERPA compliant", "GDPR compliant", "end-to-end encrypted".
- "measured time saved", "production ready".
- "authenticated" — the persona switcher is explicitly labelled
  `DEMO PERSONA, NOT AUTHENTICATION`.

## Known recording risks

- The virtual clock is process-global, not per tenant. When you switch tenants
  mid-recording, click **Start the day** for the new tenant before showing the
  bar, otherwise the header may show real mode.
- The opening overlay plays once per browser session. If you are re-recording,
  it will not play again unless you open a new tab/session (or clear
  `sessionStorage['aurora-opening-seen']`).
- The Demo bar is horizontally scrollable below 640 px; on a phone the persona
  and tenant controls are behind **Demo controls**.

## Exact 12:20 reset (recommended before a take)

The Reset button rewinds to 07:00 and asks for confirmation. To land exactly on
the golden frame without touching the UI state:

```bash
curl -s -X POST http://127.0.0.1:8000/api/v1/sim/start \
  -H 'Content-Type: application/json' -H 'X-Demo-Tenant: sbu_demo' \
  -H 'X-Demo-Actor: student_alex' \
  -d '{"scenario_id":"connected_campus_day"}' >/dev/null

curl -s -X POST http://127.0.0.1:8000/api/v1/sim/advance \
  -H 'Content-Type: application/json' -H 'X-Demo-Tenant: sbu_demo' \
  -H 'X-Demo-Actor: student_alex' \
  -d '{"to":"12:20"}' >/dev/null
```

Then confirm the frame in the browser: clock **12:20 PM**, Signal flow
**11 / 2 / 8 / 1**, Event Spine **RESOLVED**, Facilities has **2** work items.

## Three-minute take sheet

| Time | Screen | Action | Beat |
|---|---|---|---|
| 0:00 | Today | Opening overlay or 12:20 frame | “Five systems, one student.” |
| 0:15 | Today | `Space` play → pause | Nine feeds, 11 processed, 2 decisions |
| 0:50 | Facilities | Persona → Morgan | Map: fault, Wi-Fi, route, move arrow |
| 1:10 | Event Spine | Click the incident event | Five lanes, **DENIED** node |
| 1:25 | Event Spine | Persona → Taylor | Approval + green room moved |
| 1:35 | Today | Persona → Alex | Career Fair window |
| 2:05 | Today | Tenant → Rhine | 24-hour clock, replay at same story time |
| 2:35 | Trust & Quality | Click Quality | Eval bars, verification diff, wall |
| 2:55 | — | Stop recording | Close line |

If you want the reference “Rhine 13:35” frame, advance the tenant to 13:35
after the switch with the same `advance` call.

## One-take safety

- Do a 20-second test recording first: check the clock is moving, the mic is
  not clipping, and the browser is at 100% zoom.
- Keep a second tab already on 12:20 as a backup.
- If the clock drifts: `advance {"to":"12:20"}` again; no reset needed.
- If a persona has no data: switch back to Alex, then Start the day.
- If you hide demo elements for B-roll, switch back to **Demo elements** for
  the take so the audience sees the SIMULATION bar and persona disclaimer.

## “Play 没反应” 排查

Demo bar 的 Play 只负责启动客户端定时器；每一拍都会调用
`POST /api/v1/sim/advance`。如果后端在录制过程中停了，旧版本会安静地
失败，按钮看着像被按下但时钟不动。现在会：

- 自动把 Play 切回暂停；
- 在 bar 右侧显示 `Simulation server unreachable — Play paused.`
  （或 `Could not advance the simulation: …`）。

处理：确认后端终端还在跑，`curl :8000/api/v1/health` 返回 200，再点一次
Play 即可继续；不需要刷新页面。若 12:20 已经偏了，用前面的
`advance {"to":"12:20"}` 重新落位。


## 为什么点了 Play 好像没动

这是正常的“等待下一条信号”窗口，不代表按钮失效：

- 速度选项：**15× / 30× / 60× / 120× / 300× / 600× / 1200×**；默认 **300×**（每秒 +5 模拟分钟）。
- 大块内容（Signal flow、卡片、计数）只在**下一条时间线步骤**到达时变化。
  从 **12:20** 开始下一条是 **12:35**，300× 下约 **3 秒**，60× 下约 15 秒。
- 播放时时钟旁有一个绿色脉冲点；按钮会从 **Play** 变成 **Pause**。
- 想立刻看到变化，点 **Next signal**：现在会直接跳到下一条时间线事件（12:20 → 12:35），数据同步更新。

如果 3–5 秒后时钟完全不动，且按钮没有变成 Pause，才是不正常：看 bar 右侧
是否有红色错误提示。
