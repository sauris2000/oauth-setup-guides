# OAuth Setup Guides

Know whether your OAuth app will take an hour or a month, before you promise an integration.

Live: https://oauthsetup.vercel.app

## The problem

To let users connect an app to your agent, you first register your own OAuth app with that provider. Some take five minutes. Some need weeks of review or a paid security audit. Some are partner-only. Developers usually find out halfway through, after they've promised the integration.

**Who it's for:** a developer building an AI agent who needs to connect apps their users already use, often through Composio. Composio manages OAuth apps for 139 toolkits; for the other 548, and for teams that want their own branding and limits, the developer has to set them up.

## Scope

**In:** the one-time setup before any code. Can I connect this app? What do I register? Who has to approve me, and how long does it take?
**Out:** the OAuth flow and token storage. Composio already handles those once the app exists.

## Decisions

| Decision | Why | What I rejected |
|---|---|---|
| Open every guide with label, setup time, approval wait and main blocker | That's the go or no-go a developer needs first | A long step-by-step page with the answer buried |
| Label by who has to approve you (Instant, Needs Approval, Security Review, Restricted, Not supported) | It matches how providers actually gate access | A 1 to 5 difficulty score, which mixes effort with approval |
| Label each permission separately | Gmail send is a light review, Gmail read needs a yearly audit | One label per app |
| Mark how each claim is known: provider docs, unconfirmed, or tested | Developers need to know what to trust | Treating agreement between model runs as proof |
| Agents attempt setup from outside, with no account | Shows what's really possible, not just what docs say | Agents that only read docs |
| Agent prepares, the developer submits | No one should hand a tool their provider password, and legal sign-off can't be delegated | Agents logging into provider consoles |
| Start the longest review first | Nobody can speed up Google's review, so starting early is the only lever | Setting apps up one at a time |

## How agents are used

- **Research agent:** reads the provider's docs, tests the provider live, and writes a guide in about a minute.
- **Live checks:** call the provider's login endpoint with a fake app, look for self-registration, and register a test app where it's allowed.
- **Setup agent:** drafts form values, scopes, the privacy policy section and review answers. Where self-registration works (Todoist, Notion, Granola), it registers your real app and finishes on its own.

## What I checked and learned

- Followed each library guide by hand and registered a test app with all six providers. All worked.
- **The agent found something the docs don't say.** Todoist's docs only describe registering in its console, but an agent registered an app automatically in under a second. The guide changed because of it.
- Corrected my own assumptions: Slack throttles unlisted apps to 1 request a minute on message history; Google Calendar review is up to 10 days, not weeks; Gmail send-only is a lighter review; most LinkedIn APIs need a partner program.

## Next

- Slack: the developer pastes a short-lived configuration token, and the agent creates the app.
- GitHub: one-click app creation through its manifest flow.
- Google and LinkedIn only allow their console, so the agent can only prepare the values.

## Running locally

```bash
npm install
echo "ANTHROPIC_API_KEY=your-key" > .env
npm run dev             # http://localhost:3000
```

## Deploying

Import into Vercel with no framework preset and add `ANTHROPIC_API_KEY`. For the shared library, create a Blob store under Storage.

## Limitations

- Most providers only check your app after a user signs in, so live checks can't see everything. No app was submitted for review, so approval times are the providers' published maximums, not real-world experience.
- Generated guides are only as good as the provider's docs. For apps with thin or outdated docs, more claims end up unconfirmed.
- Guides added to the shared library aren't reviewed before others see them.
- Review progress in Runs is self-reported. The site can't see the provider's decision, so rejections and yearly re-verification (like Gmail's audit) aren't tracked.
- Runs are saved in the browser, not an account.
