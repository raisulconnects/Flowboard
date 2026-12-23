# Flowboard

A fast, polished Kanban board that opens instantly from your browser and syncs to your own Supabase project. Log in to reach your board from any device, keep working offline, and export it as JSON at any time.

Built with React 19, TypeScript and Vite. Drag-and-drop uses [`@dnd-kit`](https://dndkit.com), animation uses [`motion`](https://motion.dev), icons come from `lucide-react`.

## Quick start

Requires Node.js 20 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
```

| Script              | What it does                                              |
| ------------------- | --------------------------------------------------------- |
| `npm run dev`       | Start the dev server with hot reload                      |
| `npm run build`     | Type-check and create a production build in `dist/`       |
| `npm run preview`   | Serve the production build locally (lighter than dev)     |
| `npm run typecheck` | TypeScript only                                           |
| `npm run lint`      | Lint with oxlint                                          |
| `npm test`          | Run the unit tests (vitest)                               |
| `npm run check`     | Typecheck, lint, tests and build in one go                |

## Features

**Board**
- Drag cards between and within columns; drag columns by their header to reorder.
- Add, rename, recolor and delete columns. Mark one column as "Done" (moving a card there stamps its completion date and fires a small confetti burst).
- Optional work-in-progress limits per column; the counter turns red when exceeded.
- Sort a column by priority from its menu.

**Cards**
- Your own labels: add, rename, recolor and delete them from the account menu, the filter bar or a card.
- Title, description, priority, labels, due date and subtasks with progress.
- Due dates show as overdue, soon or done. Quick-add with `Enter`; detailed editing in the card dialog.

**Finding things**
- Search, plus filters by priority and label. Non-matching cards are dimmed so the layout never jumps; press `Enter` in the search box (or **Next match**) to scroll through the matches.
- Command palette (`Ctrl/⌘ K`) runs actions, applies filters and jumps to any card.

**Assistant**
- Ask about the board or tell it what to change (`C`). It creates, edits, moves and deletes cards and columns through OpenRouter models. Each message is one Undo step, and deletions always ask first.

**Insights**
- Completion ring, overdue and shipped-this-week counters, cards per column and open work by priority.

**Safety net**
- Undo/redo for moves, edits and deletes (with an Undo button on delete toasts).
- A small mark beside the board name shows “Saving” and “Saved”; it reads “Not synced” when something is wrong.
- The account menu (top right) holds all commands, the theme, labels, import/export, a fresh empty board and log out.
- JSON import/export, light and dark themes (follows your system by default), and sync between open tabs.

## Keyboard

Press `?` in the app to see this list.

| Keys                | Action                                                    |
| ------------------- | --------------------------------------------------------- |
| `Ctrl/⌘ K`          | Command palette                                           |
| `N`                 | New card in the first column                              |
| `/`                 | Focus search                                              |
| `C`                 | Ask AI                                                    |
| `I`                 | Toggle insights                                           |
| `?`                 | Keyboard shortcuts                                        |
| `Ctrl/⌘ Z`, `Ctrl/⌘ Shift Z` | Undo, redo                                       |
| `↑` `↓` `←` `→`     | Move focus between cards and columns                      |
| `E`                 | Open the focused card                                     |
| `Delete`            | Delete the focused card (undoable)                        |
| `Alt` + `←` `→`     | Send the focused card to the neighbouring column          |
| `Alt` + `↑` `↓`     | Reorder the focused card within its column                |
| `Space`             | Pick up / drop a card; arrows to move, `Esc` to cancel    |

## Touch and mobile

- Press and hold a card for a moment to pick it up; a normal swipe still scrolls the board. Supported browsers give a short vibration on pick-up and drop.
- On phones the board shows one column at a time and snaps as you swipe. The card editor and insights open as bottom sheets (swipe down to close).
- Buttons grow to 44px on touch devices.

## Desktop app

The Windows app lives in its own project, `Kanban Board PC App`, and shows this same UI. This project only holds the parts both share:

- `src/desktop.ts` describes what the desktop app offers the page. In a browser it is undefined and everything below is off.
- **Reminders** (`src/reminders.ts`): on the due day, the day before, at the due time, and a daily overdue summary. Each can be switched off in **Settings** (account menu), and a card can have its own reminder. Reminders missed while the computer was off appear at the next start.
- **Quick add** from any app with a global shortcut, `Ctrl Alt N` unless you change it in Settings.
- Reminder settings are kept per device (`flowboard.reminders`). Due times and a card's own reminder are part of the board and sync.

## Data and reliability

- The board lives in the Supabase table `boards` (one row per user, protected by row-level security). `localStorage` keeps a copy under `flowboard.v1`, so the app opens at once and works offline; edits upload when the connection returns.
- The first login uploads the board already in this browser. If a device and the cloud both changed, the app asks which version to keep.
- **Log out** (account menu) removes the local copy, and refuses while changes are still waiting to upload.
- The OpenRouter key and chosen model stay on this device: in `localStorage` under `flowboard.ai`, except that the desktop app encrypts the key with your operating system account. They are never uploaded or exported, and logging out removes them. Messages and card text go to the chosen model. The chat itself is kept only until reload.
- To use another Supabase project, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (publishable key only) in `.env.local`.
- Saved data and imported files are validated and repaired on load (`src/storage.ts`). Corrupt data falls back to the demo board instead of crashing; imports over 5 MB are rejected.
- Saves are debounced and flushed when the tab is hidden or closed. A banner appears if the browser refuses to store data.
- A render crash shows a recovery screen with Reload, Download backup and Reload from cloud.
- The card dialog, command palette, insights, shortcut sheet and confetti are code-split and load on demand. A skeleton shows while the app and these panels load.
- Animation respects the system "reduce motion" setting.

## Project structure

```
src/
  App.tsx               Board shell: drag-and-drop, filters, shortcuts, toasts
  store.ts              Reducer, undo/redo history, persistence hook
  storage.ts            Load/save, validation and repair of untrusted data
  sync.ts, useSync.ts   Cloud sync rules (versions, conflicts) and when they run
  remote.ts, supabase.ts  Supabase queries and client
  reminders.ts          Which reminders are due, and when
  desktop.ts, useDesktop.ts  Connection to the desktop app
  desktop.css, shortcut.ts   Its title bar, settings and shortcut recorder
  ai/context.ts         What the model sees: rules, date and board
  ai/tools.ts           Tools the model may call, and the checks on each call
  ai/agent.ts           The loop: ask, run tools, send results back
  ai/openrouter.ts      OpenRouter requests, streaming and errors
  ai/session.ts         Conversation state behind the chat panel
  types.ts, seed.ts     Data model, labels, demo board
  utils.ts, ui.tsx      Helpers (due dates, click-outside), count-up
  components/
    Column.tsx          Column, header menu, quick-add composer
    Card.tsx            Card view and its sortable wrapper
    CardModal.tsx       Card editor (dialog on desktop, sheet on phones)
    Palette.tsx         Command palette
    Insights.tsx        Insights panel
    Shortcuts.tsx       Keyboard cheat sheet
    Chat.tsx            Assistant panel (full screen on phones)
    LabelsDialog.tsx    Label editor
    SettingsDialog.tsx  Reminders, shortcut and startup (desktop app)
    AccountMenu.tsx     Theme, labels, import/export, log out
    AuthGate.tsx        Login screen and first load
    ConflictDialog.tsx  Choose between device and cloud versions
    Skeletons.tsx       Loading placeholders
    ErrorBoundary.tsx   Crash recovery screen
  __tests__/            Reducer and validation tests
```

## Roadmap ideas

Accounts and cross-device sync, real-time collaboration, multiple boards and templates, calendar and timeline views, comments and attachments, an archive with restore, browser (Playwright) tests and CI, and virtualised lists for very large columns.
