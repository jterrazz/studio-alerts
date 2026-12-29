# One incident, one message

An incident has a beginning and an end, so it deserves one message that lives as long as it
does. Here is how one goes through the relay, and what happens when something breaks on the way.

## From red to green

At 8:00, `signews-api` slows down. Its event loop, the queue where a Node.js program handles its
work, is blocked. Grafana notices and calls the relay.

1. **The relay reads the alert.** The rule says `severity: critical`, so everything will happen in
   the critical channel.
2. **It looks for this incident in the channel**, and finds nothing. It posts a red message and pings
   the people who are there.
3. **Grafana calls again** later, because the problem is still there. This time the message exists.
   The relay edits it with the latest value. Nobody is pinged again.
4. **At 9:25 the problem ends.** The message turns green and says _Lasted 1 h 25 min_. A reply in its
   thread gives the time, because Slack does not show when a message was edited.

Grafana may send several alerts in one call. Each is handled on its own, so one that fails does not
stop the others.

### What it does in each case

| The alert | Its message          | The relay                                                    |
| --------- | -------------------- | ------------------------------------------------------------ |
| Firing    | Not there            | Posts it                                                     |
| Firing    | Red                  | Edits it with the new value, without a ping                  |
| Resolved  | Red                  | Turns it green, then replies in its thread                   |
| Resolved  | Green, reply missing | Posts the missing reply                                      |
| Resolved  | Not there            | Posts a green message, so that the incident still has an end |
| Either    | Green, reply posted  | Does nothing                                                 |

## What makes two alerts the same incident

Two facts together:

- **The fingerprint**, Grafana's code for one rule on one thing being watched.
- **The start time.** If `signews-api` slows down again at 14:00, the fingerprint is the same. The
  start is not, so it is a new incident with a new message.

## The channel is the memory

The relay stores nothing. Each message it posts carries a mark, invisible to people, with the
fingerprint, the start time and the state. To find a message, the relay reads the channel back:

- **It starts one minute before the incident did.** Grafana and Slack have two clocks, and they do not
  quite agree.
- **It stops after a thousand messages**, five pages of 200. Beyond that, it treats the incident as
  new. An alert channel with a thousand messages in one incident has a bigger problem.

If the same cursor comes back twice, the relay stops and reports a failed delivery. An incomplete
lookup could otherwise open a duplicate incident. The adapter also rejects a missing or blank
message ID. After a restart, the next notification reads the channel again.

## Two channels, because two behaviours

A critical alert should wake someone. A warning can wait until after lunch. Slack sets notifications
per channel, never per message, so each kind has its own channel. Mute one, let the other ring.

An incident lives its whole life in one of them. If someone changes a rule's severity while its
incident is open, the relay looks in the other channel and opens a second message. That is rare, and
accepted.

## When Grafana itself cannot measure

If a data source goes down, every rule that reads it fails at once. That could be twenty messages for
one cause. The relay sends one warning per source for each call, with the list of affected rules. A
rule that finds no data gets a warning of its own.

Neither shows a value nor pings anyone: nothing was measured, so nothing is known to be critical.
That warning takes its identity from the first alert still firing, so if the list changes, a second
message can appear.

## When Slack does not answer

The relay tries again once, when it is safe:

- **Slack says "too fast"** (429). The relay waits as long as Slack asks, then tries again. It gives up
  if Slack asks for more than 25 seconds.
- **Nothing comes back**, after 10 seconds or because the connection failed. The relay tries again
  half a second later, but never sends a _new_ message twice if Slack may have received it. Two
  messages for one incident is the problem it was built to solve.

If it still fails, Grafana receives a `502` and may send the alert again later. The reply in the
thread survives this: the message stays marked `reply-pending` until the reply is posted, even through
a restart.

Two limits remain. An incident that both starts and ends while Slack is down can leave no trace. And
if Slack accepts a reply but its answer is lost, the reply can appear twice.

Grafana stops listening after 30 seconds. The webhook gives the relay 25 seconds, including the
time spent waiting for an earlier call about the same incident. An expired call reports a failure
and skips any queued work. A send in progress keeps its place until it settles, so a later lookup
cannot run ahead of it.

## Who watches the watcher

Alerts about the relay go through the relay. If it is down, they stay with it.

So Grafana holds one alert that always fires, only to prove the chain works. When it arrives, the relay
checks that it is less than two minutes old, that Slack accepts its token, and that it can read both
channels. Then it calls [Better
Stack](https://github.com/jterrazz/studio-infrastructure/blob/main/docs/reference/outside.md#better-stack), a monitor outside the cluster. No call for too long, and Better
Stack warns the maintainer by its own means.

This proves the path up to Slack's door. It does not prove that a new message was posted.

A health check never asks about Slack either. Restarting the relay would not repair Slack, and would
drop the alerts it is handling.

## Where the code lives

```text
src/
├─ domain/          what an alert is
├─ application/     what to do with it
│  ├─ use-cases/    post, edit or reply
│  └─ ports/        what it needs
├─ infrastructure/
│  ├─ inbound/      Grafana webhook
│  └─ outbound/     Slack and heartbeat
├─ composition/     puts it together
└─ index.ts         starts and stops it
```

The use case works with a message for one incident. An absent message can be posted. An existing
message can be edited or receive a reply. The Slack adapter chooses the channel, follows history,
and binds the message ID to these actions. `incident-channel.port.ts` describes this contract.

All parts are assembled in one file, `src/composition/compose.ts`, as
[the composition root](https://github.com/jterrazz/package-typescript/blob/main/docs/concepts/the-composition-root.md)
explains. The process calls `app.start()` to open the configured listener. The Slack settings and
heartbeat destination stay inside the graph.

## Next

- [The message](../reference/message.md) shows each part of it, and where its text comes from.
- [Develop](../guides/develop.md) lets you watch an incident open and close in your own channel.
