# Architecture

```
src/
  main.ts, App.vue, router.ts    start-up; the router is built from the registered apps
  shell/                         the frame: top bar, side panel, sign-in, accounts, theme, dialogs, toasts, settings
  apps/                          one folder per app; index.ts lists them
    registry.ts                  the contract an app implements (OdrazApp)
    drive/                       files: views, file actions, the editor settings card
    photos/                      pictures: views, folder choice, settings card; archive/ (the Archive)
  api/                           client.ts (typed client), urls.ts (links for <img>, <a>), schema.d.ts (GENERATED)
  stores/                        Pinia: session, drives, photos, editor, ui, toasts, dialogs, uploads,
                                 archive (what is archived, the storage connection), archiveQueue (the jobs)
  lib/                           pure helpers (formatting, groups, kinds, config), unit-tested
  design/                        tokens.css (the look), icons.ts (inline line icons)
e2e/                             Playwright tests and the fake gateway they run against
packs/                           optional brand packs
```

## Principles

**The API is the only dependency.** The UI talks to the gateway and to nothing else. Every call goes through
`src/api/client.ts`, a client typed from `api/openapi.yaml`; a gateway change that the UI does not follow fails
`pnpm typecheck`, and CI fails if the generated types are out of date.

**The shell knows nothing about files.** `shell/` renders a top bar and a side panel from what the registered apps
declare, and mounts their routes. Drive and Photos are apps like any other would be ([adding-an-app.md](adding-an-app.md)).

**Logic is pure where it can be.** What to show (grouping drives, merging listings, hiding entries, selection ranges,
move/copy rules, file-type decisions) lives in plain functions with unit tests; components are thin.

**One origin.** The gateway serves this build, so the session cookie and the CSRF header (`X-Requested-With: odraz`,
added to every change by the client) work without CORS. Hash routing (`#/drive/personal`) because the gateway serves
files and does not rewrite unknown paths.

## Data flow

1. `App.vue` loads `/config.json` (name, logo, theme), asks `/api/v1/me`, and if signed in loads drives, Photos
   folders and the editor setting into their stores.
2. A view reads the route, calls the API (`apps/drive/browse.ts`, `ops.ts`), and renders. A view that can be
   reloaded guards against out-of-date answers with a sequence number.
3. A 401 from any call (`onAuthLost`) clears the stores and the shell shows the sign-in.
4. Dialogs are requested with a promise (`askText`, `confirmBox`, `chooseFolder`, `chooseDrive`, `showPreview` in
   `stores/dialogs.ts`) and rendered once by `DialogHost.vue`, so any code can ask a question and `await` the answer.

## Server-specific behaviour the UI keeps

A Nextcloud team folder also appears as a folder inside the user's own files: it is listed once, under Teams.
Dot-folders (`/.odraz` holds the Photos choice and thumbnails) are hidden until "Show". A Photos folder with "hide
from Personal" is hidden in Personal. Vendors without video thumbnails fall back to the video's first frame.

## Testing

* **Vitest** (`tests/`): the pure logic, the operations against a stubbed `fetch` (what is sent, with which header, how
  errors and the gateway's `code` are handled), configuration.
* **Playwright** (`e2e/`): the built app in Chromium against `e2e/fakeGateway.ts`, an in-memory implementation of the
  routes the UI uses. Covers sign-in, browsing, every file action, the editor action, Photos, themes, the narrow
  layout, and axe-core accessibility on the main screens in both themes.
* The **Archive** is walked on real servers by `scripts/walk-archive.mjs` (OpenCloud, Nextcloud and an S3 store);
  video thumbnails can only be checked there.
* Against **real servers** the other flows are verified by scripts in the demo repository (OpenCloud, Nextcloud and
  ONLYOFFICE together); they are not part of CI because they need those servers.
