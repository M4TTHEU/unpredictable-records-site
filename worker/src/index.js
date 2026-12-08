/**
 * Unpredictable Records — demo submission backend (Cloudflare Worker)
 *
 * Flow:
 *  1. Browser POSTs /demo/start with the form data + list of files.
 *  2. Worker validates, (optionally) checks Turnstile, creates the submission
 *     folder in Dropbox by writing "submission.txt" + "submission.json",
 *     and returns one single-use Dropbox upload link per file.
 *  3. Browser uploads each audio file STRAIGHT to Dropbox (no size limits on
 *     the Worker, Dropbox token never reaches the browser).
 *  4. Browser POSTs /demo/complete → Worker marks the submission complete
 *     and (optionally) pings a Slack/Discord webhook.
 *
 * Secrets (wrangler secret put …):
 *   DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN, SIGNING_KEY
 *   TURNSTILE_SECRET   (optional)
 *   NOTIFY_WEBHOOK_URL (optional, Slack or Discord incoming webhook)
 * Vars (wrangler.toml):
 *   ALLOWED_ORIGINS, FOLDER_PATTERN, MAX_FILES, MAX_FILE_MB
 */

const ALLOWED_EXT = ["wav", "aif", "aiff", "mp3", "flac"];
const GENRES = ["Progressive House", "Melodic Techno", "Organic House", "Indie Dance", "Other"];
const DROPBOX_TEMP_LINK_LIMIT_MB = 150; // hard limit of /get_temporary_upload_link

let cachedToken = null; // { token, exp }

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const { pathname } = new URL(request.url);
    try {
      if (!cors["Access-Control-Allow-Origin"]) return json({ error: "Origin not allowed" }, 403, cors);
      if (request.method === "POST" && pathname === "/demo/start") return await start(request, env, cors);
      if (request.method === "POST" && pathname === "/demo/complete") return await complete(request, env, cors);
      if (request.method === "GET" && pathname === "/health") return json({ ok: true }, 200, cors);
      return json({ error: "Not found" }, 404, cors);
    } catch (err) {
      if (!err.expose) console.error(err);
      return json({ error: err.expose ? err.message : "Something went wrong on our side. Please try again in a minute." }, err.status || 500, cors);
    }
  }
};

/* ---------------- /demo/start ---------------- */
async function start(request, env, cors) {
  const body = await readSmallJson(request);
  if (!body) throw userError("Invalid request");

  const maxFiles = Number(env.MAX_FILES || 3);
  const maxMB = Math.min(Number(env.MAX_FILE_MB || 150), DROPBOX_TEMP_LINK_LIMIT_MB);

  // ---- validate
  const s = (v, max) => String(v ?? "").trim().slice(0, max);
  const d = {
    artist: s(body.artist, 80), email: s(body.email, 120), realname: s(body.realname, 80),
    location: s(body.location, 80), instagram: s(body.instagram, 120), soundcloud: s(body.soundcloud, 200),
    title: s(body.title, 120), genre: s(body.genre, 40), link: s(body.link, 300),
    ai: s(body.ai, 60), message: s(body.message, 1500)
  };
  if (!d.artist) throw userError("Artist name is required");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) throw userError("A valid email is required");
  if (!d.title) throw userError("Track title is required");
  if (!GENRES.includes(d.genre)) throw userError("Please pick a genre");
  if (!d.ai) throw userError("Please tell us about AI use");
  if (d.link && !/^https:\/\/\S+$/.test(d.link)) throw userError("Links must start with https://");
  if (body.consent !== true) throw userError("Consent is required");

  const files = Array.isArray(body.files) ? body.files : [];
  if (!files.length && !d.link) throw userError("Upload a track or add a private link");
  if (files.length > maxFiles) throw userError(`Max ${maxFiles} files`);
  for (const f of files) {
    if (String(f.name || "").length > 200) throw userError("File name too long");
    const e = String(f.name || "").split(".").pop().toLowerCase();
    if (!ALLOWED_EXT.includes(e)) throw userError(`${f.name}: only WAV, AIFF, MP3 or FLAC`);
    if (!(f.size > 0) || f.size > maxMB * 1048576) throw userError(`${f.name} is over ${maxMB} MB`);
  }

  // ---- spam check ("are you human?")
  if (env.REQUIRE_TURNSTILE === "true" && !env.TURNSTILE_SECRET) throw new Error("Turnstile is required but TURNSTILE_SECRET is not set");
  if (env.TURNSTILE_SECRET) {
    const ok = await verifyTurnstile(body.turnstileToken, request, env);
    if (!ok) throw userError("Spam check failed. Please reload and try again.", 403);
  }

  // ---- rate limit: a few submissions per visitor per hour + a daily ceiling for the whole site
  await rateLimit(request, env);

  // ---- folder
  const now = new Date();
  const id = crypto.randomUUID().slice(0, 6).toUpperCase();
  const folder = buildFolder(env.FOLDER_PATTERN || "/Inbox/{yyyy}-{mm}/{date} - {artist} - {title} ({id})", {
    yyyy: String(now.getUTCFullYear()),
    mm: String(now.getUTCMonth() + 1).padStart(2, "0"),
    date: now.toISOString().slice(0, 10),
    artist: d.artist, title: d.title, genre: d.genre, id
  });

  const token = await dropboxToken(env);

  // ---- write the info sheet first (this also creates the folder)
  const record = {
    id, status: files.length ? "uploading" : "complete",
    submittedAt: now.toISOString(), ...d,
    files: files.map((f, i) => ({ name: fileName(i, d.artist, f.name), originalName: f.name, sizeMB: +(f.size / 1048576).toFixed(1) })),
    ip_country: request.cf?.country || ""
  };
  await dropboxUpload(token, `${folder}/submission.json`, JSON.stringify(record, null, 2), "overwrite");
  await dropboxUpload(token, `${folder}/submission.txt`, toText(record), "overwrite");

  // ---- one temporary upload link per file
  const uploads = [];
  for (const f of record.files) {
    const link = await dropboxApi(token, "files/get_temporary_upload_link", {
      commit_info: { path: `${folder}/${f.name}`, mode: "add", autorename: true, mute: false },
      duration: 14400 // 4 h, the maximum
    });
    uploads.push({ name: f.name, url: link.link });
  }

  if (!files.length) await notify(env, record, folder);

  const sig = await sign(env, `${id}|${folder}`);
  return json({ id, folder, sig, uploads }, 200, cors);
}

/* ---------------- /demo/complete ---------------- */
async function complete(request, env, cors) {
  const body = await readSmallJson(request);
  if (!body?.id || !body?.folder || !body?.sig) throw userError("Invalid request");
  if (!(await verify(env, `${body.id}|${body.folder}`, body.sig))) throw userError("Invalid signature", 403);

  const token = await dropboxToken(env);
  const path = `${body.folder}/submission.json`;
  const record = JSON.parse(await dropboxDownload(token, path));
  if (record.status === "complete") return json({ ok: true }, 200, cors);

  const uploaded = new Set(Array.isArray(body.uploaded) ? body.uploaded : []);
  record.files.forEach(f => (f.uploaded = uploaded.has(f.name)));
  record.status = record.files.every(f => f.uploaded) ? "complete" : "partial";
  record.completedAt = new Date().toISOString();

  await dropboxUpload(token, path, JSON.stringify(record, null, 2), "overwrite");
  await dropboxUpload(token, `${body.folder}/submission.txt`, toText(record), "overwrite");
  await notify(env, record, body.folder);
  return json({ ok: true }, 200, cors);
}

/* ---------------- Dropbox helpers ---------------- */
async function dropboxToken(env) {
  if (cachedToken && cachedToken.exp > Date.now() + 60000) return cachedToken.token;
  const res = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: env.DROPBOX_REFRESH_TOKEN,
      client_id: env.DROPBOX_APP_KEY,
      client_secret: env.DROPBOX_APP_SECRET
    })
  });
  if (!res.ok) throw new Error("Dropbox auth failed: " + (await res.text()));
  const j = await res.json();
  cachedToken = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cachedToken.token;
}

async function dropboxApi(token, endpoint, args) {
  const res = await fetch(`https://api.dropboxapi.com/2/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args)
  });
  if (!res.ok) throw new Error(`Dropbox ${endpoint} failed: ${await res.text()}`);
  return res.json();
}

async function dropboxUpload(token, path, content, mode = "add") {
  const res = await fetch("https://content.dropboxapi.com/2/files/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "Dropbox-API-Arg": headerSafeJson({ path, mode, autorename: mode === "add", mute: true })
    },
    body: content
  });
  if (!res.ok) throw new Error(`Dropbox upload failed: ${await res.text()}`);
  return res.json();
}

async function dropboxDownload(token, path) {
  const res = await fetch("https://content.dropboxapi.com/2/files/download", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Dropbox-API-Arg": headerSafeJson({ path }) }
  });
  if (!res.ok) throw new Error(`Dropbox download failed: ${await res.text()}`);
  return res.text();
}

// Dropbox-API-Arg must be ASCII: escape anything else as \uXXXX (accents, emoji in artist names…)
function headerSafeJson(obj) {
  return JSON.stringify(obj).replace(/[\u007f-￿]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

/* ---------------- naming ---------------- */
function clean(str, max = 60) {
  return String(str)
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "") // chars Dropbox/Windows don't like
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, max) || "Untitled";
}
function buildFolder(pattern, vals) {
  const path = pattern.replace(/\{(\w+)\}/g, (_, k) => (k in vals ? clean(vals[k]) : ""));
  return "/" + path.split("/").map(p => p.trim()).filter(Boolean).join("/");
}
function fileName(i, artist, original) {
  const ext = original.split(".").pop().toLowerCase();
  const base = original.slice(0, -(ext.length + 1));
  return `${String(i + 1).padStart(2, "0")} - ${clean(artist, 40)} - ${clean(base, 80)}.${ext}`;
}

function toText(r) {
  const line = (k, v) => (v ? `${k.padEnd(16)}${v}\n` : "");
  return (
    `UNPREDICTABLE RECORDS — DEMO SUBMISSION ${r.id}\n` +
    `${"=".repeat(48)}\n` +
    line("Status:", r.status.toUpperCase()) +
    line("Submitted:", r.submittedAt) +
    `\n— ARTIST\n` +
    line("Artist:", r.artist) + line("Full name:", r.realname) + line("Email:", r.email) +
    line("Location:", r.location) + line("Instagram:", r.instagram) + line("SoundCloud:", r.soundcloud) +
    `\n— MUSIC\n` +
    line("Title(s):", r.title) + line("Genre:", r.genre) + line("AI used:", r.ai) + line("Private link:", r.link) +
    (r.files.length ? `Files:\n${r.files.map(f => `  ${f.uploaded === false ? "✗" : "•"} ${f.name} (${f.sizeMB} MB)`).join("\n")}\n` : "") +
    (r.message ? `\n— MESSAGE\n${r.message}\n` : "")
  );
}

/* ---------------- misc ---------------- */
async function notify(env, r, folder) {
  if (!env.NOTIFY_WEBHOOK_URL) return;
  const text = `🎧 New demo: *${r.artist}* — ${r.title} (${r.genre})${r.status === "partial" ? " ⚠️ partial upload" : ""}\n${folder}`;
  await fetch(env.NOTIFY_WEBHOOK_URL, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, content: text }) // Slack uses "text", Discord uses "content"
  }).catch(() => {});
}

async function verifyTurnstile(token, request, env) {
  if (!token) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: request.headers.get("CF-Connecting-IP") || "" })
  });
  return (await res.json()).success === true;
}

async function hmacKey(env) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(env.SIGNING_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function sign(env, msg) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), new TextEncoder().encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
async function verify(env, msg, sig) {
  try {
    const bytes = Uint8Array.from(atob(sig), c => c.charCodeAt(0));
    return await crypto.subtle.verify("HMAC", await hmacKey(env), bytes, new TextEncoder().encode(msg));
  } catch { return false; }
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes("*") || allowed.includes(origin);
  return {
    ...(ok ? { "Access-Control-Allow-Origin": allowed.includes("*") ? "*" : origin } : {}),
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}
function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }
  });
}

/* ---------------- protection helpers ---------------- */
async function readSmallJson(request, maxBytes = 20000) {
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > maxBytes) throw userError("Request too large", 413);
  const text = await request.text();
  if (text.length > maxBytes) throw userError("Request too large", 413);
  try { return JSON.parse(text); } catch { return null; }
}

// Needs a KV namespace bound as RATE_KV (see wrangler.toml). Without it, this step is skipped.
// The visitor's IP is never stored: only a salted hash of it, which expires after an hour.
async function rateLimit(request, env) {
  if (!env.RATE_KV) return;
  const perHour = Number(env.MAX_PER_HOUR || 5);
  const perDay = Number(env.MAX_PER_DAY_TOTAL || 200);
  const now = new Date();
  const hour = now.toISOString().slice(0, 13), day = now.toISOString().slice(0, 10);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const who = await sha256(ip + "|" + (env.SIGNING_KEY || ""));
  const kVisitor = `v:${hour}:${who}`, kDay = `d:${day}`;
  const [v, d] = await Promise.all([env.RATE_KV.get(kVisitor), env.RATE_KV.get(kDay)]);
  if (Number(v || 0) >= perHour) throw userError("Too many submissions from this connection. Please try again in an hour.", 429);
  if (Number(d || 0) >= perDay) throw userError("We are receiving a lot of demos today. Please try again tomorrow.", 429);
  await Promise.all([
    env.RATE_KV.put(kVisitor, String(Number(v || 0) + 1), { expirationTtl: 3600 }),
    env.RATE_KV.put(kDay, String(Number(d || 0) + 1), { expirationTtl: 172800 })
  ]);
}
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
function userError(message, status = 400) {
  const e = new Error(message); e.status = status; e.expose = true; return e;
}

// exported for tests
export const _internals = { buildFolder, fileName, clean, headerSafeJson, toText };
