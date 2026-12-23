# The message

Every part of a Slack message, why it is there, and the Grafana field that fills it.

## An open incident

```text
┃ 🔴 signews-api · Event-loop lag high
┃    CRITICAL
┃ Requests wait on a blocked event loop.
┃
┃ Environment   Since          Value
┃ prod          08:00 · Oct 25 412 ms
┃
┃ [Open panel] [Runbook] [Silence]
┃ signews-api · rule signews-api-event…
```

| Part                     | Why it is there                          | It comes from                                                                                        |
| ------------------------ | ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Color, 🔴 or 🟠          | You know how bad it is before reading    | Label `severity`: `critical`, and anything else is a warning                                         |
| Title                    | Which app, and what is wrong             | Labels `unit` and `check`, or else `grafana_folder` and `alertname`                                  |
| Impact                   | The sentence you act on                  | Annotation `summary`                                                                                 |
| First step               | What to do now                           | Annotation `action`                                                                                  |
| Environment              | Where                                    | Label `deployment_environment`, then `environment`, then a `namespace` ending in `-prod` or `-staging` |
| Since                    | When, in your own time zone              | `startsAt`                                                                                           |
| Value                    | The number that raised the alert         | Annotation `value`                                                                                   |
| Open panel               | See the curve                            | `panelURL`, or else `dashboardURL`                                                                   |
| Runbook                  | Know what to do                          | Annotation `runbook_url`                                                                             |
| Silence                  | Quiet it while you work                  | `silenceURL`                                                                                         |
| Last line                | Find the rule in Grafana                 | Labels `grafana_folder` and `__alert_rule_uid__`                                                     |
| `<!here>` above          | Calls the people present                 | Critical only, and only on the first post                                                            |

A part with no text is left out. If the rule's name starts with the app's name, the title says it once.
A failing health check with no `action` gets one: *Inspect `unit` / `check` in Studio OS.*

## An incident that is over

```text
┃ 🟢 Resolved · signews-api · Event-loo…
┃ Lasted 1 h 25 min (08:00 → 09:25).
┃
┃ [Open panel] [Runbook]
┃ signews-api · rule signews-api-event…
```

In its thread: *Resolved at 09:25 · Oct 25, after 1 h 25 min. Last value: 412 ms.* There is no Silence
button any more, since nothing is ringing.

## When Grafana could not measure

| Grafana sends       | Title                                       | First step                                                    |
| ------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| `DatasourceError`   | Query error · the source                    | Inspect the failing queries and datasource connectivity       |
| `DatasourceNoData`  | NO DATA · the rule                          | Check the producer and its last scrape                        |

## Two protections

- **Text from an alert cannot give orders to Slack.** `&`, `<` and `>` are neutralised, so nobody can ping
  a channel or disguise a link through a label.
- **A button needs a full `https` address.** Slack refuses the whole message for one bad link, and a
  Grafana that does not know its own address sends `http://localhost:3000`. Such a button is dropped.

## The hidden mark

Each message carries this metadata, which is how the relay finds it again:

```json
{
    "event_type": "grafana_alert",
    "event_payload": {
        "fingerprint": "a1b2c3d4e5f60718",
        "starts_at": "2026-10-25T08:00:00.000Z",
        "status": "firing"
    }
}
```

`status` is `firing`, `reply-pending` (green, reply not posted yet) or `resolved`.
