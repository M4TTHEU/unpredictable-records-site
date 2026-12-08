# Unpredictable Records website

One-page site for **Unpredictable Records**, an independent electronic music label (Barcelona · Milano, est. 2027).
It is the label of the UNPREDICTABLE SOUND brand. Sound: Progressive House and Melodic Techno at the core, with Organic House and Indie Dance woven in.
Slogan: "Music you can't predict. Feelings you can't forget."

## Files

```
index.html               the whole site: HTML + CSS + JS in one file
fonts/                   Archivo variable font (width + weight), self-hosted on purpose (see "Privacy")
img/logo-mark.png        the label's diamond mark, white on transparent (also .webp); favicon.png, apple-touch-icon.png
worker/src/index.js      Cloudflare Worker: receives demo submissions and writes them to Dropbox
worker/wrangler.toml     Worker config (allowed origins, Dropbox folder pattern, limits)
README.md                step-by-step guide for the owner (new laptop → GitHub Pages → GoDaddy DNS → Dropbox + Cloudflare demo system)
```

There is no build step: `index.html` and `fonts/` are uploaded as they are.

## Page structure (top to bottom)

| id | Section | Notes |
|---|---|---|
| `#top` | Home | "Barcelona · Milano — Est. 2027" line, one-line title, small centred subtitle, intro text typed out by a typewriter effect (`#typed`). On screens ≥900px the intro must stay on **2 lines** (`fitTwoLines` shrinks it) |
| `#sound` | Sound | UR Soul / UR Sound / UR Goal blocks |
| `#releases` | Releases | Empty state: UNPR001 "Coming soon" cards |
| `#roster` | Roster | Intro sentence on one line + 4 "Coming soon" slots |
| `#demos` | Send UR Demo | Centred: 5 guidelines + submission form |
| `.slogan` | Slogan | Centred two-line slogan |
| `#contact` | Footer | Einmusika-style: wordmark · Contact (hello@, demo@) · Network (Instagram, SoundCloud, Proton) · Pages |

Menu: Home · Sound · Releases · Roster · Demos · Contact, then Instagram / SoundCloud / Proton / email icons, then the language globe.
Below 1280px the links fold into a menu button.

## Owner's design decisions (keep these)

- Minimal, clean, organised type. Font: **Archivo Expanded** (`font-stretch:125%`), heavy uppercase for display text.
- Dark, cinematic site with depth. The **logo mark is the background of everything**: `.stage` → `.logo-wrap` → `#logo3d`, fixed behind the page, extruded in 3D (18 stacked copies between ±44px + a front face + a `.shine` glint masked to the logo). It **rotates on its vertical axis as the page scrolls** (2 full turns top → bottom, eased), brighter on the home screen and quieter behind content (`--lo`). Plus vignette + soft fog in `.stage`, film grain (`.grain`), and huge outlined section words behind titles (`section[data-ghost]::before`, text taken from the menu so it follows the language).
- Do **not** use opacity < 1 directly on `#logo3d` (it flattens the 3D); fade `.logo-wrap` instead.
- The star field was removed on request. Do not bring it back.
- "Unpredictable Records" always on **one line** (logo and home title). `.fit` headings shrink to fit their width via `window.fitHeadings`.
- **No** numbered section labels ("01 — …"). **No** subtitles under section titles. **No** boxed buttons in the menu or footer.
- Home screen: no genre chips, no CTA buttons, plain background (a custom visual will be added later).
- Demo section is centred; heading "Send UR Demo" on one line.
- Curators section (founders' bios) was **removed on purpose**. Do not re-add unless asked.
- Movement must respect `prefers-reduced-motion` (everything shows instantly, no animation).

## Languages (EN / IT / ES)

- English text lives in the HTML. Every translatable element has `data-i="key"` (placeholders: `data-ip="key"`).
- Italian and Spanish are in the `I18N` object in the script; form/status messages are in `MSG`.
- When you add or change text: update the HTML **and** both `I18N.it` and `I18N.es`. Every `data-i` key must exist in both.
- Brand language stays English in all languages: the slogan, genre names, "UR Soul / Sound / Goal", "Send UR Demo" only in EN.
- `setLang()` re-applies text, re-runs `fitHeadings`, the typewriter (`window.retype`) and the ghost words (`window.updateGhosts`).

## Config to edit (top of the script, `CONFIG`)

- `endpoint`: URL of the deployed Worker. **Empty = preview mode**: the form validates and simulates the upload but sends nothing.
- `turnstileSiteKey`: Cloudflare Turnstile site key (spam protection), optional.
- `socials`: Instagram `https://www.instagram.com/unpredictable.records/`, SoundCloud `https://soundcloud.com/unpredictable-records`, Proton `https://www.protonradio.com/labels/5532/unpredictable-records/tracks`, emails `hello@unpredictablerecords.com` and `demo@unpredictablerecords.com`.

## Demo submission pipeline

1. Browser → `POST {endpoint}/demo/start` with form data + file list.
2. Worker validates, optionally checks Turnstile, writes `submission.txt` + `submission.json` into a new Dropbox folder and returns one temporary Dropbox upload link per file.
3. Browser uploads each audio file straight to Dropbox (max 150 MB per file, Dropbox's limit for these links).
4. Browser → `POST /demo/complete`; the Worker marks the submission complete or partial, with an optional Slack/Discord ping.

Default folder: `/Inbox/{yyyy}-{mm}/{date} - {artist} - {title} ({id})` inside the Dropbox **App folder** (`Dropbox/Apps/<app name>/`).
The folder is created automatically on the first submission. The owner sorts by hand into `Shortlist/`, `Signed/` and `Passed/`.
Worker secrets: `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REFRESH_TOKEN`, `SIGNING_KEY`, optional `TURNSTILE_SECRET` and `NOTIFY_WEBHOOK_URL`.
**Never commit secrets.** Set them with `npx wrangler secret put NAME`.

## Status / to do

Already in place: domain `unpredictablerecords.com` (owner's), email inboxes (hello@, demo@), Dropbox account.

1. **Cloudflare account**: not created yet (owner does this; never create accounts or type passwords for them).
2. **Dropbox app** (Scoped access → App folder, permissions `files.content.write` + `files.content.read`) and a refresh token. See README Step 4.
3. Deploy the Worker (`cd worker && npx wrangler deploy`), set the secrets, set `ALLOWED_ORIGINS` to the real domain(s), put the Worker URL into `CONFIG.endpoint`.
4. Send a test demo end to end and check the folder and `submission.txt` in Dropbox.
5. **Hosting plan (decided): GitHub Pages**, the same as the owner's personal site. The domain is registered at **GoDaddy** and stays there (no nameserver move).
   - Create a repo (e.g. `unpredictable-records-site`), push this folder, Settings → Pages → deploy from branch `main` / root.
   - Settings → Pages → Custom domain: `unpredictablerecords.com`, then tick "Enforce HTTPS" once the certificate is issued.
   - GoDaddy DNS: four `A` records for `@` → 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153, and `CNAME` `www` → `<github-username>.github.io`. Remove any GoDaddy "parked"/forwarding A record for `@` first.
   - **Do not touch the MX / TXT records**: email (hello@, demo@) runs on this domain.
   - GitHub Pages is static only, so it cannot hold the Dropbox key. The demo Worker runs on **Cloudflare Workers** (free account, `*.workers.dev` URL, no DNS change needed). Set `ALLOWED_ORIGINS` in `wrangler.toml` to `https://unpredictablerecords.com,https://www.unpredictablerecords.com`.
6. Turnstile spam protection (recommended).
7. Legal pages, needed before going live in Spain: Aviso legal / Imprint (LSSI-CE), Privacy Policy (GDPR: the form collects personal data; processors Dropbox + Cloudflare), Terms for demo submissions. The footer links are greyed `<span class="soon">` placeholders until the texts exist. The owner gets the texts from a lawyer / gestoría. Privacy-policy structure discussed: controller identity, data collected, purposes + legal basis, 12-month retention for demos, processors + US transfers, rights, AEPD as complaints authority, "no cookies; only the language choice is stored in the browser".
8. Brand manual pending: swap the tokens in `:root` (colours, radius). The logo mark is already in (`img/`), used for the 3D background and the favicon. The owner does **not** want the mark in the footer (text wordmark only).

## Security (built in: keep it working)

- **Page lock:** a `Content-Security-Policy` meta tag in `<head>`. The page may only load its own files, Cloudflare Turnstile, and talk to `*.workers.dev` + `content.dropboxapi.com`. If you add any outside resource (an embed, analytics, a new font host, a custom worker domain), **update the CSP**, or it will be silently blocked.
- **Worker:** request bodies ≤ 20 KB; audio-only extensions; ≤ 3 files × 150 MB; origin allow-list; HMAC-signed `/demo/complete`; `nosniff` / `no-store` headers.
- **Rate limit:** `rateLimit()` uses KV `RATE_KV`: `MAX_PER_HOUR` per visitor (default 5) and `MAX_PER_DAY_TOTAL` (default 200). It stores only a salted SHA-256 of the IP, which expires after 1 h. Skipped if `RATE_KV` is not bound, so bind it in `wrangler.toml` when deploying.
- **Turnstile:** front end renders it when `CONFIG.turnstileSiteKey` is set; the worker verifies when `TURNSTILE_SECRET` is set. Set `REQUIRE_TURNSTILE = "true"` after both exist (fails closed if the secret goes missing).
- The owner's account-side checklist (2FA, GoDaddy domain lock, SPF/DKIM/DMARC, safe handling of demo files) is in README Step 5. Remind them if it isn't done before launch.

## Privacy choices already made

- Font is self-hosted (no Google Fonts request: German courts have treated sending visitor IPs to Google as a GDPR breach).
- No analytics, no cookies, no tracking pixels. Only `localStorage.ur_lang` (the visitor's language choice). Adding analytics means adding a cookie banner + policy.

## How to check changes

- Serve locally: `python3 -m http.server 8000` → http://localhost:8000 (fonts load over http, not `file://`).
- Check widths 1440, 1280, 1279 (menu switches), 900, 720, 390, 360, 320 in EN/IT/ES: nothing may overflow horizontally, the logo and home title stay on one line.
- The form in preview mode must still reach the "Thank you" panel.
- `node --check` on the extracted script catches syntax errors (one error blanks every effect and translation).
