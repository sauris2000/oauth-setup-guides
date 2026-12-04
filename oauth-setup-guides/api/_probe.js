// Live checks against a provider, run without any account or credentials.
// Shared by the research agent (as a tool) and POST /api/probe.
//
// What it can actually try from outside:
//   - hit the authorization endpoint with a made-up client ID and read the reply
//   - look for a discovery document and a self-registration endpoint
//   - for MCP servers, register a client through dynamic client registration
//   - check every cited source still loads

const UA = "Mozilla/5.0 (compatible; OAuthSetupGuides/1.0; +https://github.com/sauris2000/oauth-setup-guides)";
const FAKE = "oauth-guides-probe";
const CALLBACK = "http://localhost:3000/callback";

// only public https hosts, so nobody can point the server at internal addresses
function safe(u) {
  try {
    const url = new URL(u);
    const h = url.hostname;
    if (url.protocol !== "https:") return null;
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return null;
    if (/^[\d.]+$/.test(h) || h.includes(":")) return null;
    return url;
  } catch { return null; }
}

async function get(url, opts = {}) {
  return fetch(url, { headers: { "user-agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(9000), ...opts });
}

async function json(url) {
  try {
    const r = await get(url, { headers: { accept: "application/json" } });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

// dynamic client registration (RFC 7591): the one setup step an agent can complete on its own.
// Public client (no secret), so nothing sensitive comes back.
export async function registerClient(regUrl, clientName, redirectUri) {
  const reg = safe(regUrl);
  if (!reg) return { ok: false, error: "Not a usable registration URL" };
  const t0 = Date.now();
  try {
    const r = await get(reg, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        client_name: clientName,
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    });
    const body = await r.json().catch(() => null);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if ((r.status === 200 || r.status === 201) && body && body.client_id) return { ok: true, client_id: body.client_id, secs };
    return { ok: false, error: `Registration refused (${r.status})` };
  } catch {
    return { ok: false, error: "Registration endpoint did not respond" };
  }
}

async function tryRegister(regUrl) {
  const reg = safe(regUrl);
  if (!reg) return null;
  const target = reg.origin + reg.pathname;
  const r = await registerClient(regUrl, "OAuth Setup Guides check", CALLBACK);
  return r.ok
    ? { kind: "register", target, result: "pass", text: `Registered a test app automatically in ${r.secs}s, with no account or console. An agent can do this step end to end.` }
    : { kind: "register", target, result: "fail", text: `${r.error}. It may need an initial access token.` };
}

export async function checkAuthorize(authorizeUrl) {
  const url = safe(authorizeUrl);
  if (!url) return { kind: "authorize", target: String(authorizeUrl || ""), result: "fail", text: "No usable authorization URL to test." };
  url.searchParams.set("client_id", FAKE);
  url.searchParams.set("redirect_uri", CALLBACK);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", "probe");
  const target = url.origin + url.pathname;
  try {
    const r = await get(url, { redirect: "manual" });
    const loc = r.headers.get("location") || "";
    const body = r.status === 200 || r.status >= 400 ? (await r.text()).slice(0, 200000) : "";
    const said = (loc + " " + body).replace(/<script[\s\S]*?<\/script>/gi, " ");
    if (/invalid_client|client[_ ]?id[^.]{0,30}invalid|client was not found|authError|unknown client|invalid client/i.test(said)) {
      return { kind: "authorize", target, result: "pass", text: "Endpoint is live and rejects an unregistered app, so you do need your own client ID." };
    }
    if (/login|signin|sign_in/i.test(loc)) {
      return { kind: "authorize", target, result: "info", text: "Endpoint is live. It asks the user to sign in before checking the app, so the client check happens after login." };
    }
    if (r.status === 404 || r.status === 410) {
      return { kind: "authorize", target, result: "fail", text: `Returned ${r.status}. This may not be the right authorization URL.` };
    }
    return { kind: "authorize", target, result: "info", text: `Endpoint responded (${r.status}), but the reply needs a browser to read.` };
  } catch (e) {
    return { kind: "authorize", target, result: "fail", text: "Could not reach the authorization endpoint." };
  }
}

export async function checkDiscovery(authorizeUrl) {
  const url = safe(authorizeUrl);
  if (!url) return [];
  const first = url.pathname.split("/").filter(Boolean)[0];
  const bases = [url.origin, first ? `${url.origin}/${first}` : null].filter(Boolean);
  for (const base of bases) {
    for (const p of ["/.well-known/openid-configuration", "/.well-known/oauth-authorization-server"]) {
      const doc = await json(base + p);
      if (doc && (doc.issuer || doc.authorization_endpoint)) {
        const scopes = Array.isArray(doc.scopes_supported) ? doc.scopes_supported.slice(0, 12).join(" ") : "";
        if (!doc.registration_endpoint) return [{ kind: "discovery", target: base + p, result: "pass", text: `Publishes a discovery document with no self-registration endpoint, so the app must be registered by hand.${scopes ? " Listed scopes: " + scopes + "." : ""}` }];
        return [
          { kind: "discovery", target: base + p, result: "pass", text: `Publishes a discovery document that advertises self-registration.${scopes ? " Listed scopes: " + scopes + "." : ""}` },
          await tryRegister(doc.registration_endpoint),
        ].filter(Boolean);
      }
    }
  }
  return [{ kind: "discovery", target: url.origin, result: "info", text: "No discovery document found. Normal for plain OAuth 2.0 providers." }];
}

export async function checkMcp(mcpUrl) {
  const url = safe(mcpUrl);
  if (!url) return [];
  // the MCP server says which authorization server it trusts, that server says where to register
  const pr = await json(url.origin + "/.well-known/oauth-protected-resource");
  const asBase = (pr && Array.isArray(pr.authorization_servers) && pr.authorization_servers[0]) || url.origin;
  const as = (safe(asBase) && (await json(asBase.replace(/\/$/, "") + "/.well-known/oauth-authorization-server"))) || (await json(url.origin + "/.well-known/oauth-authorization-server"));
  if (!as) return [{ kind: "mcp", target: url.origin, result: "fail", text: "No MCP authorization metadata found at this address." }];
  if (!safe(as.registration_endpoint)) return [{ kind: "mcp", target: url.origin, result: "info", text: "MCP server found, but it does not offer self-registration. A client must be registered by hand." }];
  return [
    { kind: "mcp", target: url.origin, result: "pass", text: "MCP server publishes authorization metadata with self-registration." },
    await tryRegister(as.registration_endpoint),
  ].filter(Boolean);
}

export async function checkSource(u) {
  const url = safe(u);
  if (!url) return { kind: "source", target: String(u), result: "info", text: "Not checked" };
  try {
    const r = await get(url, { redirect: "follow" });
    r.body?.cancel?.();
    if (r.ok) return { kind: "source", target: u, result: "pass", text: "Loads" };
    if (r.status === 404 || r.status === 410) return { kind: "source", target: u, result: "fail", text: `Broken link (${r.status})` };
    return { kind: "source", target: u, result: "info", text: `Site blocks automated checks (${r.status})` };
  } catch {
    return { kind: "source", target: u, result: "info", text: "Could not reach" };
  }
}

// endpoint checks only: what the research agent calls mid-research
export async function probeEndpoints({ authorize_url, mcp_url }) {
  const jobs = [];
  if (authorize_url) jobs.push(checkAuthorize(authorize_url), checkDiscovery(authorize_url));
  if (mcp_url) jobs.push(checkMcp(mcp_url));
  return (await Promise.all(jobs)).flat().filter(Boolean);
}

const urlsOf = (g) => {
  const out = new Set();
  for (const k of ["permissions", "requirements", "steps", "gotchas"]) for (const x of g[k] || []) if (x.evidence && x.evidence.url) out.add(x.evidence.url);
  return [...out].slice(0, 15);
};

// full run for a finished guide; broken sources stop counting as citations
export async function probeGuide(g, endpointChecks) {
  const endpoints = endpointChecks || (await probeEndpoints(g.endpoints || {}));
  const sources = await Promise.all(urlsOf(g).map(checkSource));
  const broken = new Set(sources.filter((s) => s.result === "fail").map((s) => s.target));
  for (const k of ["permissions", "requirements", "steps", "gotchas"]) {
    for (const x of g[k] || []) {
      if (x.evidence && broken.has(x.evidence.url)) x.evidence = { ...x.evidence, type: "unverified", broken: true };
    }
  }
  g.probe = { ran: new Date().toISOString(), checks: [...endpoints, ...sources] };
  return g;
}
