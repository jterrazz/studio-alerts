# studio-alert-relay

A relay between Grafana alerting and Slack. Grafana's Slack integration cannot edit a message, so every resolution lands as a second message; this relay receives Grafana's webhook and talks to the Slack Web API instead, so each incident is one message that turns from red to green when it resolves, with the resolution recorded in its thread.

```bash
make install
SLACK_BOT_TOKEN=xoxb-... SLACK_CHANNEL_ID=C0... npm run dev   # one channel for both severities
make check
```

The manual starts at [docs/README.md](docs/README.md).
