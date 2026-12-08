# UNPREDICTABLE RECORDS — website: start here

This folder contains everything for **unpredictablerecords.com**: the website, the logo files, and the small program that receives demos and puts them in Dropbox.
Follow the steps in order. Each step says **who** does it: **you** (accounts, logins, clicks in GoDaddy) or **Claude Code** (files, commands, publishing).

---

## What's in this folder

| File / folder | What it is |
|---|---|
| `index.html` | The whole website (text, design, animations, EN / IT / ES) |
| `fonts/` | The Archivo font. Keep it next to `index.html` |
| `img/` | Logo mark (used for the 3D background) + browser icons |
| `worker/` | The demo upload program (runs on Cloudflare, writes into Dropbox) |
| `CLAUDE.md` | Notes for Claude Code: design decisions, structure, to-do list. Claude Code reads it automatically |
| `README.md` | This guide |

---

## Step 0 — Get the folder onto the new laptop

1. **You:** in Google Drive, right-click `unpredictable-records-site.zip` → **Download**. Download the zip file itself; don't open it inside Drive.
2. **You:** double-click the zip to unzip it, and move the folder `unpredictable-records-site` somewhere permanent (e.g. `Documents/Projects/`).
3. **You:** make sure the laptop has:
   - **Claude Code**: install it the same way you did on your other laptop.
   - **Git** and **Node.js (LTS)**: if you're not sure, skip this and let Claude Code check and install them in Step 1.
   - Your **GitHub** login (the account you use for your personal site).

> Never put passwords or keys in this folder or on Google Drive. The setup below keeps them on GitHub/Cloudflare only.

---

## Step 1 — Open the project in Claude Code

**You:** open the Terminal, go into the folder and start Claude Code:

```
cd ~/Documents/Projects/unpredictable-records-site
claude
```

Then paste this first message:

> Read CLAUDE.md and README.md. Check that Git and Node.js are installed (install them if not). Then start a local preview of the site so I can see it in my browser.

**Check:** the site opens at `http://localhost:8000`. The 3D logo turns as you scroll, the intro types itself, and the language globe works.

---

## Step 2 — Publish on GitHub Pages (free)

**Claude Code** does most of this. Paste:

> Create a new GitHub repository called `unpredictable-records-site`, commit this folder and push it. Then turn on GitHub Pages (deploy from branch `main`, root folder) and give me the github.io address.

**You:** log in to GitHub if the browser asks.

**Check:** the site works at `https://<your-github-username>.github.io/unpredictable-records-site/` (it can take 1–2 minutes the first time).

---

## Step 3 — Connect your GoDaddy domain

### 3a. In GitHub (you, or ask Claude Code)
Repository → **Settings → Pages → Custom domain** → type `unpredictablerecords.com` → **Save**.

### 3b. In GoDaddy (you)
GoDaddy → **My Products → unpredictablerecords.com → DNS**.

1. If there is an **A** record for `@` pointing to GoDaddy's "parked" page or a forwarding, **delete it**.
2. Add these records:

| Type | Name | Value |
|---|---|---|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | `<your-github-username>.github.io` |

3. ⚠️ **Do NOT touch the MX or TXT records.** They make hello@ and demo@ work. Changing them stops your email.

### 3c. Wait, then switch on HTTPS
DNS changes take from a few minutes to a few hours. When GitHub shows the domain as valid, tick **Enforce HTTPS** in Settings → Pages.

**Check:** `https://unpredictablerecords.com` and `https://www.unpredictablerecords.com` both show the site, with a padlock.

---

## Step 4 — Demo submissions → your Dropbox

Until this step is done, the form on the site runs in **preview mode**: it checks the fields and says "Thank you", but **sends nothing**.

How it works when it's live:

```
Producer fills the form → small program on Cloudflare (holds the Dropbox key) → your Dropbox
```

GitHub Pages can only show pages; it can't keep a secret. That's why the small program lives on Cloudflare (free). No domain change is needed for it.

### 4a. Create the Dropbox app (you, about 5 min)
1. Go to **dropbox.com/developers/apps** (logged in to the label's Dropbox) → **Create app**.
2. Choose **Scoped access** → **App folder** → name it `Unpredictable Records Demos`.
3. Tab **Permissions**: tick `files.content.write` and `files.content.read` → **Submit**.
4. Tab **Settings**: you'll see the **App key** and **App secret**. Keep this page open.

The folder `Dropbox/Apps/Unpredictable Records Demos/` appears by itself. The first demo creates `Inbox/` inside it. Add these three folders next to `Inbox/` for sorting:

```
Apps/Unpredictable Records Demos/
├── Inbox/       ← new demos arrive here, sorted by month
├── Shortlist/   ← move the ones you like here
├── Signed/
└── Passed/
```

Each demo arrives as its own folder: `2026-12-08 - Artist - Track (A1B2C3)/` containing the audio files and `submission.txt` (artist name, email, city, socials, genre, AI answer, message).

### 4b. Create the Cloudflare account (you, about 3 min)
Sign up free at **cloudflare.com**. You don't need to add your domain there.

### 4c. Deploy the upload program (Claude Code + you)
Paste in Claude Code:

> Set up the demo worker in the `worker/` folder: help me get a Dropbox refresh token for my app (I have the App key and App secret open), log in to Cloudflare with wrangler, set the secrets (DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN, and a random SIGNING_KEY), and deploy. Turn on the protections described in CLAUDE.md: create the RATE_KV namespace for the rate limit, and help me create a Cloudflare Turnstile widget for unpredictablerecords.com (site key into CONFIG.turnstileSiteKey, secret as TURNSTILE_SECRET, then REQUIRE_TURNSTILE = "true"). Then put the worker URL into CONFIG.endpoint in index.html, and commit and push.

**You:** when asked, click **Allow** on the Dropbox page and copy back the code it shows; log in to Cloudflare in the browser; paste the App key / secret **into the terminal only** (never into a file).

### 4d. Test it (you)
Open the live site → **Send UR Demo** → send yourself a test with a small WAV/MP3.

**Check:** in Dropbox, `Apps/Unpredictable Records Demos/Inbox/<this month>/…` contains the file and `submission.txt` says `Status: COMPLETE`.

### 4e. Optional
Ask Claude Code: *"Send me a Slack/Discord/Telegram notification for every new demo."*

---

## Step 5 — Security checklist (only you can do these)

The website files already protect themselves: a spam/bot check on the form, a limit of 5 demos per visitor per hour and 200 per day, only audio files accepted, and a page lock that blocks outside code. What's left lives **inside your accounts**, so only you can switch it on.

### ☐ 1. Two-step login on every account (the most important one)
Most "hacked websites" are really stolen passwords. With two-step login, a stolen password alone is useless: logging in also needs a code from your phone.

Turn it on in each account's **Security** settings, using an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) rather than SMS where possible:
- [ ] **GoDaddy:** whoever controls it controls where your domain points
- [ ] **GitHub:** whoever controls it can change your website
- [ ] **Cloudflare:** the doorman lives here
- [ ] **Dropbox:** all the demos are here
- [ ] **Email** (hello@ / demo@): password resets for everything above arrive here

Save the **backup / recovery codes** each service gives you in a safe place, like a password manager or a printed sheet. Don't keep them in this folder or on Google Drive.

### ☐ 2. Domain lock at GoDaddy
GoDaddy → My Products → unpredictablerecords.com → **Domain settings** → turn **Domain lock / Transfer lock ON**.
This stops anyone from moving your domain to another company without your approval.

### ☐ 3. Email protection (stops fake emails "from" your label)
A common scam in music: someone sends producers an email that looks like it's from the label ("you're signed, pay €200 for mastering"). Three DNS records prove which emails really come from you:

| Record | What it does | Where to get it |
|---|---|---|
| **SPF** (TXT on `@`) | Lists the servers allowed to send your email | Your email provider gives the exact value. Often already there |
| **DKIM** (TXT or CNAME) | Digitally signs every email you send | Your email provider's settings ("authenticate domain" / "DKIM") |
| **DMARC** (TXT on `_dmarc`) | Tells other mail services what to do with fakes | You add it, see below |

Your email runs on **Google Workspace**, so:

1. **SPF:** in GoDaddy → DNS, look for a `TXT` record on `@` starting with `v=spf1`.
   - If there is none, add: Type `TXT`, Name `@`, Value `v=spf1 include:_spf.google.com ~all`
   - If there is one already, don't add a second (a domain must have only one). Make sure it contains `include:_spf.google.com`.
2. **DKIM:** in the **Google Admin console** (admin.google.com) → **Apps → Google Workspace → Gmail → Authenticate email** → select `unpredictablerecords.com` → **Generate new record** (key length 2048).
   Google shows a name (`google._domainkey`) and a long value starting with `v=DKIM1;`. Add it in GoDaddy → DNS as Type `TXT` with that name and value.
   Wait about an hour, then go back to the same Google page and click **Start authentication**.
3. **DMARC:** in GoDaddy → DNS add Type `TXT`, Name `_dmarc`, Value: `v=DMARC1; p=none; rua=mailto:hello@unpredictablerecords.com`
   After 2–4 weeks, if your normal emails still arrive fine, change `p=none` to `p=quarantine`, so fakes go to spam.
4. Check it worked: send an email from hello@ to a Gmail address, open it, **⋮ → Show original**. SPF, DKIM and DMARC should all say **PASS**.

⚠️ This is the one place where editing DNS can affect your email. Add these records; never delete the existing MX records.

### ☐ 4. A safe habit with demos
- The form only accepts audio (WAV, AIFF, MP3, FLAC), but producers can also paste **links**. From those, download **only audio files**.
- Never open `.exe`, `.dmg`, `.app`, `.zip` or "installer" files that come with a demo, and never "enable macros" or "allow" anything a demo file asks for.
- Be suspicious of demo emails that push you to click a login link ("your Dropbox has expired"). Log in by typing the address yourself.

---

## Step 6 — Before announcing the site

- [ ] Imprint ("Aviso legal"), Privacy Policy and Terms texts from your gestoría or lawyer. Then ask Claude Code: *"Create the legal pages from these texts in EN/IT/ES and activate the links in the footer."*
- [ ] Test demo received in Dropbox (Step 4d).
- [ ] hello@ and demo@ receive email (send a test to each).
- [ ] Instagram, SoundCloud and Proton links open the right pages.
- [ ] Check on your phone.
- [ ] Security checklist done (Step 5): two-step login everywhere, domain lock, SPF / DKIM / DMARC.

---

## Everyday changes

Open the folder in Claude Code and ask in plain words, for example:
- *"Add our first release UNPR001 with this cover and this Beatport link."*
- *"Add DJ X to the roster with this photo and SoundCloud link."*
- *"Change the intro text to … in all three languages."*

Claude Code edits, shows you the preview, then commits and pushes. The live site updates by itself about a minute later.

**Working from two laptops:** always start with *"Pull the latest version from GitHub"*, so you never overwrite changes made on the other laptop. From now on GitHub is the master copy, not the zip on Google Drive.
