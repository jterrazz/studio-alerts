# Release

Check keeps its pull request status for changes confined to the manual or
root Markdown. It stops after reading the diff and the merge skips Deploy.
Delivery files alone skip mutation.

How a change reaches the cluster. There is no version to cut: the relay ships as a Docker image, and merging into `main` is the release.

## What a merge runs

1. **The gate.** `.github/workflows/check.yaml` runs the shared `studio-actions` check workflow on every pull request into `main`: the [Develop](develop.md) loop for code changes.
2. **The image.** Bun 1.5.0 compiles the service ahead of time. The distroless image contains the trimmed executable. The shared scan includes the dependencies in `bun.lock`.
3. **The rollout.** The same workflow deploys `.infrastructure/manifest.yaml` through the platform's manifest chart, as the repository's GitHub OIDC identity: namespace `studio-alerts-prod`, port 8080, 10m CPU and 48Mi requested (128Mi limit), the three probes on `/health`, the bot token and the two severity channels synced from the app's Infisical folder (env `prod`; `/applications/studio-alerts`, a path the chart derives from the app's name and the manifest never writes), the `telemetry` capability and the internet it `consumes`, and a NetworkPolicy that admits Grafana's pods alone (`exposes … to: [grafana]`). The manifest's `environments.prod.deploy: push` is what deploys it; a `v*` tag runs nothing. The workflow renders the manifest with the chart before it builds anything, and the pull request's check does too, so a manifest the chart refuses never reaches the cluster.

## The URL Grafana calls

The relay has no ingress. The chart's Service is `ClusterIP` on the pod's own port, 8080, so Grafana's webhook contact point calls:

```text
http://studio-alerts.studio-alerts-prod.svc.cluster.local:8080/grafana
```

One number everywhere: the Service, the NetworkPolicy that admits Grafana and Grafana's own egress rule, in the infrastructure repository, all say 8080. The relay contact points and notification policy are the infrastructure repository's ([ADR-028](https://github.com/jterrazz/studio-infrastructure/blob/main/docs/decisions/028-an-alert-is-one-slack-message-that-resolves-in-place.md)).

## What the platform watches

The manifest's `health.checks` are what the platform's prober asserts, beside the kubelet's probes: `relay-answers` (`GET /health` through the Service) and `deliveries-succeed`, which fails when an alert did not reach Slack in the last 15 minutes. The second reads `studio_alerts_deliveries_total{outcome="failed"}`, the counter the relay increments once per alert of a notification, `ok` or `failed`, exported over OTLP like its logs and traces. A stopped relay cannot report its own outage. Verify the external heartbeat independently.

## What the process does at startup

The executable runs as PID 1 and closes the listener on SIGTERM. It imports `@jterrazz/telemetry/register` before the app. The HTTP listener and Slack calls create explicit spans. The heartbeat uses plain fetch to keep the private URL out of telemetry. The platform probes `GET /health`.

## Related

- [Configuration](../reference/configuration.md): the environment the deployed process reads.
- [HTTP API](../reference/http-api.md): what Grafana reads in each status code.

## Updating shared actions

Keep every studio-actions reference at the same full commit SHA. Check the
shared Self-test before moving the pins together. Verify the build, scan
and rollout digests in the Deploy summary after the merge.

## Release evidence

The platform assigns the namespace and RoleBinding before the first release.
The pinned manifest chart runs the application with a read-only root. Use the bounded `/tmp`
mount for scratch files and declared volumes for persistent data.

Scan signs the digest, commit and hashes of the CycloneDX inventory and
BuildKit provenance with Cosign. Deploy verifies that statement before Helm
runs. The workflow retains the proof artifact for 30 days.

Verify records a successful digest per environment. Pruning keeps the
two most recent verified runs and live revisions across environments.
Warn covers failed Deploy runs from main. A release triggered directly
by a tag needs a separate check of its run and production digest.
