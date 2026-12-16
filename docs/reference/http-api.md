# HTTP API

Two routes, both served in-cluster only: no IngressRoute exists, and the NetworkPolicy admits Grafana's namespace alone.

| Route           | Answers                                                                       |
| --------------- | ----------------------------------------------------------------------------- |
| `GET /health`   | `200 ok`, whenever the process serves; the three probes and the image's check |
| `POST /grafana` | Grafana's webhook contact point, payload version `1`                          |

## `POST /grafana`

The body is Grafana's unified alerting webhook notification. The relay reads `alerts[]` and, of each alert, `status`, `labels`, `annotations`, `startsAt`, `endsAt`, `fingerprint`, `panelURL`, `dashboardURL` and `silenceURL`; every other field is tolerated and ignored, since Grafana adds fields across releases.

| Status | Body                             | Grafana                                                                       |
| ------ | -------------------------------- | ----------------------------------------------------------------------------- |
| `200`  | `{"relayed": n}`                 | done                                                                          |
| `400`  | `{"error": "not a Grafana ..."}` | the body is not a notification (not JSON, or an alert misses a field)         |
| `502`  | `{"failed": f, "relayed": r}`    | Slack failed for `f` alerts; Grafana can resend the group at a later interval |

The labels and annotations the message reads are the rule's contract with the relay: `grafana_folder` and `alertname` make the title, `severity` (`critical`, else warning) the colour and the ping, `deployment_environment` or a `<app>-prod`/`<app>-staging` `namespace` the environment, `__alert_rule_uid__` the context line; `summary`, `value` and `runbook_url` fill the impact, the value and the runbook button. What each is for is [Architecture § The message](../concepts/architecture.md#the-message).

## Related

- [Release](../guides/release.md): the in-cluster URL Grafana calls.
