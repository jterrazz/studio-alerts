# studio-alerts

One Slack message per incident: red when it starts, green when it is over, with the whole
story in a single place.

## Why it exists

It is 9:25. The channel shows eleven messages from Grafana, some red, some green. Which
problem is still open? Grafana can post to Slack, but it never goes back to change what it
posted. A resolved alert is one more message under the first, and you do the matching
yourself. Its makers [chose not to change that](https://github.com/grafana/grafana/issues/93047).

This small service sits between the two. When a problem ends, it finds the message it posted
at the start, turns it green, and answers in its thread with the time it took.

## How it works

It keeps no database. Each Slack message carries a hidden mark that names its incident, so
the channel itself is the memory. Restart the service, and it loses nothing.

```text
 Grafana: "event-loop lag is high"
               │
               ▼
         studio-alerts
   is this incident already
        in the channel?
        │             │
       no            yes
        ▼             ▼
   post a new     edit the same
    message         message
        │             │
        └──────┬──────┘
               ▼
             Slack
```

- **Two channels.** A critical alert goes where notifications ring. A warning goes where you
  look when you have time.
- **One ping.** Only the first message of a critical incident calls people. The edits that
  follow are silent.

[Follow one incident from start to end](docs/concepts/architecture.md).

## Try it

You need [Bun](https://bun.sh) 1.5.0, Node.js 24, and a
[Slack app](docs/reference/configuration.md#the-slack-app) invited to a test channel.

```sh
make install
export SLACK_BOT_TOKEN=xoxb-...
export SLACK_CHANNEL_ID=C0...
bun run dev
```

In a second terminal, send a real Grafana notification:

```sh
curl -X POST localhost:8080/grafana \
  -H 'content-type: application/json' \
  -d @specs/api/grafana/create/__requests__/firing.json
```

```text
{"relayed":1}
```

A red message appears in your channel. Send it again: the same message is edited, and no
second one is posted. [Resolve it by hand](docs/guides/develop.md#see-an-incident-end) to
see it turn green.

## Alerts

This service watches itself too. If one of these two warnings reached you:

| Alert                | It means                                               | Do this                                                                        |
| -------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `relay-answers`      | The service does not answer                            | Look at its last deploy and its logs                                           |
| `deliveries-succeed` | An alert did not reach Slack in the last 15 minutes    | Check the network, that the bot is still in both channels, and Slack's limits  |

Before you call it over, wait for a new alert to go through. An incident that ended during
the outage may have no green message: compare with Grafana.

A service that is down cannot say so in Slack. For that, Grafana sends a signal through it to
[an outside monitor](docs/concepts/architecture.md#who-watches-the-watcher), which warns when
the signal stops.

## Find your way

| You want to                               | Read                                               |
| ----------------------------------------- | -------------------------------------------------- |
| Follow one incident from start to end     | [Architecture](docs/concepts/architecture.md)      |
| Know what each part of a message is for   | [The message](docs/reference/message.md)           |
| Set a variable, or create the Slack app   | [Configuration](docs/reference/configuration.md)   |
| Change something                          | [Develop](docs/guides/develop.md)                  |
| See every page                            | [The map](docs/README.md)                          |
