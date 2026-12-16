# studio-alerts

A relay between Grafana alerting and Slack. Grafana's Slack integration cannot edit a message, so every resolution lands as a second message; this relay receives Grafana's webhook and talks to the Slack Web API instead, so each incident is one message that turns from red to green when it resolves, with the resolution recorded in its thread.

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
