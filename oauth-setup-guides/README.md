# OAuth Setup Guides

Before your agent's users can connect an app, you need your own OAuth app with that provider. For GitHub that's five minutes. For Gmail it can mean a paid security assessment and months of waiting. For most of LinkedIn it means a partner program. Most developers find out which one halfway through.

This site tells you up front.

Live: https://oauth-setup-guides-oauth-setup-guid.vercel.app

## What's here

- **Guides** for GitHub, Todoist, Slack, Google Calendar, Gmail and LinkedIn, picked to cover everything from no review to partner-only.
- **Live research.** Type any app and an agent reads the provider's docs, tests the provider live and writes a guide in a minute or two. You can add good ones to the shared library.
- **Prepare my setup.** An agent drafts your form values, scopes, privacy policy section and review answers.
- **Runs** tracks each setup: what's done, what's waiting on you, and how long you've been in review.
- **Plan** orders several apps so the longest review starts first.

## Key decisions

**Lead with the answer.** Every guide opens with a label, setup time, approval wait and the main blocker. That's what a developer needs before deciding anything.

**Label by who has to approve you.**

| Label | Meaning |
|---|---|
| Instant | Self-serve, no approval |
| Needs Approval | The provider reviews your app |
| Security Review | Review plus a security audit |
| Restricted | Partner program only |
| Not supported | No OAuth for third parties |

**Difficulty depends on permissions.** Sending email through Gmail is a light review; reading it needs a yearly audit. So each guide labels every permission separately.

**Mark how each claim is known.** A number links to the provider's own docs. A dashed dot means unconfirmed. The agent can't cite anything without a URL.

**Let agents attempt, not just read.** Without any account, the agent calls the provider's login endpoint with a fake app, looks for self-registration, and registers a test app where it's allowed. This changed the Todoist guide: its docs only mention the console, but an agent registered an app automatically in under a second. Where that works (Todoist, Notion, Granola), Prepare my setup registers your real app and finishes the run on its own.

**Prepare, don't log in for people.** Developers shouldn't give a third-party tool their passwords, and steps like legal sign-off and waiting can't be delegated. So the agent drafts everything it can and labels each step as automated, drafted for approval, or yours.

## What I checked

- Registered a test app by hand with all six library providers by following the guides. All worked.
- Live checks by agent: Google, LinkedIn and Todoist reject an unknown app. Todoist and Granola allow automatic registration. All cited sources load.
- Corrected along the way: Slack throttles unlisted apps to 1 request a minute on message history; Google Calendar review is up to 10 days, not weeks; Gmail send-only is a lighter review; most LinkedIn APIs need a partner program.

## Running locally

```bash
npm install
cp .env.example .env    # add ANTHROPIC_API_KEY
npm run dev             # http://localhost:3000
```

## Deploying

Import into Vercel with no framework preset and add `ANTHROPIC_API_KEY`. For the shared library, create a Blob store under Storage. Without it, saved guides stay in the visitor's browser.

## Next

- Slack: let the developer paste a short-lived app configuration token so the agent can create the app from a manifest.
- GitHub: use the app manifest flow, so creating the app is one click to approve.
- Google and LinkedIn have no way to create an OAuth app except their console, so the agent can only prepare the values.

## Limitations

- Most providers only check your app after a user signs in, so live checks can't see everything. No app was submitted for provider review, so review times come from the docs.
- Runs are saved in the browser, not an account.
- No rate limiting on the APIs, so anyone with the link uses my API credit.
