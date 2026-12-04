# OAuth Setup Guides

If your agent's users need to connect an app, you first have to register your own OAuth app with that provider. For GitHub that's five minutes. For Gmail it can mean a security assessment and weeks of waiting. For a lot of LinkedIn's API it means a partner program you might never get into. Most developers find out which one they're dealing with halfway through.

This is a small site that tells you up front. There's a library of six guides I checked against provider docs, and a search box where an agent researches any other app and writes a guide in the same format.

Live: _add Vercel link_

I built this with Claude Code doing most of the coding. The scope, the guide format and the calls on evidence are mine.

## What's here

- Six library guides: GitHub, Todoist, Slack, Google Calendar, Gmail, LinkedIn. I picked them to cover the full range, from no review at all to partner-gated.
- Live generation: type a name or URL and watch the agent search and read the provider's docs. You get a guide with a link you can share.
- A setup plan: pick the apps you need and it orders them so the longest provider wait starts first.
- An evidence page: what I checked, what turned out to be wrong in my own assumptions, and what I couldn't confirm.

## How I thought about it

Composio already lends its own OAuth apps for 139 toolkits, and lists 548 where you have to bring your own. Even with a managed app, most teams eventually want their own (their name on the consent screen, their own scopes, their own rate limits). So nearly everyone ends up doing this setup at some point. The form itself is rarely the hard part. What hurts is not knowing whether you're looking at an afternoon, a month, or a dead end.

That shaped most of the decisions:

**Lead with whether you can connect at all.** I sketched a realistic agent, a to-do app that wanted Notion, Google Calendar, Apple Health, Calm and Substack, and found that several of those have no public OAuth. So every guide opens with four things: can you connect, how long your setup takes, how long the provider makes you wait, and what's most likely to block you. Setup time and provider wait are kept apart because they're different problems.

**Labels instead of a difficulty score.** Ready, Review, Heavy review, Gated, No OAuth. I kept Gated separate from hard on purpose. Hard means more work. Gated means the outcome isn't up to you.

**Difficulty depends on what you ask for.** Sending email through Gmail is a light review. Reading even the subject lines needs a yearly third-party security assessment. So each guide breaks permissions into tiers with their own label. The developer still picks; the guide just shows what each choice costs.

**Say how you know each thing.** Every claim is marked Tested (someone actually did it), Cited (the provider's own docs, linked, usually with a quote) or Unverified. I didn't count "the model gave the same answer five times" as verification, because five runs reading the same stale blog post would agree and still be wrong. The live agent can only mark something Cited if it has a source URL, and it can never mark anything Tested.

**Be clear about who does what.** Each step says whether the agent can do it, whether the agent drafts and you approve, whether it's on you, or whether you're just waiting on the provider. An agent can pick scopes, fill in form values and draft the review answers. It can't verify your domain, sign off on a privacy policy, pay for an assessment or speed up a review.

**Prepare, don't log in for people.** I thought about having the agent fill in the provider's forms itself. I left it out. Developers shouldn't be handing a third-party tool their provider passwords, consoles throw CAPTCHAs at automation, and a lot of the steps (legal sign-off, demo videos, waiting) can't be delegated anyway. Each guide has a prep pack with the values to paste instead.

**Start the longest wait first.** If you need several apps, nobody can shorten Google's review, so the only lever is starting it early. The setup plan shows total time if you run reviews in parallel versus one after another.

**Make it readable by agents too.** Guides download as JSON, the library is at `/data/guides.json`, there's an `/llms.txt`, and `/api/generate` can be called directly.

## Running locally

You need Node 20 or later. An Anthropic API key is only needed for live generation; the library works without one.

```bash
npm install
cp .env.example .env    # add your key
npm run dev             # http://localhost:3000
```

## Deploying

Import the repo into Vercel with no framework preset. Static files are served from `public/` and `api/generate.js` becomes a function. Add `ANTHROPIC_API_KEY` under Environment Variables and deploy. `vercel.json` gives the function up to five minutes.

## How generation works

`api/generate.js` sends the app name to Claude with web search and page fetching turned on. The prompt points it at the provider's own OAuth, scopes and review or partner pages, and it hands back the guide through a `publish_guide` tool that uses the same shape as the library. Each search and page it reads is streamed to the browser so you can follow along. If the model declines a request, a fallback model picks it up.

Share links carry the whole guide in the URL (compressed), so there's no database.

## Limitations

- Only GitHub is tested by hand so far (see the evidence page). The rest is cited or marked unverified.
- Setup times are mostly my estimates. Providers rarely publish them. Review times come from provider docs where they exist.
- The agent reads documentation. It doesn't try the setup, so it won't catch a form that has drifted from the docs.
- Generated guides vary between runs and are only as good as what the provider documents. Each one lists what it's unsure about.
- `/api/generate` has no auth or rate limiting, so anyone with the link can spend API credit. Fine for a demo, not for production.
- Docs change. Each guide shows the date it was checked.

## Layout

```
public/            pages, styles, shared JS
public/data/       guides.json, composio-managed.json
api/generate.js    research agent (Vercel function)
dev-server.mjs     local server that behaves like Vercel
```
