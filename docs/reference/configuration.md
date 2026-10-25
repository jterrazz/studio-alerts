# Configuration

The relay reads its environment once, at start, in `src/infrastructure/inbound/configuration/environment-configuration.ts`, and refuses to start when a required variable is missing or malformed, naming each: a relay that cannot post fails at its deploy, never on the first alert it would have lost.

## Environment variables

| Variable           | Required | Default | What it is                                                          |
| ------------------ | -------- | ------- | ------------------------------------------------------------------- |
| `SLACK_BOT_TOKEN`  | yes      |         | The Slack app's bot token; must start with `xoxb-`                  |
| `SLACK_CHANNEL_ID` | yes      |         | The channel every alert is posted to (`C0...`), not its name        |
| `PORT`             | no       | `8080`  | The HTTP port; the platform's app chart injects it from `spec.port` |
| `LOG_LEVEL`        | no       | `info`  | `debug`, `info`, `warn`, `error` or `silent`                        |

`OTEL_EXPORTER_OTLP_ENDPOINT`, injected by the app chart's `otel-collector` platform service, turns on the OTLP export of logs and traces that `@jterrazz/telemetry/register` loads; without it the relay logs to stdout only.

## The Slack app

One Slack app with a bot user, installed in the workspace and invited to the channel. Its bot token scopes:

| Scope              | For                                                              |
| ------------------ | ---------------------------------------------------------------- |
| `chat:write`       | `chat.postMessage` and `chat.update`                             |
| `channels:history` | `conversations.history` on a public channel, the incident lookup |
| `groups:history`   | the same, when the channel is private                            |

A bot can only edit the messages it posted, and only reads a channel it is a member of: a token of another app, or a bot not in the channel, fails every alert (`not_in_channel`, `channel_not_found`), and Grafana sees a 502.

## Secrets

In the cluster, `SLACK_BOT_TOKEN` and `SLACK_CHANNEL_ID` come from Infisical, project `jterrazz`, environment `prod`, path `/jterrazz-alerts`: `spec.secrets` in `.infrastructure/application.yaml` renders the `InfisicalSecret` that syncs them into the pod. The plain Slack webhook the fallback route uses is not the relay's: it stays in the infrastructure repository's `/jterrazz-infrastructure/grafana`.

## Related

- [Architecture](../concepts/architecture.md): what the relay does with the token.
- [Release](../guides/release.md): the deployment that injects these.
