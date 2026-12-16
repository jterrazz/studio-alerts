# Architecture

The relay is a small hexagonal application: a pure domain that reads an alert, an application layer that turns each alert into the one Slack message of its incident, and two adapters, Grafana's webhook in and the Slack Web API out. Everything is built in one place, `src/composition/compose.ts`: `compose(configuration, overrides)` calls each constructor with what the ones before it built and returns the app, whose disposal stops the server ([The composition root](https://github.com/jterrazz/package-typescript/blob/main/docs/concepts/the-composition-root.md)).

## Why it exists

Grafana 13's Slack contact point posts and never edits. A resolved alert arrives as a second message under the first, so a channel reads as a pile of red and green with no way to tell which incident is still open, and its default text writes bold as Markdown's `**`, which Slack's mrkdwn does not render. Making Grafana edit or thread was asked for and closed as not planned ([grafana/grafana#93047](https://github.com/grafana/grafana/issues/93047)); only Grafana IRM threads, a product of its own.

The relay takes Grafana's webhook contact point instead and speaks to Slack with a bot token, which can do what a webhook cannot: read the channel, edit a message, reply in a thread. The decision is the infrastructure repository's [ADR-028](https://github.com/jterrazz/studio-infrastructure/blob/main/docs/decisions/028-an-alert-is-one-slack-message-that-resolves-in-place.md).

## The incident

An incident is an alert's `fingerprint` (Grafana's hash of its labels: one rule over one series) and its `startsAt`. The fingerprint alone is not enough: a series that fires, resolves and fires again keeps its fingerprint, and the second firing is a new incident with a new message. `startsAt` is kept as Grafana sends it, normalised to ISO text, so every notification of one incident names it identically.

## One channel per severity

A critical incident and a warning ask different things of a reader. A critical one pages: someone stops what they are doing, so its channel notifies on every message, on every device, at any hour. A warning is read during the day, between other work, and its channel is muted or set to badge only. Slack's notification settings are per channel, not per message, so the only way to give the two their own behaviour is to give them their own channel: `SLACK_CHANNEL_CRITICAL` and `SLACK_CHANNEL_WARNING`, each falling back to `SLACK_CHANNEL_ID` for a local run with one test channel.

The use case picks the channel from the alert's severity (`severityOf`: `critical`, else warning) and hands it to every Slack call for that alert: the lookup, the post, the edit and the thread reply all target it, so an incident's whole life is in one channel. A rule whose severity label changes mid-incident is looked up in the other channel and opens a second message there; a rule's severity is fixed when it is written, and this is accepted rather than searched for across both.

## The lookup: the channel is the state

The relay stores nothing. Every message it posts carries Slack message metadata, `{ event_type: "grafana_alert", event_payload: { fingerprint, starts_at, status } }`, and finding an incident's message is reading the channel back:

1. `conversations.history` on the channel of the alert's severity, with `include_all_metadata=true`, `oldest` set to `startsAt` minus 60 seconds, 200 messages a page.
2. The first message whose metadata names the same `fingerprint` and `starts_at` is the incident's.
3. Following `next_cursor`, at most five pages. Past a thousand messages since the incident started, it is treated as unposted.

The minute before `startsAt` absorbs the drift between Grafana's clock and Slack's: the message cannot have been posted before the alert started, but the two stamps come from two machines. A restart, a redeploy or a second replica loses nothing, since there is nothing to lose.

## What each notification does

Grafana sends a notification per alert group, and each alert in it is relayed on its own:

| The alert | Its message               | The relay                                                              |
| --------- | ------------------------- | ---------------------------------------------------------------------- |
| firing    | none                      | posts it (`chat.postMessage`), red or orange                           |
| firing    | found                     | edits it (`chat.update`) with the fresh value; no new message, no ping |
| resolved  | found, still firing       | edits it to green, then replies in its thread: when, after how long    |
| resolved  | found, already resolved   | edits it again, and posts no second reply                              |
| resolved  | none (relay down at fire) | posts the resolved form as a new message                               |

The reply exists because an edit carries no timestamp of its own: the thread is where the channel records when the incident ended. It is not broadcast to the channel, which has already turned green. A resolution delivered twice (Grafana repeats, or retries a notification one of whose alerts failed) finds its message already resolved, and the thread keeps its one reply.

## The message

Slack shows a colour bar only on an attachment, so the message is `text` (what a notification and a client without blocks show) plus one attachment holding the colour and Block Kit blocks:

| Element                                        | Why it is there                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| colour bar, 🔴/🟠/🟢                           | open or resolved, and how bad, before a word is read; Slack's own red, yellow and green                    |
| title `<app> · <problem>` and a severity badge | which app, and what is wrong with it; the rule's folder copy is stripped from its name, so it says it once |
| `summary`                                      | the impact, the sentence a reader acts on                                                                  |
| Environment, Since, Value                      | where, since when (in the reader's own time zone, through a Slack date token), and the number that fired   |
| Open panel, Runbook, Silence                   | the next click: the panel (or its dashboard), what to do, how to quiet it                                  |
| context `<folder> · rule <uid>`                | which rule to open in Grafana                                                                              |
| `<!here>` on a critical first post             | wakes the channel once per critical incident; an edit never pings, a warning never does                    |

The resolved form keeps the title, says how long the incident lasted between two dates, and keeps the panel and the runbook; a silence for an alert that no longer fires is no longer a next click. Text from labels and annotations is escaped (`&`, `<`, `>`), so an annotation cannot ping a channel or forge a link. A button is sent only for an absolute `https` URL: Slack refuses a whole message over one that is not, and a Grafana whose `root_url` is unset sends `http://localhost:3000` links.

## When Slack fails

Every Slack call that fails (`ok: false`, an HTTP error, no answer, a second `429` in a row) fails the alert it was made for, logged with its fingerprint; the other alerts of the notification are still relayed. If any failed, the relay answers Grafana `502`. Grafana may send the group again at the next group interval, including a failed resolution. An incident that ends during the outage can disappear. The batch shares a 25 second deadline. Concurrent deliveries of one incident serialize within the process. A green edit stores `reply-pending` until the thread reply succeeds. A resend can finish the thread after a restart. A lost acknowledgement after a successful reply can duplicate that reply.

Query errors produce a warning per source per batch. Missing data warns per rule. Neither inherits a threshold value or a critical mention. A mixed error batch stays open while any entry fires. The first active incident identifies the summary, so a change in membership can start a separate message. Truncated notifications are refused.

So the relay retries what it safely can, once:

- **A `429`** is waited out once, for the seconds `Retry-After` names.
- **A call that got no answer** (a timeout after ten seconds, a dropped lookup, a refused connection) is sent once more half a second later, when Slack cannot have received it (the name did not resolve, the connection never opened) or when sending it twice is harmless (`conversations.history`, `chat.update`). A `chat.postMessage` that may have reached Slack is not resent, since it would post the incident twice. Two attempts of a call that never connects stay inside Grafana's 30-second webhook timeout. The error names the code: `Slack chat.postMessage failed: no answer (EAI_AGAIN)`.

The health route never asks Slack: a restart would not bring Slack back, and would drop the notifications in flight.

An alert about the relay itself cannot go through it. The infrastructure repository's Grafana notification policy routes anything labelled with the relay's namespace to the plain Slack incoming webhook, kept for that route alone, so a relay that is down is announced by the fallback, not by itself.

## Layers

```text
src/
├── domain/alert/                # the alert, its severity, title, environment, incident and duration
├── application/
│   ├── ports/inbound/           # the server and the configuration
│   ├── ports/outbound/          # SlackPort: post, update, readHistory, each naming its channel
│   ├── messages/                # Block Kit rendering of the firing, resolved and reply forms
│   └── use-cases/               # RelayAlertsUseCase: pick the channel, look up, then post, edit or reply
├── infrastructure/
│   ├── inbound/server/          # Hono: /health, and /grafana with the webhook's zod schema
│   ├── inbound/configuration/   # the environment, read once, fail fast
│   └── outbound/slack/          # SlackWebApi: fetch, the bot token, ok:false, 429
├── composition/compose.ts       # compose(): the app built by constructor calls
└── index.ts                     # compose, serve, stop on SIGTERM
```

The port speaks the relay's language (a message with an attachment and an incident mark, a page of posted messages); the adapter alone knows Slack's wire: the `attachments` array, the `metadata` envelope, the query string `conversations.history` takes.

## Related

- [HTTP API](../reference/http-api.md): the routes and their status codes.
- [Configuration](../reference/configuration.md): the Slack app and the environment.
- [Release](../guides/release.md): how it is deployed, and the URL Grafana calls.
