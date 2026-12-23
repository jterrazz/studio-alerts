# Documentation map

Every page of the manual, by what you came to do.

## Do something

- [Develop](guides/develop.md): run it on your machine, send it an alert, and find the file to
  change.
- [Test](guides/test.md): what the tests prove, and what only production can.
- [Release](guides/release.md): how a merge reaches the cluster, and how to check that it did.

## Understand

- [Architecture](concepts/architecture.md): one incident from start to end, and what happens when
  Slack is down.

## Look up

- [The message](reference/message.md): every part of it, and the Grafana label it comes from.
- [Configuration](reference/configuration.md): the variables, and the Slack app's rights.
- [HTTP API](reference/http-api.md): the two routes, and what each answer tells Grafana.

## Decisions

The choice to have this service was made in the infrastructure repository:
[An alert is one Slack message that resolves in place](https://github.com/jterrazz/studio-infrastructure/blob/main/docs/decisions/028-an-alert-is-one-slack-message-that-resolves-in-place.md).
