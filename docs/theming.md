# Theming and brand packs

## Tokens

All colours come from CSS variables in `src/design/tokens.css`. Components use only the names Tailwind gets from
them (`bg-surface`, `text-muted`, `border-line`, `bg-accent`...), never raw colours, so changing a few variables
re-themes everything.

| Variable | Used for |
|---|---|
| `--surface-page`, `--surface`, `--surface-hover`, `--surface-selected` | page, cards and bars, hover, selected rows |
| `--ink`, `--ink-muted` | text |
| `--line`, `--line-strong` | borders, inputs |
| `--accent`, `--accent-ink` | the main colour and text on it |
| `--danger`, `--warn` | errors and destructive actions, near-full storage |
| `--scrim`, `--radius` | the dim behind dialogs, corner radius |

**Light and dark.** Light is the default; dark follows the system unless the user chooses (`<html data-theme="light|dark">`,
remembered in `localStorage`). Dark is a plain near-black. Keep both: the CI accessibility check runs in both and a
contrast failure fails the build.

## Making your own look

Create a CSS file that overrides the variables, serve it from the same origin, and point `config.json` at it:

```css
/* /themes/acme.css */
:root { --accent: #d6336c; }
:root[data-theme='dark'] { --accent: #ff8fb1; --accent-ink: #2b0a16; }
@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { --accent: #ff8fb1; --accent-ink: #2b0a16; } }
```

```json
{ "name": "Acme Files", "logo": "/themes/acme-logo.svg", "logoDark": "/themes/acme-logo-dark.svg", "favicon": "/themes/acme.svg", "theme": "/themes/acme.css" }
```

`/config.json` (copied from `public/`) holds `name`, `logo`, `logoDark`, `favicon` and `theme`. Asset URLs must start
with a single `/` (same origin): the gateway's content security policy allows only its own origin, and a config file
cannot point the page at another site. Check contrast: pick colours so text on `--accent` stays readable.

## Brand packs

A pack is a folder under `packs/` with a `config.json`, a `theme.css` and its assets. `pnpm build:odraz` builds with
`packs/odraz`; `node scripts/pack.mjs <name>` applies any pack to an existing `dist/`. The Odraz pack contains the
**unmodified** Odraz logos (CC BY-ND 4.0, from the brand kit: do not alter them), the Poppins font (OFL) and an
original `theme.css`. A fork that rebrands adds its own pack and leaves the Odraz files alone.
