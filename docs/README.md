# The manual

Everything written about the relay lives here, cut by what the reader came to do. `README.md` at the root says what it is; `CLAUDE.md` routes an agent into this map; neither restates a page.

## Guides

| Page                         | For                                                                        |
| ---------------------------- | -------------------------------------------------------------------------- |
| [Develop](guides/develop.md) | The toolchain, the loop, the gate a change passes, where a new file goes   |
| [Test](guides/test.md)       | The module tests, the api specs, the Slack fake, what mutation measures    |
| [Release](guides/release.md) | How a merge into `main` becomes the running pod, and the URL Grafana calls |

## Concepts

| Page                                     | For                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Architecture](concepts/architecture.md) | Why the relay exists, the incident and its lookup, the message, the failures, the layers |

## Reference

| Page                                        | For                                                     |
| ------------------------------------------- | ------------------------------------------------------- |
| [Configuration](reference/configuration.md) | The environment variables, the Slack app, the secrets   |
| [HTTP API](reference/http-api.md)           | The two routes, and what each status code tells Grafana |

## Decisions

The decision that created the relay is ADR-028 of the infrastructure repository, linked from [Architecture](concepts/architecture.md#why-it-exists): it fixes what each element of a message is for, and leaves the format to this repository.
