# Configuration

The variables the relay reads when it starts, and the rights its Slack app needs. A missing one stops
the start and is named in the error, so you find out at the deploy and not at the first alert.

## Variables

| Variable                      | Default            | What it does                                                                                                                  |
| ----------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `SLACK_BOT_TOKEN`             | required           | The bot's token. It starts with `xoxb-`                                                                                       |
| `SLACK_CHANNEL_CRITICAL`      | `SLACK_CHANNEL_ID` | Where critical alerts go. An id such as `C0…`, not a name                                                                     |
| `SLACK_CHANNEL_WARNING`       | `SLACK_CHANNEL_ID` | Where everything else goes                                                                                                    |
| `SLACK_CHANNEL_ID`            | empty              | One channel for both, handy on your machine                                                                                   |
| `HEARTBEAT_URL`               | empty              | The `https` address to call when [the chain works](../concepts/architecture.md#who-watches-the-watcher). Treat it as a secret |
| `PORT`                        | `8080`             | The HTTP port                                                                                                                 |
| `LOG_LEVEL`                   | `info`             | `debug`, `info`, `warn`, `error` or `silent`                                                                                  |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | empty              | Where to send logs, traces and metrics. Without it, logs go to the terminal only                                              |

Each kind of alert must end up with a channel. With none, the start fails:

```text
Invalid environment:
SLACK_CHANNEL_WARNING: unset, and no
SLACK_CHANNEL_ID to fall back to
```

In production, the platform reads the token, the two channels and `HEARTBEAT_URL` from its vault. All
four must exist there before a deploy, or the container never starts.

## The Slack app

Create an app with a bot, install it in your workspace, and invite the bot to each channel.

| Right              | What it allows                                  |
| ------------------ | ----------------------------------------------- |
| `chat:write`       | Post a message, and edit it                     |
| `channels:history` | Read a public channel, to find an open incident |
| `groups:history`   | The same in a private channel                   |

A bot edits only its own messages, and reads only the channels it is in. If you see `not_in_channel` or
`channel_not_found` in the logs, invite it. If you change the app, open incidents cannot be edited any
more.

## Metrics

One is its own: `studio_alerts_deliveries_total`, with `outcome` set to `ok` or `failed`. It goes up by
one for each message the relay had to deliver.

## The outside signal

When the always-firing alert arrives, the relay logs `Alerting heartbeat` with `accepted`:

| `accepted` | It means                                                             |
| ---------- | -------------------------------------------------------------------- |
| `true`     | Slack answered for both channels, and the monitor replied with a 2xx |
| `false`    | One of the two refused, or the 20 seconds ran out                    |
