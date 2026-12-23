# Release

Merge into `main`, and the new version is running a few minutes later. There is no number to choose and
no tag to push.

## What a merge does

1. **Your pull request was checked first**: the build, `make lint`, `make test` and mutation testing. The
   `.infrastructure/manifest.yaml` was tried too, so a mistake there shows before the merge.
2. **Merge.** The workflow Deploy checks the commit again, and compiles the service with Bun 1.5.0. The
   image holds one executable and no shell.
3. **The image is scanned and signed**, then rolled out. If the new version does not start, the previous
   one comes back.
4. **Open the run** in the Actions tab. It ends on:

    ```text
    Verified deployments: 1
    ```

A change that touches only `docs/` or a Markdown file at the root does not deploy. Every Sunday the
service is rebuilt all the same, to receive the fixes of its base image.

These steps are shared by every app. [Follow one commit through
them](https://github.com/jterrazz/studio-actions/blob/main/docs/concepts/architecture.md).

## Check that alerts still arrive

A service that answers is not proof that messages arrive. Look at two things:

- **Its health checks.** `relay-answers` calls `/health` each minute. `deliveries-succeed` fails if an alert
  did not reach Slack in the last 15 minutes.
- **The outside monitor.** It hears from the relay only when
  [the whole chain works](../concepts/architecture.md#who-watches-the-watcher).

## If it goes wrong

| You see                                                | It means                                           | Do this                                                     |
| ------------------------------------------------------ | -------------------------------------------------- | ----------------------------------------------------------- |
| The container never starts                             | A secret named in the manifest is not in the vault | Have the maintainer add it, then deploy again               |
| `Invalid environment: …` in the logs                   | A variable is missing or malformed                 | Read [Configuration](../reference/configuration.md)         |
| `not_in_channel`                                       | The bot was removed from a channel                 | Invite it again                                             |
| `Slack chat.postMessage failed: no answer (EAI_AGAIN)` | The name `slack.com` could not be found            | Check the network. Grafana may send the alert again         |
| Slack says that Deploy failed on `main`                | The run stopped on the way                         | Open the link: the red step says if the new version is live |

To go back, revert the commit and merge. The same steps run again.

## What it runs with

One container on port 8080, with 48 MiB of memory reserved and 128 MiB at most. Its disk is read-only. Only
Grafana may call it, and it may call only Slack, its monitor and the telemetry collector. On a stop signal,
it closes its port and lets the requests in progress finish.

Grafana calls `/grafana` on the service `studio-alerts`, port 8080, from inside the cluster. The port is
written in three places that must agree: this manifest, the rule that admits Grafana, and Grafana's own
contact point. The last two are in
[studio-infrastructure](https://github.com/jterrazz/studio-infrastructure).

## Update the shared pipeline

The three files in `.github/workflows/` name one full commit of studio-actions. Move the three together, to a
commit whose Self-test is green, then watch the next Deploy to its end.

## Next

- [Configuration](../reference/configuration.md) lists what the running service reads.
- [HTTP API](../reference/http-api.md) says what each answer means to Grafana.
