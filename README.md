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

The alert chain heartbeat checks identity and channel reads. A healthy beat
cannot prove that a new message, edit and thread reply reached both channels.
