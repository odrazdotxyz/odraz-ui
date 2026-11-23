# The API client

`src/api/schema.d.ts` is **generated** from `api/openapi.yaml`, which is a copy of the gateway's contract
([odraz-gateway/api/openapi.yaml](https://github.com/odrazdotxyz/odraz-gateway/blob/main/api/openapi.yaml)). Do not edit
either by hand here.

```ts
import { api, unwrap } from '@/api/client'

const { drives } = await unwrap(api.GET('/api/v1/drives'))                    // typed result
await unwrap(api.POST('/api/v1/mkdir', { params: { query: { acct, drive, path: '/New' } } }))
```

Paths, parameters and response shapes are checked by the compiler. `unwrap` returns the data or throws an `ApiError`
`{ message, status, code }` (the gateway's error shape; react to `code`, e.g. `exists`, `not_found`, `auth`). The client
adds the CSRF header `X-Requested-With: odraz` to every request that changes something and reports a 401 so the shell
can return to the sign-in.

Bytes are not JSON, so links the browser fetches itself (`<img>`, `<a download>`, `<video>`) are built in
`src/api/urls.ts` (`fileUrl`, `thumbUrl`, `zipUrl`, `avatarUrl`); uploads use `XMLHttpRequest` for progress
(`apps/drive/ops.ts`).

## Updating after a gateway change

```sh
pnpm api:sync          # copies ../odraz-gateway/api/openapi.yaml (or: node scripts/sync-api.mjs <path-or-url>)
pnpm api:generate      # rebuilds src/api/schema.d.ts
pnpm typecheck         # shows what the change breaks
```

Commit `api/openapi.yaml` and `src/api/schema.d.ts` together. CI regenerates the types and fails if they differ from
what is committed, so the contract the UI was built against is always the one in the repository.
