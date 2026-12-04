// POST /api/register  { registration_endpoint, client_name, redirect_uri }
// Registers the developer's app for real, where the provider allows self-registration.

import { registerClient } from "./_probe.js";

export async function POST(request) {
  let b = {};
  try { b = await request.json(); } catch {}
  const name = String(b.client_name || "").trim().slice(0, 80);
  const redirect = String(b.redirect_uri || "").trim().slice(0, 300);
  if (!b.registration_endpoint || !name || !/^https?:\/\//.test(redirect)) {
    return Response.json({ ok: false, error: "Send { registration_endpoint, client_name, redirect_uri }" }, { status: 400 });
  }
  return Response.json(await registerClient(b.registration_endpoint, name, redirect));
}
