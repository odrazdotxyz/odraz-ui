# Security policy

Please **do not open a public issue** for a security problem. Use GitHub's private reporting (*Security → Report a
vulnerability*) with what you found, how to reproduce it and the impact. You will get an answer within a few days.

Only the latest release receives fixes while the project is 0.x.

**In scope:** this UI. Of particular interest: a way to run script in the page (the gateway serves a strict content
security policy; this app uses no inline script and builds no HTML from server data), to make the page send a
credential or secret somewhere it should not, or to read or change another origin's data through it.

**Out of scope:** the gateway (report to [odraz-gateway](https://github.com/odrazdotxyz/odraz-gateway)), the storage
servers and the document editor, and issues that need an operator to have switched off a documented protection.

How the UI stays safe: it never holds a credential (the gateway keeps them server-side behind an HttpOnly cookie); every
request that changes something carries the CSRF header; text from servers (file names, messages) is rendered as text,
never as HTML; `config.json` may only name same-origin assets.
