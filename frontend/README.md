# Local Jobs – Frontend

Responsive, accessible, zero-build frontend in HTML, CSS, and vanilla JavaScript supporting 5 languages (`en`, `hi`, `kn`, `ta`, `te`).

## Structure

- `index.html` — Semantic page structure, desktop top nav, mobile bottom tab bar, and panels (`#home`, `#find`, `#worker`, `#hire`, `#auth`).
- `manifest.webmanifest` — Web app manifest for installability.
- `styles/style.css` — Design tokens, responsive grid layout, accessible focus styles, and toast notifications.
- `scripts/i18n.js` — Complete translations and skill/area/time catalogs across 5 languages.
- `scripts/api.js` — API client, bearer session persistence, and saved-job bookmarks.
- `scripts/app.js` — Client routing, filtering/sorting, worker & employer workflows, and UI rendering.

## Separate Hosting

To host the static frontend separately from the backend, set `window.LJ_API_BASE` in `index.html` before the deferred script tags:

```html
<script>window.LJ_API_BASE = "https://your-backend.example.com";</script>
```
