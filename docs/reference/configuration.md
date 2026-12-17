# Configuration

The relay reads its environment once, at start, in `src/infrastructure/inbound/configuration/environment-configuration.ts`, and refuses to start when a required variable is missing or malformed, naming each: a relay that cannot post fails at its deploy, never on the first alert it would have lost.

## Environment variables

| Variable                 | Required     | Default | What it is                                                                |
| ------------------------ | ------------ | ------- | ------------------------------------------------------------------------- |
| `SLACK_BOT_TOKEN`        | yes          |         | The Slack app's bot token; must start with `xoxb-`                        |
| `SLACK_CHANNEL_CRITICAL` | see below    |         | The channel of critical incidents (`C0...`, an id, not a name)            |
| `SLACK_CHANNEL_WARNING`  | see below    |         | The channel of warnings, and of any severity other than `critical`        |
| `SLACK_CHANNEL_ID`       | see below    |         | The fallback of both: the one channel of a local or dev run               |
| `HEARTBEAT_URL`          | when enabled |         | The private URL of the **Alerting** heartbeat in Better Stack             |
| `PORT`                   | no           | `8080`  | The HTTP port; the platform's chart injects it from the workload's `port` |
| `LOG_LEVEL`              | no           | `info`  | `debug`, `info`, `warn`, `error` or `silent`                              |

`OTEL_EXPORTER_OTLP_ENDPOINT`, injected by the platform's chart because the manifest `consumes: [telemetry]`, turns on the OTLP export of logs, traces and metrics that `@jterrazz/telemetry/register` loads; without it the relay logs to stdout only and counts nothing. Its one metric of its own is `studio_alerts.deliveries`, a counter by `outcome` (`ok`, `failed`), one increment per alert of a notification.

## One channel per severity

Each severity's channel is its own variable, else `SLACK_CHANNEL_ID`; an empty value counts as unset. The start fails, naming the variable, when a severity ends up with no channel. In the cluster both severity variables are set and `SLACK_CHANNEL_ID` is not: the fallback is for a run with one test channel. Why two channels at all is [Architecture § One channel per severity](../concepts/architecture.md#one-channel-per-severity).

## The Slack app

The **Studio** Slack app has a bot user, installed in the workspace and invited to both channels. Its bot token scopes:

| Scope              | For                                                              |
| ------------------ | ---------------------------------------------------------------- |
| `chat:write`       | `chat.postMessage` and `chat.update`                             |
| `channels:history` | `conversations.history` on a public channel, the incident lookup |
| `groups:history`   | the same, when the channel is private                            |

A bot can only edit the messages it posted, and only reads a channel it is a member of: a token of another app, or a bot missing from either channel, fails every alert (`not_in_channel`, `channel_not_found`), and Grafana sees a 502.

## Secrets

The production manifest reads `SLACK_BOT_TOKEN`, `SLACK_CHANNEL_CRITICAL` and `SLACK_CHANNEL_WARNING` from Infisical, project `studio-infrastructure`, environment `prod`, path `/applications/studio-alerts`. Each declared key is required at startup. CI uses the **Studio** incoming webhook on `#alerts-warning` independently.

## Related

- [Architecture](../concepts/architecture.md): what the relay does with the token.
- [Release](../guides/release.md): the deployment that injects these.

## Alerting heartbeat

Production requires `HEARTBEAT_URL` in the relay folder. The `Alerting heartbeat` log records only the outcome. `accepted: true` means Better Stack returned HTTP 2xx. A refusal or a failed Slack check records `false`.
Only the dedicated Grafana receiver on `/grafana` can renew it. A single
firing watchdog needs a true threshold and a sample less than two minutes
old. An invalid beat returns 400. Missing configuration, a Slack refusal
and an unavailable receiver return 502. No heartbeat request follows redirects.
