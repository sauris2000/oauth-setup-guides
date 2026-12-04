# OAuth Setup Guides

Before your agent's users can connect an app, you usually need your own OAuth app registered with that provider. For GitHub that takes five minutes. For Gmail it can mean a paid security assessment and months of waiting. For most of LinkedIn's API it means a partner program you may never get into. Most developers only find out which case they're in halfway through.

This site tells you up front. It has a library of six guides I checked against the providers' own docs, a search box where an agent researches any other app and writes a guide in the same format, and a second agent that prepares the actual setup for you.

Live: https://oauth-setup-guides-oauth-setup-guid.vercel.app

Claude Code wrote most of the code. The scope, the guide format and the calls on evidence are mine.

## What's here

- **Guides.** GitHub, Todoist, Slack, Google Calendar, Gmail and LinkedIn. I picked them to cover the whole range, from no review at all to partner-only access.
- **Live research.** Type a name or URL and the agent reads the provider's docs. A single status line shows what it's doing, and within a minute or two you get a guide with a shareable link. If it's useful, **Add to library** saves it for everyone.
- **Live checks.** Every guide shows what an agent actually tried against the provider, with no account: the authorization endpoint, the discovery document, automatic app registration where the provider allows it, and whether every cited source still loads.
- **Prepare my setup.** From any guide, give your product name, domain and use case. A second agent drafts the registration form values, picks the narrowest scopes, writes the privacy policy section, the review justification and a demo video shot list.
- **Runs.** Every setup you start shows up here with its progress, what the agent prepared, what's waiting on you, and how many days you are into a provider review.
- **Plan.** Pick the apps you need and it orders them so the longest provider wait starts first.
- **Method.** How the labels and evidence work, and where my own assumptions turned out to be wrong.

## How I thought about it

Composio lends its own OAuth apps for 139 toolkits and lists 548 where you bring your own. Even with a managed app, most teams eventually want their own: their name on the consent screen, their own scopes and rate limits. So almost everyone does this setup at some point. The form is rarely the hard part. The hard part is not knowing whether you're looking at an afternoon, a month or a dead end.

That drove most of the decisions.

**Lead with the answer.** I sketched a realistic agent, a to-do app that wanted Notion, Google Calendar, Apple Health, Calm and Substack, and found several of those have no public OAuth at all. So every guide opens with a label, how long your own setup takes, how long the provider makes you wait, and what is most likely to block you. Setup time and approval wait are separate because they're different problems.

**Label by who has to approve you.** I wanted labels that follow how providers actually gate access, not a made-up difficulty score:

| Label | Meaning |
|---|---|
| Instant | Self-serve. Nobody at the provider approves your app. |
| Needs Approval | The provider reviews your app (verification, app review, marketplace) before public launch or full rate limits. |
| Security Review | Approval plus a mandatory security assessment, often third-party and yearly. |
| Restricted | Partner program or business agreement only. The outcome isn't up to you. |
| Not supported | No OAuth for third-party developers. |

Time is shown next to the label, not baked into it. Restricted is kept apart from Security Review on purpose: one is more work, the other isn't your call.

**Difficulty depends on what you ask for.** Sending mail through Gmail is a light review. Reading even the headers needs a yearly security assessment. So each guide breaks permissions down with a label per row. The developer still chooses; the guide shows what each choice costs.

**Show how you know each thing.** A claim with a numbered source is backed by the provider's own docs (hover for the quote). A dashed dot means I couldn't confirm it there. "Tested" is reserved for steps a person actually did. I didn't count "the model said the same thing five times" as verification, because five runs reading the same stale blog post would agree and still be wrong. The live agent can only cite something if it has a source URL, and it can never mark anything tested. If it claims a citation without a URL, the server downgrades it.

**Attempt what can be attempted.** An agent can't sign into a developer console, but it can try a surprising amount from outside. It calls the authorization endpoint with a made-up client ID (Google, LinkedIn and Todoist all reject it, which confirms you need your own app), reads discovery documents, and registers a test app wherever the provider supports dynamic client registration. The research agent runs these checks itself mid-research and writes the results into the guide. The best surprise was Todoist: its docs only describe registering in the console, but it advertises self-registration, and the agent registered a working test app in under a second. The guide now leads with that. A cited source that stops loading is automatically downgraded to unconfirmed.

**Prepare, don't log in for people.** I considered letting the agent fill in the provider consoles itself and left it out. Developers shouldn't hand a third-party tool their provider passwords, consoles throw CAPTCHAs at automation, and many steps (legal sign-off, domain verification, demo recordings, waiting) can't be delegated anyway. So the agent produces everything that can be written in advance, each step is tagged Automated, Drafted for approval, Requires you or Provider review, and the Runs page tracks the rest.

**Start the longest wait first.** No one can shorten Google's review, so the only lever is starting early. The plan shows total time with reviews in parallel versus one after another.

**Keep the guide short.** Edge cases and open questions sit in a collapsed section at the bottom of each guide. The ones that matter most are summarized below.

**Readable by agents too.** Guides download as JSON or Markdown, the library is at `/data/guides.json`, there's an `/llms.txt`, and the APIs can be called directly.

## Where the guides are least sure

The things most likely to catch someone out, and the things I couldn't pin down:

- **Slack.** Since May 29, 2025, unlisted commercial apps get 1 request per minute on message history. That quietly breaks most "summarize my channels" agents. Internal apps aren't affected. Lifting it means a Marketplace listing (10 active installs, then up to ~12 weeks).
- **Google, before verification.** Testing-mode refresh tokens expire after 7 days, so beta users get logged out weekly. Unverified apps are capped at 100 new users.
- **Gmail.** `gmail.metadata` and `gmail.compose` are both restricted. Only `gmail.send` stays at the lighter tier. Google doesn't publish what the yearly assessment costs or how long it takes; the 90-day planning figure is my estimate.
- **Todoist.** Refresh tokens rotate on every use. Fail to store the new one and users get logged out. I found no review step, but the docs don't say outright that there isn't one.
- **LinkedIn.** Feeds, connections and messages aren't in the open permissions. Partner timelines aren't published, and the Company Page requirement came from help-center search results rather than a page I read in full.
- **Google Calendar.** I couldn't confirm in the docs how sensitive `calendar.freebusy` and `calendar.app.created` are.
- **Setup times** are mostly my estimates. Providers rarely publish them.

## Running locally

Node 20 or later. An Anthropic API key is only needed for live research and setup prep; the library works without one.

```bash
npm install
cp .env.example .env    # add your key
npm run dev             # http://localhost:3000
```

## Deploying

Import the repo into Vercel with no framework preset (set Root Directory to this folder if it sits inside a larger repo). Static files are served from `public/`, and each file in `api/` becomes a function. Add `ANTHROPIC_API_KEY` under Environment Variables.

For a shared library, open the project's **Storage** tab, create a Blob store and connect it. Vercel adds `BLOB_READ_WRITE_TOKEN` and saved guides become visible to everyone. Without it, "Add to library" saves to the visitor's own browser.

## How the agents work

**Research (`api/generate.js`).** Claude with web search and page fetching, pointed at the provider's OAuth, scopes and review or partner pages. It returns the guide through a `publish_guide` tool with the same shape as the library, so a generated guide renders exactly like a hand-checked one. It is told to be quick (a few searches and fetches) and is capped at five turns. Each search and page it reads is streamed to the browser. The stream sends a keepalive every few seconds so hosting proxies don't close an idle connection, and the browser retries once if the stream drops before a guide arrives. If the model declines a request, a fallback model picks it up.

**Setup prep (`api/prepare.js`).** Takes a guide plus your product details and returns a structured pack (form fields, scopes with reasons, privacy policy text, review answer, demo script, next steps) using a JSON schema, so the output always fits the Runs page.

**Live checks (`api/_probe.js`, `api/probe.js`).** Plain HTTP checks, no model involved, so the results can't be hallucinated. The research agent calls them as a `test_oauth` tool; guide pages can re-run them. Requests are limited to public https hosts.

**Library (`api/library.js`).** Lists and saves guides in Vercel Blob. It validates the label and size before writing.

Share links carry the whole guide in the URL (compressed), so sharing works without a database.

## Limitations

- Live checks only see what's visible from outside. Most providers check the app only after a user signs in, so a real registration in the console is still the only full test. Hand tests are in progress.
- Self-registered test apps are left on the provider's side (Todoist, Granola, Notion's MCP server). They're harmless and unused, but each check creates one.
- The research agent reads documentation. It doesn't attempt the setup, so it won't notice a console form that has drifted from the docs.
- Generated guides vary between runs and are only as good as what the provider documents.
- Runs live in the browser's local storage, so they don't follow you across devices, and review progress is self-reported (you mark when you submitted).
- The APIs have no auth or rate limiting. Anyone with the link can spend API credit or add to the shared library. Fine for a demo, not for production.
- Docs change. Each guide shows the date it was checked.

## Layout

```
public/              pages, styles, shared JS
public/data/         guides.json, composio-managed.json
api/generate.js      research agent
api/prepare.js       setup prep agent
api/library.js       shared library (Vercel Blob)
api/_probe.js        live checks against providers
api/probe.js         re-run live checks for a guide
dev-server.mjs       local server that behaves like Vercel
```
