# Adding an app

An app is a folder under `src/apps/` that exports an `OdrazApp` (`src/apps/registry.ts`). The shell does the rest:
side-panel entries, routes and Settings cards all come from what apps declare. Contacts and Calendar will be added this way.

```ts
export interface OdrazApp {
  id: string
  name: string
  home: string                    // where the app lands
  routes: RouteRecordRaw[]        // mounted by the router
  nav: NavEntry[]                 // side-panel entries: a plain item, or a group (a drop-down) of items
  settings?: SettingsSection[]    // cards for the Settings page
}
```

## Steps

1. **Create `src/apps/notes/`** with a view and an `index.ts`:

   ```ts
   import type { OdrazApp } from '../registry'

   export const notesApp: OdrazApp = {
     id: 'notes',
     name: 'Notes',
     home: '/notes',
     routes: [{ path: '/notes', name: 'notes', component: () => import('./NotesView.vue') }],
     nav: [{ kind: 'item', id: 'notes', label: 'Notes', icon: 'fileText', to: '/notes', match: (p) => p.startsWith('/notes') }],
     settings: [{ id: 'notes', component: () => import('./NotesSettings.vue') }],
   }
   ```

2. **Register it** in `src/apps/index.ts`: add it to the `apps` array (the order is the side panel's order).
3. **Use the typed client** for data (`import { api, unwrap } from '@/api/client'`), never `fetch` with a hand-written
   URL. New server features start in the gateway's `openapi.yaml`; sync and regenerate ([api-client.md](api-client.md)).
4. **Use the shared pieces:** `stores/dialogs.ts` for questions, `stores/toasts.ts` for messages, `shell/Modal.vue`,
   `design/icons.ts` for icons (add a path there if you need a new one), and the classes from `design/tokens.css`
   (`btn`, `card`, `field`, colours like `text-muted` and `bg-surface`) so the app follows the theme.
5. **Test it:** unit-test the logic in `tests/`, add a flow to `e2e/` (extend `fakeGateway.ts` for new routes), and run
   `pnpm e2e` (it includes the accessibility checks).

## Rules

* An app never imports another app's internals. What two apps share belongs in `shell/`, `lib/`, `stores/` or `design/`.
* Show which server an item lives on (`VendorBadge`) wherever items from several servers are mixed.
* Every control needs an accessible name, every view a heading, and nothing may rely on colour alone. The e2e suite
  fails on axe-core violations.
