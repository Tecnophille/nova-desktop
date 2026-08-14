# Nova Desktop

Windows **Attention OS** companion for [Nova AI](https://github.com/Tecnophille/nova-ai).

Not a dashboard. One calm surface for focus, coaching, limits, and real desktop attention — Granola-depth with intentional delight.

## Download (Windows)

Get the installer from **[Releases](https://github.com/Tecnophille/nova-desktop/releases)**.

1. Download `Nova Desktop_*_x64-setup.exe`
2. Run the setup (current user, no admin)
3. If SmartScreen appears: **More info** → **Run anyway** (the build is not code-signed yet)
4. Sign in with your Nova account

The app lives in the **system tray**. Closing the window keeps Watch and limits running; **Quit** from the tray icon exits.

macOS / Linux installers are not shipped yet.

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
| Parity extras | Weekly report, buddy, desktop Stripe Pro, moments, export |

**Platform note:** Desktop hard mode is high-friction overlay + unlock — Windows cannot OS-kill other apps like Android Accessibility.

## Run from source

```bash
cp .env.example .env   # VITE_SUPABASE_* from limen / nova-ai
npm install
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
npm run tauri:dev
```

Build a Windows setup `.exe` locally:

```bash
npm run tauri:build
```

Installer output: `src-tauri/target/release/bundle/nsis/`

GitHub Actions can rebuild the NSIS installer via **Actions → Release → Run workflow** (needs repo secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`).

Apply `docs/migrations/011_desktop_companion.sql` for Windows device + day-summary sync.  
For desktop-buyable Pro: `docs/migrations/012_desktop_billing.sql` + [docs/billing.md](docs/billing.md).

## Stack

- Tauri 2 + React 19 + Vite + TypeScript
- Supabase Auth + Edge (`chat`, `day-brief`, `send-email`)
- Local SQLite for sessions; localStorage for tasks / limits / path / streaks
