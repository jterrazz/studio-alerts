import { describe, expect, test } from 'vitest';

import { RelayAlertsUseCase } from '../../../../application/use-cases/relay-alerts.use-case.js';
import { firingAlert, resolvedAlert } from '../../../../domain/alert/__tests__/alert.fixtures.js';
import { firingMessage, resolutionReply, resolvedMessage } from '../alert-message.js';
import { slackIncidents } from '../incident-channel.js';
import { buriedUnder, MARK, POSTED_TS, relayOver } from './incident-channel.fixtures.js';

// value: 08:00 UTC, the fixtures' start, minus the minute of clock drift the lookup reads back.
const OLDEST = 1_792_915_140;

const CRITICAL = 'C0CRITICAL';

const WARNING = 'C0WARNING';

const FIRST_PAGE = {
    channel: CRITICAL,
    method: 'readHistory',
    query: { cursor: undefined, oldest: OLDEST },
};

const budget = new AbortController().signal;

describe('slackIncidents', () => {
    test('a firing alert with no message for its incident is posted, pinging the channel', async () => {
        // Given - an empty channel
        const { relay, slack } = relayOver();

        // Then - one lookup, then one post that opens the incident
        await expect(relay.execute([firingAlert()], budget)).resolves.toStrictEqual({
            failed: 0,
            relayed: 1,
        });
        expect(slack.calls).toStrictEqual([
            FIRST_PAGE,
            {
                channel: CRITICAL,
                message: firingMessage(firingAlert(), { firstPost: true }),
                method: 'post',
            },
        ]);
    });

    test('a firing alert whose incident is already posted refreshes that message, without pinging', async () => {
        // Given - the incident's message, posted while it fired
        const { relay, slack } = relayOver({ mark: { ...MARK, status: 'firing' }, ts: POSTED_TS });

        // Then - the message updated in place, no new post
        await expect(relay.execute([firingAlert()], budget)).resolves.toStrictEqual({
            failed: 0,
            relayed: 1,
        });
        expect(slack.calls).toStrictEqual([
            FIRST_PAGE,
            {
                channel: CRITICAL,
                message: firingMessage(firingAlert(), { firstPost: false }),
                method: 'update',
                ts: POSTED_TS,
            },
        ]);
    });

    test('a firing alert of a new incident of the same series is a new message', async () => {
        // Given - yesterday's incident of the series, another series, and a message of no incident
        const { relay, slack } = relayOver(
            {
                mark: { ...MARK, startsAt: '2026-10-24T08:00:00.000Z', status: 'resolved' },
                ts: '1792828801.000100',
            },
            {
                mark: { ...MARK, fingerprint: 'another', status: 'firing' },
                ts: '1792915202.000100',
            },
            { ts: '1792915203.000100' },
        );

        await relay.execute([firingAlert()], budget);

        // Then - none of them is the incident's: a new message opens it
        expect(slack.calls.at(-1)).toStrictEqual({
            channel: CRITICAL,
            message: firingMessage(firingAlert(), { firstPost: true }),
            method: 'post',
        });
    });

    test('a resolved alert whose incident is posted turns the message green, then records the resolution in its thread', async () => {
        // Given - the incident's message, still firing
        const { relay, slack } = relayOver({ mark: { ...MARK, status: 'firing' }, ts: POSTED_TS });

        // Then - the message updated, then one reply in its thread
        await expect(relay.execute([resolvedAlert()], budget)).resolves.toStrictEqual({
            failed: 0,
            relayed: 1,
        });
        expect(slack.calls).toStrictEqual([
            FIRST_PAGE,
            {
                channel: CRITICAL,
                message: {
                    ...resolvedMessage(resolvedAlert()),
                    mark: { ...MARK, status: 'reply-pending' },
                },
                method: 'update',
                ts: POSTED_TS,
            },
            {
                channel: CRITICAL,
                message: resolutionReply(resolvedAlert()),
                method: 'post',
                threadTs: POSTED_TS,
            },
            {
                channel: CRITICAL,
                message: resolvedMessage(resolvedAlert()),
                method: 'update',
                ts: POSTED_TS,
            },
        ]);
    });

    test('a resolution resent once its message is resolved leaves the thread with its one reply', async () => {
        // Given - the incident's message, already resolved by an earlier delivery
        const { relay, slack } = relayOver({
            mark: { ...MARK, status: 'resolved' },
            ts: POSTED_TS,
        });

        await relay.execute([resolvedAlert()], budget);

        // Then - no second reply or edit
        expect(slack.calls).toStrictEqual([FIRST_PAGE]);
    });

    test('a resolved alert whose incident was never posted is posted resolved', async () => {
        // Given - an empty channel: the relay was down when the alert fired
        const { relay, slack } = relayOver();

        await relay.execute([resolvedAlert()], budget);

        // Then - the resolved form, as a new message
        expect(slack.calls).toStrictEqual([
            FIRST_PAGE,
            { channel: CRITICAL, message: resolvedMessage(resolvedAlert()), method: 'post' },
        ]);
    });

    test('the lookup reads page after page, by the cursor of the one before', async () => {
        // Given - the incident's message on the second page
        const { relay, slack } = buriedUnder(1);

        await relay.execute([firingAlert()], budget);

        // Then - two pages read, then the message updated
        expect(slack.calls).toStrictEqual([
            FIRST_PAGE,
            { channel: CRITICAL, method: 'readHistory', query: { cursor: '1', oldest: OLDEST } },
            {
                channel: CRITICAL,
                message: firingMessage(firingAlert(), { firstPost: false }),
                method: 'update',
                ts: POSTED_TS,
            },
        ]);
    });

    test('a stalled history cannot turn an existing incident into a second opening', async () => {
        // Given - the incident exists but two empty pages send the reader to the same cursor
        const { logger, relay, slack } = relayOver({
            mark: { ...MARK, status: 'firing' },
            ts: POSTED_TS,
        });
        slack.pageSize = 0;

        // When - the channel recovers before the webhook is retried
        const failed = await relay.execute([firingAlert()], budget);
        slack.pageSize = 1;
        const recovered = await relay.execute([firingAlert()], budget);

        // Then - the failed lookup touched nothing and the retry edits the original message
        expect(failed).toStrictEqual({ failed: 1, relayed: 0 });
        expect(logger.errors[0]?.meta?.error).toMatchObject({
            name: 'SlackError',
            message: 'Slack conversations.history failed: History cursor repeated',
        });
        expect(recovered).toStrictEqual({ failed: 0, relayed: 1 });
        expect(slack.calls.filter((call) => call.method !== 'readHistory')).toStrictEqual([
            {
                channel: CRITICAL,
                message: firingMessage(firingAlert(), { firstPost: false }),
                method: 'update',
                ts: POSTED_TS,
            },
        ]);
    });

    test('the lookup finds a message on the fifth page', async () => {
        // Given - the incident's message on the fifth page
        const { relay, slack } = buriedUnder(4);

        await relay.execute([firingAlert()], budget);

        // Then - five pages read, and the message found
        expect(slack.calls.map(({ method }) => method)).toStrictEqual([
            ...Array.from({ length: 5 }, () => 'readHistory'),
            'update',
        ]);
    });

    test('the lookup stops after five pages, and treats the incident as unposted', async () => {
        // Given - the incident's message on the sixth page
        const { relay, slack } = buriedUnder(5);

        await relay.execute([firingAlert()], budget);

        // Then - five pages read, then a new message
        expect(slack.calls.map(({ method }) => method)).toStrictEqual([
            ...Array.from({ length: 5 }, () => 'readHistory'),
            'post',
        ]);
    });

    test('a Slack failure fails the alert it hit, logged, and the others are still relayed', async () => {
        // Given - Slack refusing updates, one alert to update and one to post
        const { logger, relay, slack } = relayOver({
            mark: { ...MARK, status: 'firing' },
            ts: POSTED_TS,
        });
        slack.refuses = 'update';

        const outcome = await relay.execute(
            [firingAlert(), firingAlert({ fingerprint: 'other' })],
            budget,
        );

        // Then - one failed and logged, the other posted after it
        expect([outcome, logger.errors, slack.calls.at(-1)?.method]).toStrictEqual([
            { failed: 1, relayed: 1 },
            [
                {
                    message: 'Alert not relayed to Slack',
                    meta: {
                        error: new Error('Slack update failed: channel_not_found'),
                        fingerprint: 'a1b2c3d4e5f60718',
                        status: 'firing',
                    },
                },
            ],
            'post',
        ]);
    });

    test('the lookup stops at the page holding the message, however many follow', async () => {
        // Given - the incident's message on the first of two pages
        const { relay, slack } = relayOver(
            { ts: '1792915200.000100' },
            { mark: { ...MARK, status: 'firing' }, ts: POSTED_TS },
        );
        slack.pageSize = 1;

        await relay.execute([firingAlert()], budget);

        // Then - one page read, then the message updated
        expect(slack.calls.map(({ method }) => method)).toStrictEqual(['readHistory', 'update']);
    });

    test('a Slack failure in the lookup fails the alert before anything is posted', async () => {
        // Given - Slack refusing to read the channel
        const { relay, slack } = relayOver();
        slack.refuses = 'readHistory';

        // Then - the alert failed, and nothing written
        await expect(relay.execute([firingAlert()], budget)).resolves.toStrictEqual({
            failed: 1,
            relayed: 0,
        });
        expect(slack.calls).toStrictEqual([FIRST_PAGE]);
    });

    test('a warning lives in the warning channel: looked up, posted and resolved there', async () => {
        // Given - a warning of the series already posted in the warning channel, and a critical copy elsewhere
        const { relay, slack } = relayOver({ mark: { ...MARK, status: 'firing' }, ts: POSTED_TS });
        slack.holds(WARNING, { mark: { ...MARK, status: 'firing' }, ts: '1792915209.000100' });
        const warning = resolvedAlert({
            labels: { alertname: 'Disk almost full', severity: 'warning' },
        });

        await relay.execute([warning], budget);

        // Then - every call names the warning channel, the reply included
        expect(slack.calls).toStrictEqual([
            { ...FIRST_PAGE, channel: WARNING },
            {
                channel: WARNING,
                message: {
                    ...resolvedMessage(warning),
                    mark: { ...MARK, status: 'reply-pending' },
                },
                method: 'update',
                ts: '1792915209.000100',
            },
            {
                channel: WARNING,
                message: resolutionReply(warning),
                method: 'post',
                threadTs: '1792915209.000100',
            },
            {
                channel: WARNING,
                message: resolvedMessage(warning),
                method: 'update',
                ts: '1792915209.000100',
            },
        ]);
    });

    test('a critical alert and a warning of one notification each go to their own channel', async () => {
        // Given - two empty channels, and a notification holding one alert of each severity
        const { relay, slack } = relayOver();
        const warning = firingAlert({
            fingerprint: 'f0e1d2c3b4a59687',
            labels: { alertname: 'Disk almost full', severity: 'warning' },
        });

        await relay.execute([firingAlert(), warning], budget);

        // Then - the critical alert read and posted in its channel, the warning in its own
        expect(slack.calls.map(({ channel, method }) => [method, channel])).toStrictEqual([
            ['readHistory', CRITICAL],
            ['post', CRITICAL],
            ['readHistory', WARNING],
            ['post', WARNING],
        ]);
    });

    test('a late opening cannot reopen a resolved incident', async () => {
        // Given - a late opening cannot reopen a resolved incident
        const { relay, slack } = relayOver({
            mark: { ...MARK, status: 'resolved' },
            ts: POSTED_TS,
        });
        await relay.execute([firingAlert()], budget);
        // Then - verify the delivery outcome
        expect(slack.calls).toStrictEqual([FIRST_PAGE]);
    });

    test('a refused reply is resumed after restart, even across a late opening', async () => {
        // Given - a refused reply is resumed after restart, even across a late opening
        const { relay, slack, logger, metrics } = relayOver({
            mark: { ...MARK, status: 'firing' },
            ts: POSTED_TS,
        });
        slack.refuses = 'post';
        // Then - verify the delivery outcome
        await expect(relay.execute([resolvedAlert()], budget)).resolves.toStrictEqual({
            failed: 1,
            relayed: 0,
        });
        slack.refuses = undefined;
        const restarted = new RelayAlertsUseCase(
            slackIncidents(slack, { critical: CRITICAL, warning: WARNING }),
            logger,
            metrics,
        );
        await restarted.execute([firingAlert(), resolvedAlert(), resolvedAlert()], budget);
        expect(slack.calls.map((call) => call.method)).toStrictEqual([
            'readHistory',
            'update',
            'post',
            'readHistory',
            'readHistory',
            'post',
            'update',
            'readHistory',
        ]);
    });

    test('simultaneous deliveries serialize the lookup and post', async () => {
        // Given - simultaneous deliveries serialize the lookup and post
        const { relay, slack } = relayOver();
        await Promise.all([
            relay.execute([firingAlert()], budget),
            relay.execute([firingAlert()], budget),
        ]);
        // Then - verify the delivery outcome
        expect(slack.calls.map((call) => call.method)).toStrictEqual([
            'readHistory',
            'post',
            'readHistory',
            'update',
        ]);
    });
});
