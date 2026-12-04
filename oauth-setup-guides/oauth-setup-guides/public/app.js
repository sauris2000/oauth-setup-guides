export const LABELS = {
  "Instant": { cls: "l-instant", tip: "Self-serve. No one at the provider approves your app before real users connect." },
  "Needs Approval": { cls: "l-approval", tip: "Someone at the provider reviews and approves your app before real users can use it. No security audit." },
  "Security Review": { cls: "l-security", tip: "Approval plus a mandatory security assessment, often by a third party and renewed yearly." },
  "Restricted": { cls: "l-restricted", tip: "Access only through a partner program or business agreement. The outcome isn't up to you." },
  "Not supported": { cls: "l-unsupported", tip: "No OAuth for third-party developers." },
};
const OWNER = { agent: "Automated", agent_then_human: "Drafted for approval", human: "Requires you", wait: "Provider review" };

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

export const label = (l) => `<span class="label ${LABELS[l]?.cls || "l-unsupported"}" title="${esc(LABELS[l]?.tip || "")}">${esc(l)}</span>`;
export function logo(g, size = "") {
  const h = host(g.website);
  const letter = esc((g.name || "?")[0]);
  return `<span class="logo ${size}">${h ? `<img src="https://www.google.com/s2/favicons?domain=${esc(h)}&sz=64" alt="" onerror="this.replaceWith(document.createTextNode('${letter}'))">` : letter}</span>`;
}

export function nav(active) {
  const link = (href, text, key) => `<a href="${href}" class="${active === key ? "on" : ""}">${text}</a>`;
  return `<header class="nav"><a class="brand" href="/"><span class="mark"></span>OAuth Setup Guides</a><nav>${link("/", "Guides", "home")}${link("/plan.html", "Plan", "plan")}${link("/runs.html", "Runs", "runs")}${link("/evidence.html", "Method", "method")}</nav></header>`;
}

// ---------- data ----------
export async function loadLibrary() {
  const base = await fetch("/data/guides.json").then((r) => r.json());
  let shared = [];
  try { shared = (await fetch("/api/library").then((r) => r.json())).guides || []; } catch {}
  const local = Object.values(localGuides());
  const seen = new Set(base.map((g) => g.slug));
  const extra = [...shared, ...local].filter((g) => g && g.slug && !seen.has(g.slug) && seen.add(g.slug));
  return [...base, ...extra];
}
export async function loadManaged() {
  try { return (await fetch("/data/composio-managed.json").then((r) => r.json())).names.map((n) => n.toLowerCase()); } catch { return []; }
}
export const localGuides = () => { try { return JSON.parse(localStorage.getItem("guides") || "{}"); } catch { return {}; } };

// shared library if the server has storage, otherwise this browser
export async function addToLibrary(g) {
  try {
    const r = await fetch("/api/library", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guide: g }) });
    if (r.ok) return "shared";
  } catch {}
  const all = localGuides(); all[g.slug] = g; localStorage.setItem("guides", JSON.stringify(all));
  return "local";
}

// guides are deflated into the URL hash so links work without a database
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export async function encodeGuide(g) {
  const bytes = new Uint8Array(await new Response(new Blob([JSON.stringify(g)]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(out).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function decodeGuide(s) {
  return JSON.parse(await new Response(new Blob([unb64(s)]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text());
}

// ---------- runs ----------
export const loadRuns = () => { try { return JSON.parse(localStorage.getItem("runs") || "[]"); } catch { return []; } };
export const saveRuns = (runs) => localStorage.setItem("runs", JSON.stringify(runs));
export function createRun(guide, product, domain, useCase) {
  const run = {
    id: Math.random().toString(36).slice(2, 10),
    guide, product, domain, useCase,
    created: Date.now(), state: "queued",
    steps: (guide.steps || []).map((s) => ({ title: s.title, who: s.who, done: false })),
    log: [], pack: null, submittedAt: null,
  };
  saveRuns([run, ...loadRuns()]);
  return run;
}

// POST and read an SSE stream; retries once if the connection drops before a final event
export async function stream(url, body, onEvent, finalTypes = ["guide", "pack", "error"]) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let finished = false;
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok || !res.body) {
        const msg = (await res.json().catch(() => ({}))).error || `Request failed (${res.status})`;
        onEvent({ type: "error", message: msg });
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const parts = buf.split("\n\n"); buf = parts.pop();
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const ev = JSON.parse(p.slice(6));
          if (finalTypes.includes(ev.type)) finished = true;
          await onEvent(ev);
        }
      }
      if (finished) return;
    } catch {}
    if (attempt === 0) onEvent({ type: "status", text: "Connection dropped, retrying" });
  }
  onEvent({ type: "error", message: "The connection kept dropping. Try again in a moment." });
}

// ---------- guide ----------
export function renderGuide(g, el, managed) {
  const sources = [];
  const ref = (ev) => {
    if (!ev) return "";
    const url = safeUrl(ev.url);
    if ((ev.type === "cited" || ev.type === "tested") && url) {
      let i = sources.findIndex((s) => s.url === url);
      if (i < 0) { sources.push({ url, quote: ev.quote }); i = sources.length - 1; }
      return `<sup class="src"><a href="${esc(url)}" target="_blank" rel="noopener" title="${esc(ev.quote || host(url))}">${i + 1}</a></sup>`;
    }
    return `<span class="unv" title="${ev.broken ? "Source link is broken, so this is no longer counted as cited" : "Not confirmed in the provider's docs"}"></span>`;
  };
  const isManaged = managed.includes((g.name || "").toLowerCase());
  const icon = { required: ["yes", "✓"], not_required: ["no", "–"], depends: ["maybe", "~"] };
  const reqText = { required: "Required", not_required: "Not needed", depends: "Depends" };
  const notes = [...(g.gotchas || []).map((x) => esc(x.text) + ref(x.evidence)), ...(g.uncertain || []).map(esc)];

  el.innerHTML = `
    <div class="ghead">${logo(g, "lg")}<h1>${esc(g.name)}</h1>${label(g.label)}</div>
    <p class="verdict">${esc(g.headline)}</p>
    <div class="stats">
      <div><div class="k">Setup</div><div class="v">${esc(g.setup_time)}</div></div>
      <div><div class="k">Approval</div><div class="v">${esc(g.approval_wait)}</div></div>
      <div><div class="k">Main blocker</div><div class="v">${esc(g.main_blocker)}</div></div>
    </div>
    <div class="actions">
      <button id="prep">Prepare my setup</button>
      <button class="ghost" id="share">Copy link</button>
      <button class="ghost" id="md" title="Copies the guide as Markdown, ready to paste into a coding agent">Copy for agent</button>
      <button class="ghost" id="json">JSON</button>
      ${isManaged ? `<span class="tag" title="You can launch on Composio's app while yours is in review">Composio managed app available</span>` : ""}
      ${g.source === "agent" ? `<span class="tag">Researched by agent · ${esc(g.checked)}</span>` : ""}
    </div>

    <h2>Steps</h2>
    <div class="panel"><ol class="steps">
      ${(g.steps || []).map((s, i) => `<li><span class="n">${i + 1}</span><div><div>${esc(s.title)}${ref(s.evidence)}</div>${s.detail ? `<div class="d">${esc(s.detail)}</div>` : ""}</div><span class="owner ${esc(s.who)}">${OWNER[s.who] || ""}</span></li>`).join("")}
    </ol></div>

    <h2>Permissions</h2>
    <div class="panel"><table>
      <tr><th>To</th><th>Scopes</th><th>Approval</th><th>Note</th></tr>
      ${(g.permissions || []).map((p) => `<tr><td>${esc(p.need)}</td><td><code>${esc(p.scopes)}</code></td><td>${label(p.label)}</td><td class="note">${esc(p.note)}${ref(p.evidence)}</td></tr>`).join("")}
    </table></div>

    <h2>Requirements</h2>
    <div class="panel req">
      ${(g.requirements || []).map((r) => { const [c, s] = icon[r.status] || icon.depends; return `<div><span class="ic ${c}">${s}</span><div>${esc(r.item)}${ref(r.evidence)}<span class="sm">${reqText[r.status] || ""}${r.note ? " · " + esc(r.note) : ""}</span></div></div>`; }).join("")}
    </div>

    <h2>Live checks</h2>
    <div class="panel" id="checks">${checksHtml(g.probe)}</div>
    ${notes.length ? `<details class="more"><summary>Edge cases and open questions (${notes.length})</summary><ul>${notes.map((n) => `<li>${n}</li>`).join("")}</ul></details>` : ""}

    ${sources.length ? `<h2>Sources</h2><div class="panel"><ol class="sources">${sources.map((s) => `<li><img src="https://www.google.com/s2/favicons?domain=${esc(host(s.url))}&sz=32" alt=""><a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.quote || "")}">${esc(s.url.replace(/^https?:\/\//, ""))}</a></li>`).join("")}</ol></div>` : ""}

    <div class="scrim" id="scrim"></div>
    <aside class="drawer" id="drawer">
      <h3>Prepare my setup</h3>
      <p class="faint" style="margin:0 0 8px">The agent drafts your form values, scopes, privacy policy section and review answers. You review and submit.</p>
      <label class="field">Product name</label><input id="pName" placeholder="Acme Agent">
      <label class="field">Domain</label><input id="pDomain" placeholder="acme.ai">
      <label class="field">What will your agent do with ${esc(g.name)}?</label><textarea id="pUse" placeholder="Read upcoming events to suggest focus time"></textarea>
      <div style="display:flex;gap:8px;margin-top:18px"><button id="pGo">Start run</button><button class="ghost" id="pCancel">Cancel</button></div>
    </aside>
  `;

  const drawer = el.querySelector("#drawer"), scrim = el.querySelector("#scrim");
  const toggle = (on) => { drawer.classList.toggle("open", on); scrim.classList.toggle("open", on); };
  el.querySelector("#prep").onclick = () => { toggle(true); el.querySelector("#pName").focus(); };
  el.querySelector("#pCancel").onclick = scrim.onclick = () => toggle(false);
  el.querySelector("#pGo").onclick = () => {
    const v = (id) => el.querySelector(id).value.trim();
    const run = createRun(g, v("#pName") || "My product", v("#pDomain") || "example.com", v("#pUse"));
    location.href = "/runs.html#" + run.id;
  };
  el.querySelector("#checks").onclick = async (e) => {
    if (!e.target.matches("[data-rerun]")) return;
    e.target.disabled = true; e.target.textContent = "Running";
    try {
      const r = await fetch("/api/probe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guide: g }) });
      const out = await r.json();
      if (out.guide) { Object.assign(g, out.guide); renderGuide(g, el, managed); return; }
    } catch {}
    e.target.disabled = false; e.target.textContent = "Couldn't run. Retry";
  };
  const flash = (b, t) => { const o = b.textContent; b.textContent = t; setTimeout(() => (b.textContent = o), 1400); };
  el.querySelector("#share").onclick = async (e) => {
    const url = g.source === "agent" && !location.hash ? location.origin + "/guide.html#g=" + (await encodeGuide(g)) : location.href;
    await navigator.clipboard.writeText(url); flash(e.target, "Copied");
  };
  el.querySelector("#md").onclick = async (e) => { await navigator.clipboard.writeText(toMarkdown(g)); flash(e.target, "Copied"); };
  el.querySelector("#json").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(g, null, 2)], { type: "application/json" }));
    a.download = `${g.slug}-oauth-guide.json`; a.click();
  };
}

const KIND = { authorize: "Authorization endpoint", discovery: "Discovery document", register: "Automatic registration", mcp: "MCP server" };
const MARK = { pass: ["ok", "✓"], fail: ["bad", "✕"], info: ["neu", "•"] };
function checksHtml(p) {
  const rerun = `<button class="ghost small" data-rerun>${p ? "Run again" : "Run checks"}</button>`;
  if (!p || !p.checks) return `<div class="chk-foot"><span class="faint">Not run yet. Calls the provider with no account and checks every source link.</span>${rerun}</div>`;
  const live = p.checks.filter((c) => c.kind !== "source"), src = p.checks.filter((c) => c.kind === "source");
  const ok = src.filter((c) => c.result === "pass").length, bad = src.filter((c) => c.result === "fail");
  const row = (c, title) => { const [cls, sym] = MARK[c.result] || MARK.info; return `<div class="chk"><span class="ic ${cls}">${sym}</span><div><b>${esc(title)}</b><span class="sm">${esc(c.text)}</span></div><code>${esc(host(c.target) || "")}</code></div>`; };
  const srcRow = src.length ? row({ result: bad.length ? "fail" : "pass", target: "", text: `${ok} of ${src.length} load${bad.length ? `. Broken: ${bad.map((b) => host(b.target)).join(", ")}, no longer counted as cited` : ""}${src.length - ok - bad.length ? `. ${src.length - ok - bad.length} block automated checks` : ""}.` }, "Source links") : "";
  const when = new Date(p.ran).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return live.map((c) => row(c, KIND[c.kind] || c.kind)).join("") + srcRow + `<div class="chk-foot"><span class="faint">Run ${esc(when)} with no account or credentials</span>${rerun}</div>`;
}

export function toMarkdown(g) {
  const ev = (e) => (e && e.url ? ` (${e.url})` : "");
  return [
    `# ${g.name}: ${g.label}`, "", g.headline, "",
    `- Setup: ${g.setup_time}`, `- Approval: ${g.approval_wait}`, `- Main blocker: ${g.main_blocker}`,
    "", "## Permissions", ...(g.permissions || []).map((p) => `- ${p.need}: \`${p.scopes}\` (${p.label}). ${p.note}${ev(p.evidence)}`),
    "", "## Requirements", ...(g.requirements || []).map((r) => `- ${r.item}: ${r.status.replace("_", " ")}. ${r.note}${ev(r.evidence)}`),
    "", "## Steps", ...(g.steps || []).map((s, i) => `${i + 1}. ${s.title} [${OWNER[s.who] || s.who}]. ${s.detail}${ev(s.evidence)}`),
    "", `Checked ${g.checked}.`,
  ].join("\n");
}
