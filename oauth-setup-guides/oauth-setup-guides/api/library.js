// GET  /api/library        guides other visitors added to the shared library
// POST /api/library {guide} add a generated guide
// Backed by Vercel Blob. Without BLOB_READ_WRITE_TOKEN the client falls back to the browser.

import { put, list } from "@vercel/blob";

const LABELS = ["Instant", "Needs Approval", "Security Review", "Restricted", "Not supported"];
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const configured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

export async function GET() {
  if (!configured()) return json({ enabled: false, guides: [] });
  try {
    const { blobs } = await list({ prefix: "guides/", limit: 60 });
    const guides = await Promise.all(
      blobs.map((b) => fetch(b.url, { cache: "no-store" }).then((r) => r.json()).catch(() => null))
    );
    return json({ enabled: true, guides: guides.filter(Boolean) });
  } catch (err) {
    return json({ enabled: true, guides: [], error: String(err?.message || err) }, 500);
  }
}

export async function POST(request) {
  if (!configured()) return json({ enabled: false, error: "Shared library is not configured" }, 503);
  let guide;
  try { ({ guide } = await request.json()); } catch {}
  const raw = JSON.stringify(guide || {});
  if (!guide || !guide.name || !LABELS.includes(guide.label) || !Array.isArray(guide.steps) || raw.length > 60000) {
    return json({ error: "Not a valid guide" }, 400);
  }
  const slug = String(guide.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "app";
  const clean = { ...guide, slug, source: "agent", added: new Date().toISOString().slice(0, 10) };
  await put(`guides/${slug}.json`, JSON.stringify(clean), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  return json({ ok: true, slug });
}
