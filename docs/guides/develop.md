# Develop

How a change is made to the relay: the toolchain, the loop, the gate every change passes, and which files a change opens.

## The toolchain

Bun 1.5.0 installs the dependencies and compiles the service. Node 24 runs Vitest and the quality tools. Every relative import carries its `.js` extension. Two `@jterrazz` devDependencies carry the toolchain, and nothing else is configured directly:

- **`@jterrazz/typescript`**: tsrs, Oxlint with tsrs-lint, Oxfmt, knip, the docs and names gates and mutation testing, behind `typescript check`, `fix` and `mutation`.
- **`@jterrazz/test`**: the spec framework and its vitest projects, described in [Test](test.md).

`studio.config.ts` declares an `api` on `bun`, the `test()` preset, and the hexagonal layer map. `tsconfig.json`, `oxlint.config.ts`, `oxfmt.config.ts` and `vitest.config.ts` are derived from it: `typescript fix` writes them, `typescript check` refuses one that says anything else. The runtime dependencies are four: `hono` and `@hono/node-server` for the server, `zod` for the webhook and the environment, `@jterrazz/telemetry` for the logger and the OTLP export.

## The loop

```bash
make install    # bun install --frozen-lockfile
bun run dev     # Bun watch mode, with SLACK_BOT_TOKEN and SLACK_CHANNEL_ID (both severities) in the environment
make build      # compile src/index.ts into dist/server
make lint       # typescript check, the gate below
make fix        # typescript fix: formats, sorts, applies the safe fixes
make test       # typescript test: the module tests and the api specs
make check      # lint, test, mutation: the whole verdict
```

`bun run dev` posts to a real Slack channel: point `SLACK_CHANNEL_ID` at a test channel and invite the bot there; both severities fall back to it. A notification can be sent by hand with `curl -X POST localhost:8080/grafana -H 'content-type: application/json' -d @specs/api/grafana/create/__requests__/firing.json`.

## The gate

`make check` is what CI runs ([Release](release.md)). The debt is zero, and stays there: no `.studio/` ledger, so any new finding fails the gate, and a finding is fixed where it stands. The hexagonal map holds `domain/` to no other layer and `application/` to no infrastructure; `composition/` is the one layer that builds an adapter, and only `src/index.ts` and the api runner import it. Every comment opens with its kind (`invariant:`, `hazard:`, `outside:`, `value:`), and every build, test and mutation product lives under `.artifacts/`.

## Where a change goes

| Change                              | Files                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| What the message says or looks like | `src/application/messages/alert-message.ts`, and its module test; the derivations it reads are in `src/domain/alert/` |
| When to post, edit or reply         | `src/application/use-cases/relay-alerts.use-case.ts`, and its module test on the Slack fake                           |
| A field read from Grafana           | the zod schema in `src/infrastructure/inbound/server/grafana/grafana-notification.ts`, then the domain `Alert`        |
| A Slack method                      | `SlackPort` in `src/application/ports/outbound/slack.port.ts`, `SlackWebApi`, and the fake in `specs/api/__setup__/`  |
| An environment variable             | `environment-configuration.ts`, the `Configuration` port, and [Configuration](../reference/configuration.md)          |

A message format change is the relay's to make; what each element is for is fixed by ADR-028 in the infrastructure repository, and [Architecture](../concepts/architecture.md#the-message) moves with it.

## Related

- [Architecture](../concepts/architecture.md): the layers a change lands in.
- [Test](test.md): what proves it.
- [Release](release.md): what happens once it merges.

## Traces

Grafana requests carry the parent context. Slack and heartbeat calls have local client spans. Neither receives trace headers. The heartbeat address, request headers and payload stay out of telemetry. The health route bypasses tracing.
