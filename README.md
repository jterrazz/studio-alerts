# studio-alerts

Grafana sends notifications to this relay. It uses the **Studio** Slack app’s bot token to post in `#alerts-critical` or `#alerts-warning`. Each incident has one message that turns green on resolution, with a reply in its thread. CI uses the same app’s incoming webhook for `#alerts-warning` and links to the failed run.

```bash
make install
SLACK_BOT_TOKEN=xoxb-... SLACK_CHANNEL_ID=C0... npm run dev   # one channel for both severities
make check
```

The manual starts at [docs/README.md](docs/README.md).

## Alerts

`relay-answers` warns when this service cannot accept requests.
`deliveries-succeed` warns on failed deliveries in fifteen minutes. Check DNS,
Slack channel membership and rate limits. Confirm a subsequent successful
delivery and reconcile any missing resolutions before closing the incident.

Better Stack expects **Alerting** every five minutes and allows fifteen
minutes of grace. A fresh Grafana watchdog and successful Slack identity and
channel reads let the relay send a ping. A ping cannot prove that a new
message, edit and thread reply reached both channels.

The scheduled Watch workflow owns **Infrastructure** (24 hours plus two
hours of grace). See [Connect alert monitors](https://github.com/jterrazz/studio-infrastructure/blob/main/docs/guides/connect-alert-monitors.md)
for both heartbeats and the five public monitors.
