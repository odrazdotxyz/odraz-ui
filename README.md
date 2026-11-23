# Odraz UI

A web UI for the [Odraz gateway](https://github.com/odrazdotxyz/odraz-gateway): your files and photos from every
self-hosted cloud you use (OpenCloud, Nextcloud), in one place. A static single-page app (Vue 3, Vite, TypeScript,
Pinia, Tailwind) built **only** against the gateway's documented API: the typed client is generated from
`api/openapi.yaml`.

Work in progress: browsing, sign-in and the shell work; file operations, Photos, settings and the document editor are
being ported from the gateway's reference UI.

## Try it

```sh
pnpm install
pnpm build                      # -> dist/
odraz-gateway -web-dir ./dist -backend 'vendor=nextcloud,url=https://nc.example.com'
# open http://localhost:8080 and sign in with a user name and an app password
```

Development with hot reload (the gateway on :8080, the UI on :5173, same-origin through a proxy):

```sh
pnpm dev                        # ODRAZ_GATEWAY=http://host:port to point elsewhere
```

## Layout

```
src/shell      top bar, side panel, sign-in, accounts, theme: knows nothing about files or photos
src/apps       one folder per app (drive now; photos, contacts, calendar later), registered in src/apps/index.ts
src/api        the typed client (schema.d.ts is generated from ../api/openapi.yaml: pnpm api:generate)
src/design     tokens and icons (neutral by default)
src/stores     Pinia stores: session, drives, ui
```

`pnpm api:sync` copies the contract from a sibling checkout of the gateway; `pnpm api:generate` rebuilds the types. CI
fails if the generated types are out of date.

## Licence

[GNU AGPL-3.0](LICENSE). The default look is neutral and uses no third-party brand assets.
