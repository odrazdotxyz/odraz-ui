# Odraz UI

A web UI for the [Odraz gateway](https://github.com/odrazdotxyz/odraz-gateway): the files and photos from every
self-hosted cloud you use (OpenCloud, Nextcloud), in one place, with a document editor. A static single-page app
(Vue 3, Vite, TypeScript, Pinia, Tailwind) built **only** against the gateway's documented API: the typed client is
generated from the gateway's `openapi.yaml`, never written by hand.

* **Drive:** Personal, Teams and Shared merged across servers, with the server shown on every item; new folder, upload
  (progress, drag and drop, replace prompt), rename, move and copy (between servers too), delete, zip download,
  previews, storage usage.
* **Photos:** a gallery and a folders view over the folders you choose, with server-rendered thumbnails.
* **Archive:** move pictures and videos from Photos to your own S3 storage, browse them there, and restore or delete
  them. Restoring brings a picture back and **keeps the stored copy** as a backup; only deleting from the archive
  removes it, and the page says when it is the only copy. Space on the server is freed once its trash is emptied. Your
  storage keys last as long as you stay signed in; ticking **Remember on this browser** keeps them in browser storage
  (readable by anyone who can use that browser profile), saved for your user on that server, so that you are
  reconnected after signing in. Use a key limited
  to the one bucket.
* **Documents:** open and edit Word, Excel, PowerPoint and text files from any server in one editor, saved back to the
  server they came from.
* **Settings, light and dark themes, a narrow-screen layout, and keyboard and screen-reader support** (checked with
  axe-core: no violations on any screen).
* **Neutral by default.** The Odraz look is an optional pack ([packs/odraz](packs/odraz)).

## Quick start

You need Node 22+, pnpm, and a running [gateway](https://github.com/odrazdotxyz/odraz-gateway) with at least one server.

```sh
pnpm install
pnpm build                                            # -> dist/
odraz-gateway -web-dir ./dist -backend 'vendor=nextcloud,url=https://nc.example.com'
# open http://localhost:8080, sign in with a user name and an app password
```

The UI is **static files**: the gateway serves them (`-web-dir`) so the app and the API share one origin, which is how
sessions and CSRF protection work. Any static host in front of the same domain works too.

Develop with hot reload (UI on :5173, the gateway on :8080, proxied so it is one origin):

```sh
pnpm dev                       # ODRAZ_GATEWAY=http://host:port to point elsewhere
```

## Scripts

| | |
|---|---|
| `pnpm dev` / `build` / `preview` | develop, build `dist/`, preview it |
| `pnpm typecheck` / `test` | `vue-tsc`; Vitest (logic, stores, config) |
| `pnpm e2e` | Playwright flows in a real browser against a **fake gateway** (no server needed), including axe-core accessibility checks. First time: `pnpm exec playwright install chromium` |
| `node scripts/walk-archive.mjs` | the Archive in a real browser against throwaway real servers (see the top of the script) |
| `pnpm api:sync` / `api:generate` | copy the gateway's contract in, rebuild the types ([docs/api-client.md](docs/api-client.md)) |
| `pnpm build:odraz` | build with the Odraz brand pack |

## Documentation

* [docs/architecture.md](docs/architecture.md): how it is organised
* [docs/adding-an-app.md](docs/adding-an-app.md): add Contacts, Calendar, or your own app
* [docs/theming.md](docs/theming.md): tokens, themes, brand packs
* [docs/api-client.md](docs/api-client.md): the generated client and keeping it in step
* [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CHANGELOG.md](CHANGELOG.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## Licence

[GNU AGPL-3.0](LICENSE). The default build uses no third-party brand assets. The optional Odraz pack contains Odraz
logos under CC BY-ND 4.0 (unmodified) and the Poppins font (OFL): see [packs/odraz/README.md](packs/odraz/README.md).
