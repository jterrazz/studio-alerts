# Agent brief: studio-alerts

**Read [the constitution](CONSTITUTION.md) first.** It says what the maintainer expects of this project, and it wins
over the code and every other page. Never edit it: when a task goes against it, stop and ask.

A stateless relay between Grafana alerting and Slack: Grafana's webhook in, the Slack Web API out, one message per incident that turns green when it resolves. This file **routes**; it does not restate what the manual already says.

## Where knowledge lives (route here first)

The manual is [`docs/README.md`](docs/README.md), the map, one row per page. Start there, and link into it rather than copying out of it. `README.md` is the front door.

| Working on                                                   | Read                              |
| ------------------------------------------------------------ | --------------------------------- |
| Why the relay exists, the lookup, the failures               | `docs/concepts/architecture.md`   |
| Toolchain, the loop, the gate, where a new file goes         | `docs/guides/develop.md`          |
| The module tests, the api specs, the Slack fake              | `docs/guides/test.md`             |
| CI, the image, the deployment, the URL Grafana calls         | `docs/guides/release.md`          |
| Env vars, the Slack app, the secrets                         | `docs/reference/configuration.md` |
| What each part of a Slack message is, and its Grafana source | `docs/reference/message.md`       |
| Routes and the status codes Grafana reads                    | `docs/reference/http-api.md`      |

## Standing rule

A change that adds or moves knowledge goes into the manual: a `docs/` page, or the README front door. This file only ever gains a routing-table row, and never a paragraph explaining what a page already explains.
