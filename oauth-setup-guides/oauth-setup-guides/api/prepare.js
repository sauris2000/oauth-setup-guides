// POST /api/prepare  { guide, product, domain, useCase }
// Drafts everything the developer pastes into the provider's console.
// Streams SSE: status, then pack (or error).

import Anthropic from "@anthropic-ai/sdk";

const str = { type: "string" };
const PACK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["form_fields", "scopes", "privacy_policy", "review_answer", "demo_script", "next_steps"],
  properties: {
    form_fields: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["field", "value"], properties: { field: str, value: str } },
    },
    scopes: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["scope", "why"], properties: { scope: str, why: str } },
    },
    privacy_policy: str,
    review_answer: str,
    demo_script: str,
    next_steps: { type: "array", items: str },
  },
};

const SYSTEM = `You prepare a developer's OAuth app registration for a specific provider, using the guide you are given.

Produce:
- form_fields: every field the provider's registration form asks for, with the exact value to paste. Use the product's domain for URLs; the callback is https://<domain>/oauth/callback/<provider-slug>.
- scopes: the narrowest scopes that cover the stated use case, each with a one-line reason. Prefer scopes that avoid review when the use case allows.
- privacy_policy: a short privacy policy section (markdown, under 180 words) covering what data from this provider is accessed, why, storage, sharing and deletion. Factual, no legal boilerplate beyond that.
- review_answer: the justification text for the provider's review form, under 120 words. Empty string if the provider has no review for these scopes.
- demo_script: a numbered shot list for the review demo video, under 120 words. Empty string if no video is required.
- next_steps: the actions only the human can take, in order, each under 15 words.

Only use facts from the guide. Write plainly. No em dashes. This is a draft the developer will review.`;

const sse = (c, obj) => c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(obj)}\n\n`));

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  const { guide, product = "", domain = "", useCase = "" } = body;
  if (!guide || !guide.name) return new Response(JSON.stringify({ error: "Missing guide" }), { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return new Response(JSON.stringify({ error: "Server is missing ANTHROPIC_API_KEY" }), { status: 500 });

  const brief = {
    provider: guide.name,
    slug: guide.slug,
    label: guide.label,
    permissions: guide.permissions,
    requirements: guide.requirements,
    steps: (guide.steps || []).map(({ title, detail, who }) => ({ title, detail, who })),
  };
  const client = new Anthropic();

  const stream = new ReadableStream({
    async start(controller) {
      const ping = setInterval(() => controller.enqueue(new TextEncoder().encode(": ping\n\n")), 8000);
      sse(controller, { type: "status", text: "Choosing scopes" });
      try {
        const s = client.beta.messages.stream({
          model: "claude-opus-5-5",
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          max_tokens: 16000,
          output_config: { effort: "low", format: { type: "json_schema", schema: PACK_SCHEMA } },
          system: SYSTEM,
          messages: [{
            role: "user",
            content: `Product: ${String(product).slice(0, 100)}\nDomain: ${String(domain).slice(0, 100)}\nWhat the agent does with ${guide.name}: ${String(useCase).slice(0, 500)}\n\nGuide:\n${JSON.stringify(brief).slice(0, 30000)}`,
          }],
        });
        let chars = 0, stage = 0;
        const stages = ["Filling in the registration form", "Drafting the privacy policy section", "Writing the review answer", "Listing your next steps"];
        s.on("text", (t) => {
          chars += t.length;
          const next = Math.min(stages.length - 1, Math.floor(chars / 900));
          if (next >= stage) { sse(controller, { type: "status", text: stages[next] }); stage = next + 1; }
        });
        const msg = await s.finalMessage();
        if (msg.stop_reason === "refusal") throw new Error("The model declined this request.");
        const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
        sse(controller, { type: "pack", pack: JSON.parse(text) });
      } catch (err) {
        const message = err instanceof Anthropic.APIError ? `API error ${err.status}` : String(err?.message || err);
        sse(controller, { type: "error", message });
      } finally {
        clearInterval(ping);
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" } });
}
