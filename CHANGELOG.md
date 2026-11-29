# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). Versions: [Semantic Versioning](https://semver.org/).

## [Unreleased]

First version in preparation (0.1.0).

### Added
- The shell: top bar with one round button per server, side panel built from registered apps, sign-in with an app
  token or app password, light and dark themes, a drawer on narrow screens, Settings assembled from each app's cards.
- Drive: Personal, Teams and Shared merged across servers; breadcrumbs, hidden entries, selection with shift ranges;
  new folder, upload with progress, drag and drop and a replace prompt, rename, move and copy (also between servers),
  delete with confirmation, zip download, previews, storage usage.
- Photos: gallery and folders views, thumbnails with a video first-frame fallback, folder choice, hide from Personal.
- Archive: archive pictures, videos and folders from Photos to S3 storage; progress with cancel and per-file errors;
  an Archive view (gallery and folders) with restore, which keeps the stored copy, and delete; a Settings card to
  connect, check and remove the storage and to rebuild the list; optionally remembering the connection in the browser.
- Document editor: Edit and Open in editor, an editor host, per-user or operator-locked settings.
- A typed API client generated from the gateway's OpenAPI contract; CI checks the generated types are current.
- Tests: Vitest for logic, Playwright flows against a fake gateway, axe-core accessibility checks in both themes.
- An optional Odraz brand pack (unmodified CC BY-ND logos, OFL font) and a config file for name, logo, favicon, theme.
