# Test

What proves a change here: module tests for the rules, api specs for the HTTP surface, both against an in-memory Slack, and mutation testing over both.

## The two projects

`vitest.config.ts` is derived from the `test()` preset, which reads the projects off the tree. `make test` runs both through `typescript test`; a single file is `npx vitest --run <path>`.

| Project | Collects                     | Proves                                                                                                                           |
| ------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `unit`  | `src/**/__tests__/*.test.ts` | one module: the title, the environment, the duration, the escaping, the blocks, the use case, the Slack adapter, the environment |
| `api`   | `specs/api/**/*.spec.ts`     | a request against the composed app, the whole response compared                                                                  |

A module test has one `describe`, titled with its subject, and every test narrates itself with `// Given -` and `// Then -`, building its own Given: no `beforeEach`. Shared alerts come from `src/domain/alert/__tests__/alert.fixtures.ts`: a critical alert of signews-api firing since 08:00 UTC, every field filled, and the same alert resolved at 09:25.

## The Slack fake

`specs/api/__setup__/slack.adapter.ts` is `TestSlack`, a `SlackPort` in memory: it records every call in order with the channel it named (`calls`), serves each channel's messages newest first by pages of `pageSize` with a numeric cursor, places a message in a channel as if posted before the test (`holds`), and refuses one method on demand (`refuses`), as Slack does with `ok: false`. The use case's module test and the api specs both stand on it, so the lookup, the edit, the reply and the 502 are proven against one workspace model, and so is which channel each severity lands in.

The api runner, `specs/api/api.specification.ts`, composes the app with a literal configuration and hands `testSlack` in place of the Slack port through `compose(configuration, { slack })`. The runner is evaluated again before each spec file, so the fake is fresh per file, and each test resets it in its own Given. A spec's request is Grafana's own payload, unknown fields included: `specs/api/grafana/create/__requests__/firing.json`, which two spec files send, and the resolved notification written in the one test that sends it.

`SlackWebApi` itself is proven by its module test against a scripted `fetch`: the JSON body of each write, the query string of a history read, the metadata both ways, `ok: false`, an HTTP error, the one `Retry-After` wait, and the one resend of a call that got no answer, never of a post Slack may have taken.

## What mutation measures

`make check` ends on `typescript mutation`: the module tests against mutants of the sources they test, then the whole suite against what they leave. A survivor fails the gate; the fix is an assertion of what the line decides, and a mutant no behaviour can tell apart is declared where it stands, `// Stryker disable next-line <mutator>: <why>` (one, in `alert-environment.ts`).

## What nothing here proves

- **No test reaches Slack.** The wire format is proven against what the adapter sends, not against what Slack accepts: a Block Kit shape Slack refuses (`invalid_blocks`) is caught in production, where it answers Grafana 502 and logs the error.
- **No test runs Grafana.** The payloads are written from Grafana's documented webhook format; a field Grafana renames is caught by the 400 it causes.
- **No test runs the production wiring.** The specs hand `compose()` their own configuration and Slack; `configurationFrom(process.env)` is proven by its own module test.

## Related

- [Develop](develop.md): the gate the suite runs inside.
- [Architecture](../concepts/architecture.md): the behaviour the tests pin.
