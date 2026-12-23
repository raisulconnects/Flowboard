# Flowboard for the desktop

The Windows app around the [Flowboard web app](../README.md). This folder holds only the desktop part: window, tray icon, notifications, quick-add box and installer. The board comes from `../src`.

<img src="../docs/quick-add.png" alt="The quick-add box with a title, date, time and reminder" width="480">

## What it adds

- **Tray:** closing the window keeps Flowboard running, so reminders and the shortcut go on working. **Quit** in the tray menu uploads what is left (8 seconds at most) and exits.
- **Start with Windows:** hidden in the tray. Switch it off in the tray menu or in Settings.
- **Quick add:** `Ctrl+Alt+N` from any app. Change the shortcut in Settings.
- **Reminders:** on the due day, the day before, at the due time, and one overdue summary a day. Each can be switched off in Settings, and a card can have its own. Reminders missed while the PC was off appear at the next start.
- **Notification buttons:** Open card, Snooze 1 hour, Mark done.

Settings are in the account menu, top right. They stay on this PC; due times and a card's own reminder are part of the board and sync.

## Build and install

Needs Node.js 22 or newer.

```bash
npm install                 # in the folder above, once
cd desktop
npm install                 # once
npm run dist                # writes dist/Flowboard-Setup-<version>.exe
```

Open the installer to install or update; the login, board and settings stay. It is not signed, so another PC may show an "unknown publisher" warning.

**After changing the board or this app,** run `npm run dist` and open the installer again. It packs whatever is in the working folder, so check the branch first. For a release, raise `version` in `package.json`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the web app, main process and quick-add box into `build/` |
| `npm start` | Runs the last build, with its own data in `%APPDATA%\Flowboard Dev` |
| `npm run dist` | Builds and writes the installer to `dist/` |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit tests |
| `npm run test:e2e` | Drives the real app against a fake server; screenshots go to `e2e/shots/` |
| `npm run icons` | Redraws `assets/icon.*` from the web app's `public/favicon.svg` |

## Where your data is

`%APPDATA%\Flowboard` holds the local copy of the board, the login, `settings.json`, and `secrets.json` with the OpenRouter key, encrypted for your Windows account. Uninstalling leaves this folder in place.

## Code

```
src/
  main.ts              Windows, tray, shortcut, notifications, quitting
  preload.ts           window.flowboardDesktop, typed in ../src/desktop.ts
  quickadd-preload.ts  window.quickAdd, typed in quickadd-api.ts
  channels.ts          Names of the messages between pages and main process
  validate.ts          Checks every message from a page
  toast.ts             Windows notification markup and what its buttons send back
  assets.ts            Serves the app:// pages and their security policy
  settings.ts, bounds.ts  Saved settings; where the window opens
quickadd/              The quick-add page
e2e/                   End-to-end tests and the fake server
scripts/               Build and icon scripts
assets/                Icons and installer additions
```

- Pages run sandboxed without Node access, cannot navigate away, and open https links in your browser.
- The board may contact only its Supabase project and OpenRouter. **A new online service has to be added** to `connect` in `scripts/build.mjs`, or it works in the browser but not here.

### Test switches

They work only when run from source, never in the installed app:

- `FLOWBOARD_USER_DATA=<folder>` keeps all data in that folder.
- `FLOWBOARD_TEST=1` records notifications instead of showing them, and skips the global shortcut, start at login and opening links.
- `globalThis.__flowboard` in the main process has the hooks for the tests (`TestHooks` in `src/main.ts`).

## Mac

Not tried yet. A `dmg` target is configured: on a Mac, run `npm run build` and then `npx electron-builder --mac`. Expect work on the window buttons and tray icon; macOS shows notifications only from a signed app.
