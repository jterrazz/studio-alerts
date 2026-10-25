# Develop

How a change is made to the relay: the toolchain, the loop, the gate every change passes, and which files a change opens.

## The toolchain

Node 24 (`.nvmrc`, `engines.node`), npm, ES modules; every relative import carries its `.js` extension. Two `@jterrazz` devDependencies carry the toolchain, and nothing else is configured directly:

- **`@jterrazz/typescript`**: the build, tsc, oxlint, oxfmt, knip, the docs and names gates and mutation testing, behind `typescript build`, `check`, `fix` and `mutation`.
- **`@jterrazz/test`**: the spec framework and its vitest projects, described in [Test](test.md).

`jterrazz.config.ts` declares an `api` on `node`, the `test()` preset, and the hexagonal layer map. `tsconfig.json`, `oxlint.config.ts`, `oxfmt.config.ts` and `vitest.config.ts` are derived from it: `typescript fix` writes them, `typescript check` refuses one that says anything else. The runtime dependencies are four: `hono` and `@hono/node-server` for the server, `zod` for the webhook and the environment, `@jterrazz/telemetry` for the logger and the OTLP export.

`package-lock.json` holds `tsdown` at 0.23.1, below the 0.23.2 the toolchain's range would take: 0.23.2 pulls `rolldown-plugin-dts` 0.29 beta, whose tsgo check refuses the TypeScript 7 build `@jterrazz/typescript` 11.3 drives, and `typescript build` fails. The pin lives in the lockfile alone, never as a dependency of its own; refreshing the lockfile wholesale loses it until the toolchain moves.

## The loop

```bash
make install    # npm ci
npm run dev     # typescript dev, with SLACK_BOT_TOKEN and SLACK_CHANNEL_ID (both severities) in the environment
make build      # typescript build: dist/index.js
make lint       # typescript check, the gate below
make fix        # typescript fix: formats, sorts, applies the safe fixes
make test       # typescript test: the module tests and the api specs
make check      # lint, test, mutation: the whole verdict
```

`npm run dev` posts to a real Slack channel: point `SLACK_CHANNEL_ID` at a test channel and invite the bot there; both severities fall back to it. A notification can be sent by hand with `curl -X POST localhost:8080/grafana -H 'content-type: application/json' -d @specs/api/grafana/create/__requests__/firing.json`.

## The gate

`make check` is what CI runs ([Release](release.md)). The debt is zero, and stays there: no `.jterrazz/` ledger, so any new finding fails the gate, and a finding is fixed where it stands. The hexagonal map holds `domain/` to no other layer and `application/` to no infrastructure; `composition/` is the one layer that builds an adapter, and only `src/index.ts` and the api runner import it. Every comment opens with its kind (`invariant:`, `hazard:`, `outside:`, `value:`), and every build, test and mutation product lives under `.artifacts/`.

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
