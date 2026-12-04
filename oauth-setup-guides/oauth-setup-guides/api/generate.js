// POST /api/generate  { app: "Granola" or "https://granola.ai" }
// Streams SSE events: status, search, fetch, then guide (or error).

import Anthropic from "@anthropic-ai/sdk";
import { probeEndpoints, probeGuide } from "./_probe.js";

const MODEL = "claude-opus-5-5";
const MAX_TURNS = 7;

const evidence = {
  type: "object",
  properties: {
    type: { type: "string", enum: ["cited", "unverified"] },
    url: { type: "string", description: "Source URL, or empty string" },
    quote: { type: "string", description: "Short verbatim quote (under 20 words) from the source, or empty string" },
  },
  required: ["type", "url", "quote"],
};

const LABELS = ["Instant", "Needs Approval", "Security Review", "Restricted", "Not supported"];

const PUBLISH_TOOL = {
  name: "publish_guide",
  description:
    "Publish the finished OAuth setup guide. Call this exactly once, after research is complete.",
  eager_input_streaming: true,
  input_schema: {
    type: "object",
    properties: {
      name: { type: "string" },
      website: { type: "string" },
      label: { type: "string", enum: LABELS },
      headline: { type: "string", description: "One sentence verdict, max 30 words: setup time + approval wait + main blocker" },
      feasibility: { type: "string", description: "Max 20 words. Can a developer connect this app at all, and how? If not, the best alternative." },
      setup_time: { type: "string", description: "Short, e.g. '~15 min' or '1 to 2 hours'" },
      approval_wait: { type: "string", description: "Max 12 words, e.g. 'None' or 'Up to 10 days (Google review)'" },
      setup_minutes: { type: "integer" },
      wait_days_max: { type: "integer", description: "Worst-case provider wait in days. 0 if none. -1 if unknown or not in the developer's control." },
      main_blocker: { type: "string", description: "Max 15 words" },
      permissions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            need: { type: "string", description: "What the developer wants to do, in plain words" },
            scopes: { type: "string" },
            label: { type: "string", enum: LABELS },
            note: { type: "string" },
            evidence,
          },
          required: ["need", "scopes", "label", "note", "evidence"],
        },
      },
      requirements: {
        type: "array",
        items: {
          type: "object",
          properties: {
            item: { type: "string" },
            status: { type: "string", enum: ["required", "not_required", "depends"] },
            note: { type: "string" },
            evidence,
          },
          required: ["item", "status", "note", "evidence"],
        },
      },
      steps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            detail: { type: "string" },
            who: { type: "string", enum: ["agent", "human", "agent_then_human", "wait"] },
            evidence,
          },
          required: ["title", "detail", "who", "evidence"],
        },
      },
      gotchas: {
        type: "array",
        items: {
          type: "object",
          properties: { text: { type: "string" }, evidence },
          required: ["text", "evidence"],
        },
      },
      agent_can: { type: "array", items: { type: "string" } },
      human_must: { type: "array", items: { type: "string" } },
      uncertain: { type: "array", items: { type: "string" } },
      suggested_scopes: { type: "string", description: "Narrowest scope string for a typical AI agent, space separated, or empty" },
    },
    required: [
      "name", "website", "label", "headline", "feasibility", "setup_time", "approval_wait",
      "setup_minutes", "wait_days_max", "main_blocker", "permissions", "requirements", "steps",
      "gotchas", "agent_can", "human_must", "uncertain", "suggested_scopes",
    ],
  },
};

const TEST_TOOL = {
  name: "test_oauth",
  description:
    "Run live checks against the provider with no account: calls the authorization endpoint with a fake client ID, looks for a discovery document, and if the provider or its MCP server supports dynamic client registration, actually registers a test app. Returns what happened.",
  input_schema: {
    type: "object",
    properties: {
      authorize_url: { type: "string", description: "The provider's OAuth authorization endpoint, e.g. https://example.com/oauth/authorize. Empty string if none." },
      mcp_url: { type: "string", description: "The provider's remote MCP server URL if it has one, else empty string." },
    },
    required: ["authorize_url", "mcp_url"],
  },
};

const SYSTEM = `You research how a developer registers their OWN OAuth app with a provider so their AI agent's users can connect accounts. You write a practical guide another developer can follow without help.

Context: the developer registers an OAuth app once (client ID, secret, redirect URL, scopes, sometimes provider review). After that each end user just clicks "Allow". Your guide covers that one-time setup.

Research process:
1. Find the provider's official developer docs: OAuth / authorization page, app registration page, scopes list, and any app review, verification, marketplace or partner program pages.
2. Prefer the provider's own domains (docs, developer, help, support). Third-party blogs are only hints; anything from them is "unverified".
3. Check how recent pages are when you can. Note conflicts.
4. If there is no public OAuth, say so clearly, check for partner/enterprise programs, and give the best alternative (API keys, partner program, export, on-device SDK). Use label "No OAuth" or "Gated".
Then call test_oauth once with the authorization endpoint you found (and the MCP server URL if the app has one). It really tries the provider from outside. Let the result shape the guide: if it registered a test app automatically, say an agent can do the registration step itself and mark that step "agent"; if the endpoint rejected an unknown client, that confirms a registered app is needed; if it failed, say so in "uncertain". Mention what the test showed in the relevant step's detail as "Live check: ...".
Be fast: about 2-4 searches and 2-5 page fetches, then publish. A developer is watching live, so aim to finish within a minute.

Labels. Classify by WHO must approve the developer before real users can connect, not by how long the form takes:
- Instant: no one at the provider approves anything. Self-serve registration, production-ready immediately.
- Needs Approval: a person or process at the provider must approve the app (verification, app review, marketplace listing) before public launch, beyond a test-user cap, or to get full rate limits.
- Security Review: approval plus a mandatory security assessment or audit (often third-party, often recurring).
- Restricted: access only through a partner program, invitation or business agreement; the outcome is not in the developer's control.
- Not supported: no OAuth for third-party developers at all. Give the best alternative.
Pick the overall label for what a typical AI agent needs.

Difficulty depends on permissions: list permission tiers from narrowest to broadest, each with its own label, so the developer sees the cost of each choice.

Evidence rules (critical, the reader relies on them):
- "cited": supported by a page you actually fetched or a search result from the provider's own domain. Include the URL and a short verbatim quote when you have one.
- "unverified": your inference, general knowledge, third-party sources, or anything you could not confirm. Use url "" if none.
- Never mark evidence as tested. The test_oauth results are shown to the reader separately.
- Time estimates are usually unverified unless the provider publishes them. Say so.
- Put every open question in "uncertain".

Agent vs human: steps an agent can do (research, prepare form values, draft privacy policy text, scope justifications, demo scripts, code) vs steps a human must do (log in, accept terms, verify domain or business, legal approval, payment, recording videos, waiting). Use "agent_then_human" when the agent drafts and a human submits or approves. Use "wait" for provider review time.

When done, call publish_guide exactly once. Plain, short sentences: the top fields are read in two seconds, so respect the word limits. Details go in steps, notes and gotchas. No em dashes.`;

function sse(controller, obj) {
  controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(obj)}\n\n`));
}

// search calls can arrive whole (when made from inside code execution) or as streamed JSON
function report(controller, name, input) {
  if (name === "web_search" && input.query) { sse(controller, { type: "search", query: input.query }); return true; }
  if (name === "web_fetch" && input.url) { sse(controller, { type: "fetch", url: input.url }); return true; }
  if (name === "code_execution") { sse(controller, { type: "status", text: "Filtering search results" }); return true; }
  return false;
}

function normalize(input, endpoints) {
  const arr = (v) => (Array.isArray(v) ? v : []);
  const ev = (e) => ({
    type: e && e.type === "cited" && e.url ? "cited" : "unverified",
    url: (e && e.url) || "",
    quote: (e && e.quote) || "",
  });
  const g = input || {};
  return {
    slug: String(g.name || "app").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    name: g.name || "Unknown app",
    website: g.website || "",
    label: LABELS.includes(g.label) ? g.label : "Needs Approval",
    headline: g.headline || "",
    feasibility: g.feasibility || "",
    setup_time: g.setup_time || "",
    approval_wait: g.approval_wait || "",
    setup_minutes: Number.isFinite(g.setup_minutes) ? g.setup_minutes : 30,
    wait_days_max: Number.isFinite(g.wait_days_max) && g.wait_days_max >= 0 ? g.wait_days_max : null,
    main_blocker: g.main_blocker || "",
    permissions: arr(g.permissions).map((p) => ({ ...p, evidence: ev(p.evidence) })),
    requirements: arr(g.requirements).map((r) => ({ ...r, evidence: ev(r.evidence) })),
    steps: arr(g.steps).map((s) => ({ ...s, evidence: ev(s.evidence) })),
    gotchas: arr(g.gotchas).map((x) => ({ text: x.text || String(x), evidence: ev(x.evidence) })),
    agent_can: arr(g.agent_can),
    human_must: arr(g.human_must),
    uncertain: arr(g.uncertain),
    prep: { scopes: g.suggested_scopes || "", review_answer: "" },
    endpoints: endpoints || {},
    checked: new Date().toISOString().slice(0, 10),
    source: "agent",
  };
}

export async function POST(request) {
  let app = "";
  try {
    const body = await request.json();
    app = String(body.app || "").trim().slice(0, 200);
  } catch {}
  if (!app) {
    return new Response(JSON.stringify({ error: "Send { app: 'name or URL' }" }), { status: 400 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return new Response(JSON.stringify({ error: "Server is missing ANTHROPIC_API_KEY" }), { status: 500 });
  }

  const client = new Anthropic();
  const stream = new ReadableStream({
    async start(controller) {
      const messages = [
        {
          role: "user",
          content: `Research the OAuth app setup for: ${app}\n\nToday's date is ${new Date().toISOString().slice(0, 10)}. Then call publish_guide.`,
        },
      ];
      sse(controller, { type: "status", text: `Starting research on ${app}` });
      let endpoints = {};
      const liveChecks = [];
      // comment lines keep proxies from closing the stream while the model is thinking
      const ping = setInterval(() => controller.enqueue(new TextEncoder().encode(": ping\n\n")), 8000);

      try {
        for (let turn = 0; turn < MAX_TURNS; turn++) {
          const blocks = {};
          const s = client.beta.messages.stream({
            model: MODEL,
            max_tokens: 32000,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            output_config: { effort: "low" },
            system: SYSTEM,
            tools: [
              { type: "web_search_20260209", name: "web_search", max_uses: 4 },
              { type: "web_fetch_20260209", name: "web_fetch", max_uses: 5 },
              TEST_TOOL,
              PUBLISH_TOOL,
            ],
            messages,
          });

          for await (const event of s) {
            if (event.type === "content_block_start") {
              const b = event.content_block;
              if (b.type === "server_tool_use" || b.type === "tool_use") {
                const input = b.input && typeof b.input === "object" ? b.input : {};
                const sent = report(controller, b.name, input);
                blocks[event.index] = { name: b.name, json: "", sent };
                if (b.name === "publish_guide") sse(controller, { type: "status", text: "Writing the guide" });
                if (b.name === "test_oauth") sse(controller, { type: "status", text: "Testing the provider live" });
              } else if (b.type === "web_fetch_tool_result" && b.content && b.content.url) {
                sse(controller, { type: "fetch", url: b.content.url });
              }
            } else if (event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
              if (blocks[event.index]) blocks[event.index].json += event.delta.partial_json;
            } else if (event.type === "content_block_stop" && blocks[event.index]) {
              const { name, json, sent } = blocks[event.index];
              if (!sent && json) {
                let input = {};
                try { input = JSON.parse(json); } catch {}
                report(controller, name, input);
              }
            }
          }

          const msg = await s.finalMessage();
          if (msg.stop_reason === "refusal") {
            sse(controller, { type: "error", message: "The model declined this request." });
            break;
          }
          const publish = msg.content.find((b) => b.type === "tool_use" && b.name === "publish_guide");
          if (publish) {
            let input = publish.input;
            if (typeof input === "string") { try { input = JSON.parse(input); } catch { input = null; } }
            if (input && input.name && input.label) {
              const guide = normalize(input, endpoints);
              sse(controller, { type: "status", text: "Checking every source link" });
              await probeGuide(guide, liveChecks);
              sse(controller, { type: "guide", guide });
              break;
            }
          }
          if (msg.stop_reason === "max_tokens" && publish) {
            sse(controller, { type: "error", message: "The guide was cut off. Please try again." });
            break;
          }
          messages.push({ role: "assistant", content: msg.content });
          if (msg.stop_reason === "pause_turn") continue; // search loop hit its limit, keep going
          const tests = msg.content.filter((b) => b.type === "tool_use" && b.name === "test_oauth");
          if (tests.length && !publish) {
            const results = [];
            for (const t of tests) {
              endpoints = { authorize_url: t.input.authorize_url || "", mcp_url: t.input.mcp_url || "" };
              if (endpoints.mcp_url) sse(controller, { type: "status", text: "Trying automatic registration" });
              const checks = await probeEndpoints(endpoints);
              liveChecks.push(...checks);
              for (const c of checks) sse(controller, { type: "status", text: "Live check: " + c.text.split(/\.\s/)[0] });
              results.push({ type: "tool_result", tool_use_id: t.id, content: JSON.stringify(checks.length ? checks : [{ result: "info", text: "Nothing to test: no endpoint given." }]) });
            }
            messages.push({ role: "user", content: results });
            continue;
          }
          if (publish) {
            messages.push({
              role: "user",
              content: [{ type: "tool_result", tool_use_id: publish.id, is_error: true, content: "Invalid or incomplete input. Call publish_guide again with every required field." }],
            });
          } else {
            messages.push({ role: "user", content: "Research is enough. Call publish_guide now with what you found, marking gaps as unverified." });
          }
          if (turn === MAX_TURNS - 1) sse(controller, { type: "error", message: "The agent ran out of turns. Please try again." });
        }
      } catch (err) {
        const message = err instanceof Anthropic.APIError ? `API error ${err.status}: ${err.message}` : String(err && err.message ? err.message : err);
        sse(controller, { type: "error", message });
      } finally {
        clearInterval(ping);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
