// POST /api/probe  { guide }  ->  the same guide with fresh live checks attached

import { probeGuide } from "./_probe.js";

export async function POST(request) {
  let guide;
  try { guide = (await request.json()).guide; } catch {}
  if (!guide || !Array.isArray(guide.steps)) {
    return Response.json({ error: "Send { guide }" }, { status: 400 });
  }
  if (JSON.stringify(guide).length > 60000) return Response.json({ error: "Guide too large" }, { status: 413 });
  return Response.json({ guide: await probeGuide(guide) });
}
