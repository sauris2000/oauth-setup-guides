export const LABEL_CLASS = { "Ready": "l-ready", "Review": "l-review", "Heavy review": "l-heavy", "Gated": "l-gated", "No OAuth": "l-none" };
export const LABEL_HELP = {
  "Ready": "Minutes of self-serve setup, no provider review.",
  "Review": "Quick setup, but a provider review before going public or at scale.",
  "Heavy review": "Verification, documents, maybe a paid security assessment. Weeks or more.",
  "Gated": "Needs acceptance into a partner program. Not in your control.",
  "No OAuth": "No public OAuth for third-party developers.",
};
const WHO = {
  agent: "Agent can do",
  human: "You do this",
  agent_then_human: "Agent drafts, you approve",
  wait: "Waiting on provider",
};

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");

export async function loadLibrary() {
  const r = await fetch("/data/guides.json");
  return r.json();
}
export async function loadManaged() {
  try { const r = await fetch("/data/composio-managed.json"); return (await r.json()).names.map((n) => n.toLowerCase()); } catch { return []; }
}

// guides are deflated into the URL hash so links work without a database
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export async function encodeGuide(g) {
  const stream = new Blob([JSON.stringify(g)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(out).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function decodeGuide(s) {
  const stream = new Blob([unb64url(s)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(stream).text());
}

export function savedGuides() {
  try { return JSON.parse(localStorage.getItem("generatedGuides") || "{}"); } catch { return {}; }
}
export function saveGuide(g, code) {
  const all = savedGuides();
  all[g.slug] = { name: g.name, label: g.label, headline: g.headline, setup_minutes: g.setup_minutes, wait_days_max: g.wait_days_max, setup_time: g.setup_time, approval_wait: g.approval_wait, code };
  localStorage.setItem("generatedGuides", JSON.stringify(all));
}

export const badge = (label) => `<span class="badge ${LABEL_CLASS[label] || "l-none"}" title="${esc(LABEL_HELP[label] || "")}">${esc(label)}</span>`;

export function evChip(ev) {
  if (!ev) return "";
  const t = ev.type || "unverified";
  const text = t === "tested" ? "Tested" : t === "cited" ? "Cited" : "Unverified";
  const url = safeUrl(ev.url);
  const tip = esc(ev.quote || (url ? url : "No source confirmed"));
  return url
    ? `<a class="ev ev-${t}" href="${esc(url)}" target="_blank" rel="noopener" title="${tip}">${text} ↗</a>`
    : `<span class="ev ev-${t}" title="${tip}">${text}</span>`;
}
const quote = (ev) => (ev && ev.quote ? `<span class="quote">"${esc(ev.quote)}"</span>` : "");

function evidenceCounts(g) {
  const all = [...(g.permissions || []), ...(g.requirements || []), ...(g.steps || []), ...(g.gotchas || [])].map((x) => x.evidence?.type || "unverified");
  return { tested: all.filter((t) => t === "tested").length, cited: all.filter((t) => t === "cited").length, unverified: all.filter((t) => t === "unverified").length, total: all.length };
}

export function renderGuide(g, el, managed) {
  const isManaged = managed.includes((g.name || "").toLowerCase());
  const c = evidenceCounts(g);
  const statusText = { required: "Required", not_required: "Not required", depends: "Depends" };
  el.innerHTML = `
    <div class="meta">${g.source === "agent" ? "Generated live by the research agent" : "Library guide"} · checked ${esc(g.checked)}${safeUrl(g.website) ? ` · <a href="${esc(g.website)}" target="_blank" rel="noopener">${esc(g.website)}</a>` : ""}</div>
    <h1>${esc(g.name)} ${badge(g.label)}</h1>
    <p class="lede">${esc(g.headline)}</p>

    <div class="verdict">
      <div class="card"><div class="k">Can I connect?</div><div class="v">${esc(g.feasibility)}</div></div>
      <div class="card"><div class="k">Your setup time</div><div class="v">${esc(g.setup_time)}</div></div>
      <div class="card"><div class="k">Provider wait</div><div class="v">${esc(g.approval_wait)}</div></div>
      <div class="card"><div class="k">Main blocker</div><div class="v">${esc(g.main_blocker)}</div></div>
    </div>

    <div class="note">${isManaged
      ? `<b>Composio has a managed OAuth app for ${esc(g.name)}.</b> You can launch now with Composio's app and switch to your own (your brand on the consent screen, your own rate limits) once this setup is done.`
      : `<b>Not in Composio's managed list.</b> Composio can't lend you an app here, so whatever this guide describes is on your critical path.`}</div>

    <div class="sharebar">
      <button id="copyLink" class="secondary">Copy share link</button>
      <button id="copyMd" class="secondary">Copy as Markdown</button>
      <button id="dlJson" class="secondary">Download JSON (for agents)</button>
    </div>

    <h2>What do you need to do in ${esc(g.name)}?</h2>
    <p class="meta">Difficulty depends on the permissions you ask for. Pick the narrowest row that fits.</p>
    <table><tr><th>You want to</th><th>Scopes</th><th>Difficulty</th><th>Note</th></tr>
      ${(g.permissions || []).map((p) => `<tr><td>${esc(p.need)}</td><td><code>${esc(p.scopes)}</code></td><td>${badge(p.label)}</td><td>${esc(p.note)} ${evChip(p.evidence)}${quote(p.evidence)}</td></tr>`).join("")}
    </table>

    <h2>Requirements</h2>
    <table><tr><th>Item</th><th>Status</th><th>Detail</th></tr>
      ${(g.requirements || []).map((r) => `<tr><td>${esc(r.item)}</td><td class="status-${esc(r.status)}">${statusText[r.status] || esc(r.status)}</td><td>${esc(r.note)} ${evChip(r.evidence)}${quote(r.evidence)}</td></tr>`).join("")}
    </table>

    <h2>Steps</h2>
    <ol class="steps">
      ${(g.steps || []).map((s) => `<li><b>${esc(s.title)}</b><span class="who who-${esc(s.who)}">${WHO[s.who] || esc(s.who)}</span> ${evChip(s.evidence)}<div class="meta" style="color:#444;margin-top:4px">${esc(s.detail)}</div>${quote(s.evidence)}</li>`).join("")}
    </ol>

    <h2>What the agent does vs what you do</h2>
    <div class="two">
      <div class="card"><h3>Agent can do</h3><ul>${(g.agent_can || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
      <div class="card"><h3>You must do</h3><ul>${(g.human_must || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
    </div>

    <h2>Gotchas</h2>
    <ul>${(g.gotchas || []).map((x) => `<li style="margin-bottom:8px">${esc(x.text)} ${evChip(x.evidence)}${quote(x.evidence)}</li>`).join("")}</ul>

    <h2>Prep pack</h2>
    <div class="card prep">
      <p class="meta" style="margin:0">The agent prepares the values you paste into ${esc(g.name)}'s form. You log in and submit. These are drafts: a human must review them.</p>
      <div class="two">
        <div><label>Your product name</label><input id="pName" value="Acme Agent"></div>
        <div><label>Your domain</label><input id="pDomain" value="acme.ai"></div>
      </div>
      <div id="prepOut"></div>
    </div>

    <h2>What we're not sure about</h2>
    <ul>${(g.uncertain || []).map((x) => `<li>${esc(x)}</li>`).join("") || "<li>Nothing flagged.</li>"}</ul>
    <p class="meta">Evidence in this guide: ${c.tested} tested · ${c.cited} cited from provider docs · ${c.unverified} unverified, out of ${c.total} claims. Hover a chip to see the quote.</p>
  `;

  const renderPrep = () => {
    const name = el.querySelector("#pName").value || "Your product";
    const domain = (el.querySelector("#pDomain").value || "example.com").replace(/^https?:\/\//, "").replace(/\/$/, "");
    const p = g.prep || {};
    el.querySelector("#prepOut").innerHTML = `
      <label>App name</label><div class="out">${esc(name)}</div>
      <label>Homepage URL</label><div class="out">https://${esc(domain)}</div>
      <label>Redirect / callback URL</label><div class="out">https://${esc(domain)}/oauth/callback/${esc(g.slug)}</div>
      <label>Privacy policy URL (must live on the same domain)</label><div class="out">https://${esc(domain)}/privacy</div>
      ${p.scopes ? `<label>Suggested narrowest scopes</label><div class="out">${esc(p.scopes)}</div>` : ""}
      ${p.review_answer ? `<label>Draft answer for the review form (edit before submitting)</label><div class="out">${esc(p.review_answer.replace(/Our app/g, name))}</div>` : ""}
    `;
  };
  el.querySelector("#pName").addEventListener("input", renderPrep);
  el.querySelector("#pDomain").addEventListener("input", renderPrep);
  renderPrep();

  el.querySelector("#copyLink").onclick = async (e) => { await navigator.clipboard.writeText(location.href); e.target.textContent = "Link copied"; };
  el.querySelector("#copyMd").onclick = async (e) => { await navigator.clipboard.writeText(toMarkdown(g)); e.target.textContent = "Markdown copied"; };
  el.querySelector("#dlJson").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(g, null, 2)], { type: "application/json" }));
    a.download = `${g.slug}-oauth-guide.json`;
    a.click();
  };
}

export function toMarkdown(g) {
  const ev = (e) => (e ? ` [${e.type}${e.url ? `: ${e.url}` : ""}]` : "");
  return [
    `# ${g.name} OAuth setup guide: ${g.label}`,
    "", g.headline, "",
    `- Can I connect? ${g.feasibility}`,
    `- Setup time: ${g.setup_time}`,
    `- Provider wait: ${g.approval_wait}`,
    `- Main blocker: ${g.main_blocker}`,
    "", "## Permissions",
    ...(g.permissions || []).map((p) => `- ${p.need}: \`${p.scopes}\` (${p.label}). ${p.note}${ev(p.evidence)}`),
    "", "## Requirements",
    ...(g.requirements || []).map((r) => `- ${r.item}: ${r.status}. ${r.note}${ev(r.evidence)}`),
    "", "## Steps",
    ...(g.steps || []).map((s, i) => `${i + 1}. ${s.title} (${WHO[s.who] || s.who}). ${s.detail}${ev(s.evidence)}`),
    "", "## Agent can do", ...(g.agent_can || []).map((x) => `- ${x}`),
    "", "## You must do", ...(g.human_must || []).map((x) => `- ${x}`),
    "", "## Gotchas", ...(g.gotchas || []).map((x) => `- ${x.text}${ev(x.evidence)}`),
    "", "## Uncertain", ...(g.uncertain || []).map((x) => `- ${x}`),
    "", `Checked ${g.checked}.`,
  ].join("\n");
}
