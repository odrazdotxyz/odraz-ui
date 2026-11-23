# Contributing

Small, focused changes with tests are easiest to review.

```sh
pnpm install
pnpm exec playwright install chromium     # once, for the end-to-end tests
pnpm typecheck && pnpm test && pnpm e2e && pnpm build
```

## Before you open a pull request

* `pnpm typecheck`, `pnpm test`, `pnpm e2e` and `pnpm build` pass (CI runs them, and `pnpm audit --prod`).
* **Behaviour comes with tests:** logic in `tests/` (Vitest), user flows in `e2e/` (Playwright; extend
  `e2e/fakeGateway.ts` for routes it does not know). The e2e suite includes axe-core accessibility checks in light and dark.
* **The API is the gateway's contract.** Never hand-write a call: change the gateway's `openapi.yaml` first, then
  `pnpm api:sync && pnpm api:generate` ([docs/api-client.md](docs/api-client.md)).
* **Docs in the same commit** as the behaviour.
* One topic per commit, with a message that says *why*.

## Rules this project holds to

* The UI talks only to the gateway, only through the typed client.
* No vendor administration in the UI (users, groups, quotas).
* The browser never sees a storage credential or the editor secret.
* Everything works with the keyboard and a screen reader; nothing relies on colour alone; contrast holds in both themes.
* Default look: neutral, no third-party brand assets. Brand material lives in `packs/`, unmodified.
* Keep the bundle small: no large dependency for a small job.
* No secrets, tokens, personal data or private URLs in code, tests, docs or history.

## Licence

By contributing you agree that your work is licensed under the [GNU AGPL-3.0](LICENSE) like the rest of the project.
