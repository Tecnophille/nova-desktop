# Nova Desktop

Windows **Attention OS** companion for [Nova AI](https://github.com/Tecnophille/nova-ai).

Not a dashboard. One calm surface for focus, coaching, limits, and real desktop attention — Granola-depth with intentional delight.

## Product loop

1. **Sign in / create account** (same Supabase as mobile)
2. **Onboarding** — name, work hours, sleep
3. **Now** — live Win32 capture, day arc / path, insights, energy, streaks
4. **Focus** — timer with progress ring, pause / +5m / presets
5. **Limits** — soft nudges + hard boundaries (Pro), schedules, session stretch
6. **Desk** — tasks, intentions, moments journal
7. **Coach** — streaming chat grounded in live desk context
8. **You** — privacy, weekly report, buddy, Pro, personalize

## Features

| Area | What ships |
| --- | --- |
| Capture | Foreground sampler → local SQLite; category sync optional |
| Soft / hard | Escalation ladder, caps, sleep silence, focus gates |
| System toasts | Windows notifications for focus, nudges, tips, path wins |
| Tray | Open · Start 25m focus · Go to Now · Quit |
| Delight | Celebrations, streaks, soft chime (toggleable) |
| Parity extras | Weekly report, buddy, paywall link, moments, export |

**Platform note:** Desktop hard mode is high-friction overlay + unlock — Windows cannot OS-kill other apps like Android Accessibility.

## Run

```bash
cp .env.example .env   # VITE_SUPABASE_* from limen / nova-ai
npm install
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
npm run tauri:dev
```

Apply `docs/migrations/011_desktop_companion.sql` for Windows device + day-summary sync.

## Payout detail change protection (PD-14376)

When payout bank or account details change, extra confirmation is required and the account owner is notified so unexpected changes are visible quickly.

## Stack

- Tauri 2 + React 19 + Vite + TypeScript
- Supabase Auth + Edge (`chat`, `day-brief`, `send-email`)
- Local SQLite for sessions; localStorage for tasks / limits / path / streaks
