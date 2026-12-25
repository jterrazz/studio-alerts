# Constitution

What I, the maintainer, expect of Studio alerts. Only I change this page: an agent may question it, never edit it.
When the code disagrees with it, the code is wrong.

An article marked _To confirm_ was understood from the project, and waits for my word.

## Why it exists

Eleven messages in a channel do not tell me what is broken. This service gives me one message per incident, red then green.

## What I expect

1. **One incident, one message.** It changes in place, and its story stays in its thread.
2. **Only the critical rings.** The rest waits until I look. _To confirm._
3. **A lost alert is worse than a late one.** If Slack does not answer, it tries again. _To confirm._

## What I refuse

4. **No noise.** A message I cannot act on should not exist.

## Where it goes

5. **It stays small.** If Grafana learns to do it, we remove this service. _To confirm._

## Where it stops

6. **It relays, it does not judge.** What deserves an alert is decided in the infrastructure. _To confirm._
