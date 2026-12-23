# HTTP API

Two routes. Neither is public, and in production only Grafana may call them: that network rule is the
only authentication there is.

| Route           | What it does                                                |
| --------------- | ----------------------------------------------------------- |
| `GET /health`   | Answers `ok` as long as the process runs. Never asks Slack  |
| `POST /grafana` | Receives a Grafana webhook notification                     |

## `POST /grafana`

Send what Grafana's webhook contact point sends.
[`firing.json`](../../specs/api/grafana/create/__requests__/firing.json) is a full example. For each
entry of `alerts`, the relay reads:

| Field                                      | Needed | Used for                                       |
| ------------------------------------------ | ------ | ---------------------------------------------- |
| `status`                                   | yes    | `firing` or `resolved`                         |
| `fingerprint`, `startsAt`                  | yes    | Knowing which incident this is                 |
| `endsAt`                                   | yes    | How long it lasted                             |
| `labels`, `annotations`                    | no     | [The text of the message](message.md)          |
| `panelURL`, `dashboardURL`, `silenceURL`   | no     | The buttons                                    |

Any other field is ignored, because Grafana adds some with each version. If `truncatedAlerts` is not
zero, the notification is refused: an alert would be missing from it.

### What it answers

| Status | Body                                            | It means                                                   |
| ------ | ----------------------------------------------- | ---------------------------------------------------------- |
| `200`  | `{"relayed": 2}`                                | Every message reached Slack                                |
| `400`  | `{"error": "not a Grafana webhook notification"}` | The body is not JSON, or a needed field is missing         |
| `502`  | `{"failed": 1, "relayed": 1}`                   | Slack did not take one. Grafana may send it again later    |

### The signal to the outside monitor

A notification whose `receiver` is `studio-alerts-heartbeat` posts nothing in Slack. It asks the relay to
[prove the chain](../concepts/architecture.md#who-watches-the-watcher).

| Status | Body                                 | It means                                                          |
| ------ | ------------------------------------ | ----------------------------------------------------------------- |
| `200`  | `{"relayed": 1}`                     | The monitor was told that all is well                             |
| `400`  | `{"error": "invalid heartbeat"}`     | Not the expected alert, or its sample is two minutes old or more  |
| `502`  | `{"error": "heartbeat unavailable"}` | `HEARTBEAT_URL` is not set, or Slack or the monitor refused       |
