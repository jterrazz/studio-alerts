# Release

How a change reaches the cluster. There is no version to cut: the relay ships as a Docker image, and merging into `main` is the release.

## What a merge runs

1. **The gate.** `.github/workflows/validate.yaml` runs the shared `studio-actions` validate workflow on every pull request into `main`: the same `make check` the [Develop](develop.md) loop ends on.
2. **The image.** `.github/workflows/build-and-deploy.yaml` runs `studio-actions`' `release-docker` workflow on every push to `main`: it builds `studio-alerts` from the `Dockerfile` (`npm ci`, `npm run build`, then the production dependencies alone, on `node:24-alpine`, as a non-root user) and pushes it to the platform registry.
3. **The rollout.** The same workflow deploys `.infrastructure/application.yaml` through the platform's `app` chart, as the repository's GitHub OIDC identity: namespace `studio-alerts` (a shared app: one release for every environment's alerts, `scope: shared`), port 8080, 10m CPU and 48Mi requested (128Mi limit), the three probes on `/health`, the bot token and the two severity channels synced from Infisical `/studio-alerts` (env `prod`), the `telemetry` capability it `uses`, and a NetworkPolicy that admits `platform-telemetry`, Grafana's namespace. The manifest's root `branch: main` is what deploys it; a `v*` tag would build an image and deploy nothing.

## The URL Grafana calls

The relay has no ingress. The chart's Service is `ClusterIP` on port 80, targeting the pod's 8080, so Grafana's webhook contact point calls:

```text
http://studio-alerts.studio-alerts.svc.cluster.local/grafana
```

The NetworkPolicy is written on pod ports: the relay admits `platform-telemetry` on 8080, and Grafana's own egress rule, in the infrastructure repository, opens `studio-alerts` on 8080 too, never 80. The contact point, the notification policy and the fallback route for alerts about the relay are the infrastructure repository's ([ADR-028](https://github.com/jterrazz/studio-infrastructure/blob/main/docs/decisions/028-an-alert-is-one-slack-message-that-resolves-in-place.md)).

## What the process does at startup

The image runs `node --enable-source-maps --import @jterrazz/telemetry/register dist/index.js`, node as PID 1 so SIGTERM reaches it: the register import starts the OpenTelemetry SDK when `OTEL_EXPORTER_OTLP_ENDPOINT` is set, the environment is read (a missing Slack variable exits 1 before the port opens), the server listens, and SIGTERM closes it. The image's own health check calls `GET /health`.

## Related

- [Configuration](../reference/configuration.md): the environment the deployed process reads.
- [HTTP API](../reference/http-api.md): what Grafana reads in each status code.
