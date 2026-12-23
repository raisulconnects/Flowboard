# Flowboard

One personal Kanban board, two apps in one repo:

- **Web app:** this folder, code in `src/`
- **Desktop app (Electron, Windows):** `desktop/`, which builds its board from the same `src/`

See `README.md` for the structure and `desktop/README.md` for the desktop app.

## Goal: the same Flowboard on every platform

The apps should look and work the same, so the user never has to remember which one can do what. **Every change goes to all apps unless there is a good reason against it.** A difference is an exception the user chooses, never something that just happens.

## STRICT RULE: always ask which apps a change is for

Before the first edit of **every** request that changes how either app looks or works, stop and ask the user with the AskUserQuestion tool:

> Which apps should get this change?
> - Both web and desktop (Recommended)
> - Web only
> - Desktop only

- Use exactly that question text. A hook (`.claude/hooks/which-apps.mjs`) blocks edits to app files until it has been answered, and resets with every new message from the user. If it blocks you, ask; never work around it.
- Ask in both directions: for a web change, ask about desktop; for a desktop change, ask about web.
- Ask every time, even if the change is small, the answer seems obvious, the request names one app, or the user answered this for an earlier request. Never assume, and never reuse an old answer.
- Do not edit until the user has answered. Reading code and planning first is fine.
- **Encourage all apps.** Put that option first, mark it as recommended, and say in one sentence what the user gains by having the change in the other app too.
- If it cannot work the same way there (a tray icon in a browser, for example), say so and recommend the closest equivalent as part of the "both" option. Recommend a single app only when the other one would gain nothing or get worse, and say why.
- If the user picks one app, respect it: mention once what will differ, then do it without arguing.
- If the work grows into something the answer did not cover, ask again.
- If an `android/` or other app folder exists, add it to the options, and the recommended one becomes "All apps".
- No need to ask when no app changes: questions, reviews, running tests, commits, or edits to documentation only.

## Carrying out the answer

`src/` is shared, so an edit there reaches **both** apps unless you prevent it.

| Answer | How |
| --- | --- |
| Both | Put it in `src/`. Anything that needs Electron goes in `desktop/`, connected through `src/desktop.ts`. |
| Web only | In `src/`, switch it off when `desktop` (from `src/desktop.ts`) is defined. For CSS, use `html:not([data-desktop])`. |
| Desktop only | In `desktop/`; or in `src/`, only when `desktop` is defined. For CSS, use `html[data-desktop]`, in `src/desktop.css`. |

Check the result in each app, including that an app left out has not changed.

## Before saying it is done

1. Run `npm run check` here. If the desktop app is affected, also run `npm run typecheck`, `npm test` and `npm run test:e2e` in `desktop/`. Do not run the end-to-end tests and a web build at the same time: Vite allows one build per project.
2. Say which apps have the change and which do not. If one was left out, say what now differs and offer to bring it over.
3. The installed desktop app does **not** update by itself. If the change is for desktop, say so and ask whether to build the installer (`npm run dist` in `desktop/`) and install it.

## Easy to get wrong

- **New card fields** must be added to `sanitizeBoard` in `src/storage.ts`, or they are dropped. An older installed app erases fields it does not know, so update every app before the field is used.
- **New online services** must be added to `connect` in `desktop/scripts/build.mjs`, or the desktop app blocks them.
- **Tests never use the real Supabase project** or the user's own app data. Use the fake server in `desktop/e2e/` with `FLOWBOARD_USER_DATA` and `FLOWBOARD_TEST=1`.
- **The repo is public.** Never commit secrets or personal data.
- Commit and push only when the user asks.
