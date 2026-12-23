# Test

Prove your change without a Slack account: the tests use a Slack that lives in memory.

## Run them

```sh
make test
```

One file only:

```sh
npx vitest --run specs/api/grafana/create/relay.spec.ts
```

| Where                        | What it proves                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `src/**/__tests__/*.test.ts` | One piece alone: a title, a duration, the look of a message, one call to Slack                      |
| `specs/api/**/*.spec.ts`     | A whole request, from what Grafana sends to what Slack receives and what Grafana gets back           |

## Write one

A test tells a story in comments, from what is given to what must follow. This one is in
`failures.spec.ts`:

```ts
// Given - Slack refuses every post
testSlack.reset();
testSlack.refuses = 'post';

const result = await api.post(
    '/grafana',
    file('./__requests__/firing.json'),
);

// Then - 502, counting the alert that failed
expect(result.response).toMatch(`
    HTTP/1.1 502 Bad Gateway
    content-type: application/json

    {"failed": 1, "relayed": 0}
`);
```

Each test prepares everything it needs, with no shared setup, so you can read it alone.

### The Slack in memory

`TestSlack`, in `specs/api/__setup__/slack.adapter.ts`, behaves like a small workspace:

| You write                        | It does                                                         |
| -------------------------------- | --------------------------------------------------------------- |
| `testSlack.reset()`              | Empties every channel                                           |
| `testSlack.holds(channel, …)`    | Puts a message there, as if posted earlier                      |
| `testSlack.refuses = 'post'`     | Refuses that call, as Slack does                                |
| `testSlack.pageSize = 2`         | Returns the history two messages at a time                      |
| `testSlack.calls`                | Lists what the relay asked, in order, and in which channel      |

For a ready-made alert, take one from `src/domain/alert/__tests__/alert.fixtures.ts`.

## Does a test really look at that line?

`make mutation` changes your code in small ways, one at a time, and expects a test to fail each time. If
none does, that line could be wrong without anyone knowing. Add the missing assertion.

Now and then a change makes no difference at all. Say so on the spot, with the reason:
`// Stryker disable next-line <mutator>: <why>`. There is one today, in `alert-environment.ts`.

## What no test here proves

- **That Slack accepts the message.** Tests check what is sent. If Slack refuses a block, it shows in
  production, as `invalid_blocks` in the logs and a 502 to Grafana. After changing a message, [send it to
  a real channel](develop.md#run-it).
- **That Grafana still sends the same fields.** If it renames one the relay needs, the answer becomes a 400.
- **That production's own variables are right.** The service refuses to start if they are not.

## Next

- [Release](release.md) takes your change to production.
- [Architecture](../concepts/architecture.md) explains the behaviour these tests protect.
