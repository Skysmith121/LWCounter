# Wordcount — Live Word Counter

A static, local-first writing workspace. No accounts, database, API, or server-side document processing.

## Features
- Live word, character, sentence, paragraph, unique-word, average sentence, longest sentence, and Markdown heading counts.
- Import PDF, DOCX, TXT, and Markdown files up to 50 MiB.
- Export TXT, Markdown, DOCX, and PDF.
- Split editor/statistics layout, responsive design, light/dark toggle.
- Session-only draft restoration via `sessionStorage` (not permanent storage).
- PWA shell caching for repeat/offline access to the core interface.

## Run locally
Serve this directory over HTTP (not `file://`). Any static server works. For Cloudflare Workers static assets, use Wrangler:

```sh
npx wrangler dev
```

Deploy:

```sh
npx wrangler deploy
```

No D1, R2, KV, Durable Objects, secrets, or environment variables are required.

## Important implementation notes
- PDF.js, Mammoth, docx and jsPDF are bundled in `vendor/` (loaded on demand, same origin). No runtime CDN requests; the app works offline after first load.
- `_headers` sets a strict CSP (`connect-src 'self'`) so document text cannot be sent off-origin. `.assetsignore` keeps README/config out of the served assets.
- The service worker is network-first (updates deploy immediately) with an offline fallback. Bump `CACHE` in `sw.js` if you change its logic.
- PDF import extracts selectable text only (line breaks preserved). Scanned PDFs need OCR; password-protected PDFs are rejected with a message. CJK PDFs relying on external CMaps may extract poorly.
- 50 MB limit enforced; actual capacity depends on device memory (errors are reported, not crashed).
- DOCX import extracts plain text, not layout/images. DOCX/PDF export preserves text only. PDF export supports Latin text (use DOCX for other scripts).
- Word counting is whitespace-based, so unspaced CJK text is undercounted.
- Text is kept in `sessionStorage` for the current tab session only (cleared when the tab closes). If a draft exceeds the browser quota, the editor keeps working without restore.

## Privacy
The application code does not send document contents to a server. Static hosting serves the app; imported content and live analysis stay in the browser. No third-party requests are made.
