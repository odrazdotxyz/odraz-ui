# Third-party notices

## Shipped in the built app

| Component | Licence |
|---|---|
| Vue, Pinia, Vue Router, openapi-fetch (and their dependencies) | MIT (some BSD-2/3, ISC) |
| Lucide icons (inline in `src/design/icons.ts`) | ISC |
| Tailwind CSS (build time; its generated CSS is ours) | MIT |

List the exact set with `pnpm licenses list --prod`. `pnpm audit --prod` finds no known vulnerabilities (CI runs it).

## Optional brand pack (`packs/odraz`, not in the default build)

| File | Licence |
|---|---|
| `odraz-lockup-*.svg`, `odraz-favicon.svg` | **CC BY-ND 4.0**, © Odraz, unmodified from https://github.com/odrazdotxyz/brand-kit. Use them unmodified and credit "Odraz" |
| `Poppins-*.ttf`, `OFL.txt` | SIL Open Font License 1.1 |
| `theme.css`, `config.json` | this project (AGPL-3.0) |

## Software the UI talks to (not included)

The odraz-gateway (AGPL-3.0) and, through it, OpenCloud (Apache-2.0), Nextcloud (AGPL-3.0) and, optionally, an ONLYOFFICE
Document Server (AGPL-3.0, run separately by you; read its licence terms before offering it to others).
"OpenCloud", "Nextcloud" and "ONLYOFFICE" are trademarks of their owners; this project is not affiliated with them.
The small vendor marks in the UI are simple drawings made for this project, not the vendors' official logos.
