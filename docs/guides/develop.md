# Develop

Run the relay on your machine, watch an incident open and close in a channel of your own, then find
the file to change.

## Before you start

- [Bun](https://bun.sh) 1.5.0 installs, runs and compiles the service. Node.js 24 runs the tests and
  the quality tools.
- A [Slack app](../reference/configuration.md#the-slack-app) whose bot is in a test channel. The relay
  posts for real, so never use a channel people rely on.

## Run it

1. **Install, and start.**

    ```sh
    make install
    export SLACK_BOT_TOKEN=xoxb-...
    export SLACK_CHANNEL_ID=C0...
    bun run dev
    ```

    The service restarts each time you save a file.

2. **Send it an alert**, from a second terminal:

    ```sh
    curl -X POST localhost:8080/grafana \
      -H 'content-type: application/json' \
      -d @specs/api/grafana/create/__requests__/firing.json
    ```

    It answers `{"relayed":1}`, and a red message appears. Send it again: the message is edited, not
    posted twice.

### See an incident end

The same alert, now resolved at 9:25:

```sh
sed -e 's/"firing"/"resolved"/' \
  -e 's/0001-01-01T00:00:00Z/2026-10-25T09:25:00Z/' \
  specs/api/grafana/create/__requests__/firing.json |
  curl -X POST localhost:8080/grafana \
    -H 'content-type: application/json' -d @-
```

The message turns green, _Lasted 1 h 25 min_, and gets a reply in its thread.

## Find the file

| To change                         | Open                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| What a message says or looks like | `src/infrastructure/outbound/slack/alert-message.ts`                                    |
| Its title, environment, duration  | `src/domain/alert/`                                                                     |
| How several errors are grouped    | `src/domain/alert/notification.ts`                                                      |
| When to post, edit or reply       | `src/application/use-cases/relay-alerts.use-case.ts`                                    |
| What an incident can do           | `src/application/ports/outbound/incident-channel.port.ts`                               |
| Finding the previous message      | `src/infrastructure/outbound/slack/incident-channel.ts`                                 |
| A field read from Grafana         | `grafana-notification.ts` in `src/infrastructure/inbound/server/grafana/`, then `Alert` |
| A call to Slack                   | `slack-client.ts`, `slack-web-api.ts`, and the test channel in `specs/api/__setup__/`   |
| A variable                        | `environment-configuration.ts`, then [Configuration](../reference/configuration.md)     |

The purpose of each part of a message was
[decided in the infrastructure repository](https://github.com/jterrazz/studio-infrastructure/blob/main/docs/decisions/028-an-alert-is-one-slack-message-that-resolves-in-place.md).
Its look is decided here. If you change it, change [The message](../reference/message.md) too.

## Check your work

```sh
make check
```

It runs `make lint`, `make test`, then mutation testing, which breaks your code on purpose to see if a
test notices. `make fix` repairs what can be repaired alone, and `make build` compiles the service into
`dist/server`.

A few rules you may meet, and why:

- **There is no list of tolerated findings.** Each one is fixed where it stands, so a new one is always
  yours.
- **`src/domain/` imports nothing from the other layers**, and `src/application/` nothing from
  `src/infrastructure/`. That is what lets a test replace Slack.
- **A comment starts with its kind**: `invariant:`, `hazard:`, `outside:` or `value:`. You then know if you
  are reading a rule, a danger, a fact about another tool or the reason for a number.
- **The settings of the tools are generated** from `studio.config.ts`. Edit that file, then run `make fix`.

## Keep the secrets out of the traces

Each call to Slack and to the outside monitor is measured, but its address and headers are not recorded:
one holds a token, the other is itself a secret. `GET /health` is not traced at all, since it would drown
the rest.

## Known advisories

`bun audit` is read by hand; nothing runs it for you. `overrides` in `package.json` lifts `cross-spawn`,
`minimatch` and `qs`, which a development tool holds at a version with a known flaw. The mutation
tool asks for `minimatch` 10 and only 11 is repaired: it uses the matching alone, which 11 keeps. Remove an
override once its parent has moved on.

## Next

- [Test](test.md) shows where to add yours.
- [Release](release.md) says what happens once you merge.
