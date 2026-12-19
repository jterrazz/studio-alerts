import { describe, expect, test, vi } from 'vitest';

import type { SlackAttachment } from '../../../../application/ports/outbound/slack.port.js';
import { SlackError } from '../slack-error.js';
import { SlackWebApi } from '../slack-web-api.js';
import type { Transport } from '../slack-web-api.js';

type Sent = { body: unknown; headers: unknown; method: unknown; signal: boolean; url: unknown };

function slackAnswering(...replies: (Error | Response)[]) {
    const sent: Sent[] = [];
    const waited: number[] = [];
    const transport: Transport = {
        fetch: async (url, init) => {
            sent.push({
                body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
                headers: init?.headers,
                method: init?.method,
                signal: init?.signal instanceof AbortSignal,
                url: typeof url === 'string' ? url : null,
            });
            const reply = replies.shift();
            if (reply === undefined) {
                throw new Error('no reply left');
            }
            if (reply instanceof Error) {
                throw reply;
            }
            return await Promise.resolve(reply);
        },
        wait: async (milliseconds) => {
            waited.push(milliseconds);
            await Promise.resolve();
        },
    };
    const slack = new SlackWebApi('xoxb-test', transport);

    return { sent, slack, waited };
}

const ok = (body: Record<string, unknown> = {}): Response => Response.json({ ok: true, ...body });

const limited = (retryAfter?: string): Response =>
    new Response('', {
        headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter },
        status: 429,
    });

// outside: Bun puts the system code on the fetch error itself.
const unanswered = (code: string): Error => Object.assign(new TypeError('fetch failed'), { code });

const timedOut = (): Error =>
    new DOMException('The operation was aborted due to timeout', 'TimeoutError');

const WRITE_HEADERS = {
    authorization: 'Bearer xoxb-test',
    'content-type': 'application/json; charset=utf-8',
};

const MARK = {
    fingerprint: 'a1b2',
    startsAt: '2026-10-25T08:00:00.000Z',
    status: 'firing',
} as const;

const METADATA = {
    event_payload: { fingerprint: 'a1b2', starts_at: '2026-10-25T08:00:00.000Z', status: 'firing' },
    event_type: 'grafana_alert',
};

const ATTACHMENT: SlackAttachment = {
    blocks: [{ text: { text: 'hi', type: 'mrkdwn' }, type: 'section' }],
    color: '#E01E5A',
    fallback: 'hi',
};

const HISTORY_URL =
    'https://slack.com/api/conversations.history?channel=C0ALERTS&include_all_metadata=true&limit=200';

describe('SlackWebApi', () => {
    test('a post carries the text, the attachment and the incident as metadata, and resolves to the ts', async () => {
        // Given - a Slack that accepts the post
        const { sent, slack } = slackAnswering(ok({ ts: '1792915201.000100' }));

        // Then - one JSON post to the channel, its ts returned
        await expect(
            slack.post('C0ALERTS', { attachment: ATTACHMENT, mark: MARK, text: 'hi' }),
        ).resolves.toBe('1792915201.000100');
        expect(sent).toStrictEqual([
            {
                body: {
                    attachments: [ATTACHMENT],
                    channel: 'C0ALERTS',
                    metadata: METADATA,
                    text: 'hi',
                },
                headers: WRITE_HEADERS,
                method: 'POST',
                signal: true,
                url: 'https://slack.com/api/chat.postMessage',
            },
        ]);
    });

    test('a reply goes into the thread of the channel it names, with neither attachment nor metadata', async () => {
        // Given - a Slack that accepts a reply in the warning channel
        const { sent, slack } = slackAnswering(ok({ ts: '1792920301.000100' }));

        await slack.post('C0WARNING', { text: 'Resolved' }, '1792915201.000100');

        // Then - the text alone, under the thread's ts
        expect(sent.map(({ body }) => body)).toStrictEqual([
            { channel: 'C0WARNING', text: 'Resolved', thread_ts: '1792915201.000100' },
        ]);
    });

    test('an update replaces the message at its ts', async () => {
        // Given - a Slack that accepts the edit
        const { sent, slack } = slackAnswering(ok({ ts: '1792915201.000100' }));

        await slack.update('C0ALERTS', '1792915201.000100', {
            attachment: ATTACHMENT,
            mark: MARK,
            text: 'hi',
        });

        // Then - one chat.update naming the message
        expect(sent).toStrictEqual([
            {
                body: {
                    attachments: [ATTACHMENT],
                    channel: 'C0ALERTS',
                    metadata: METADATA,
                    text: 'hi',
                    ts: '1792915201.000100',
                },
                headers: WRITE_HEADERS,
                method: 'POST',
                signal: true,
                url: 'https://slack.com/api/chat.update',
            },
        ]);
    });

    test('a history read asks by query string, and keeps only the marks the relay wrote', async () => {
        // Given - a page holding a mark of the relay, another app's metadata, and a plain message
        const { sent, slack } = slackAnswering(
            ok({
                messages: [
                    { metadata: METADATA, ts: '3.0' },
                    { metadata: { event_payload: {}, event_type: 'deploy' }, ts: '2.0' },
                    { ts: '1.0' },
                ],
                response_metadata: { next_cursor: 'bmV4dA==' },
            }),
        );

        // Then - one GET with the metadata asked for, the relay's mark alone decoded
        await expect(
            slack.readHistory('C0ALERTS', { cursor: undefined, oldest: 1_792_915_140 }),
        ).resolves.toStrictEqual({
            messages: [{ mark: MARK, ts: '3.0' }, { ts: '2.0' }, { ts: '1.0' }],
            nextCursor: 'bmV4dA==',
        });
        expect(sent).toStrictEqual([
            {
                body: undefined,
                headers: { authorization: 'Bearer xoxb-test' },
                method: 'GET',
                signal: true,
                url: `${HISTORY_URL}&oldest=1792915140`,
            },
        ]);
    });

    test('a later page names its cursor, and the last page has no next one', async () => {
        // Given - a last page with an empty cursor, and one with none
        const { sent, slack } = slackAnswering(
            ok({ messages: [], response_metadata: { next_cursor: '' } }),
            ok({ messages: [] }),
        );

        const pages = [
            await slack.readHistory('C0ALERTS', { cursor: 'bmV4dA==', oldest: 1 }),
            await slack.readHistory('C0ALERTS', { cursor: undefined, oldest: 1 }),
        ];

        // Then - the cursor sent encoded, and neither page names a next one
        expect([pages, sent.map(({ url }) => url)]).toStrictEqual([
            [{ messages: [] }, { messages: [] }],
            [`${HISTORY_URL}&oldest=1&cursor=bmV4dA%3D%3D`, `${HISTORY_URL}&oldest=1`],
        ]);
    });

    test('an answer of ok: false rejects with the error Slack named', async () => {
        // Given - a Slack that does not know the channel
        const { slack } = slackAnswering(Response.json({ error: 'channel_not_found', ok: false }));

        // Then - the call rejects, naming the method and the error
        await expect(slack.update('C0ALERTS', '1.0', { text: 'hi' })).rejects.toThrow(
            new SlackError('chat.update', 'channel_not_found'),
        );
    });

    test('an answer of ok: false with no error still rejects', async () => {
        // Given - a Slack refusing without a reason
        const { slack } = slackAnswering(Response.json({ ok: false }));

        // Then - the call rejects all the same
        await expect(
            slack.readHistory('C0ALERTS', { cursor: undefined, oldest: 1 }),
        ).rejects.toThrow(new SlackError('conversations.history', 'unknown error'));
    });

    test('an HTTP error rejects with its status', async () => {
        // Given - a Slack behind a failing gateway
        const { slack } = slackAnswering(new Response('bad gateway', { status: 502 }));

        // Then - the call rejects with the status
        await expect(slack.post('C0ALERTS', { text: 'hi' })).rejects.toThrow(
            new SlackError('chat.postMessage', 'HTTP 502'),
        );
    });

    test('a rate limit is waited out once, for the seconds Slack asked', async () => {
        // Given - a rate limit of three seconds, then an answer
        const { sent, slack, waited } = slackAnswering(limited('3'), ok({ ts: '1.0' }));

        const ts = await slack.post('C0ALERTS', { text: 'hi' });

        // Then - three seconds waited, the post sent again and answered
        expect([ts, waited, sent.length]).toStrictEqual(['1.0', [3000], 2]);
    });

    test('a rate limit with no Retry-After waits one second', async () => {
        // Given - a rate limit that names no wait
        const { slack, waited } = slackAnswering(limited(), ok({ ts: '1.0' }));

        await slack.post('C0ALERTS', { text: 'hi' });

        // Then - one second waited
        expect(waited).toStrictEqual([1000]);
    });

    test('a second rate limit in a row fails the call', async () => {
        // Given - two rate limits in a row
        const { slack, waited } = slackAnswering(limited('1'), limited('1'));

        // Then - one wait, then the call rejects
        await expect(slack.post('C0ALERTS', { text: 'hi' })).rejects.toThrow(
            new SlackError('chat.postMessage', 'HTTP 429'),
        );
        expect(waited).toStrictEqual([1000]);
    });

    test('a post whose name did not resolve is sent once more, half a second later', async () => {
        // Given - a resolver that drops the first lookup, then a Slack that accepts the post
        const { sent, slack, waited } = slackAnswering(unanswered('EAI_AGAIN'), ok({ ts: '1.0' }));

        const ts = await slack.post('C0ALERTS', { text: 'hi' });

        // Then - half a second waited, the post sent twice and answered
        expect([ts, waited, sent.length]).toStrictEqual(['1.0', [500], 2]);
    });

    test('a call that cannot connect twice fails, naming the code', async () => {
        // Given - a connection refused, twice
        const { sent, slack } = slackAnswering(
            unanswered('ECONNREFUSED'),
            unanswered('ECONNREFUSED'),
            ok({ ts: '1.0' }),
        );

        // Then - two attempts, then the call rejects with the code
        await expect(slack.post('C0ALERTS', { text: 'hi' })).rejects.toThrow(
            new SlackError('chat.postMessage', 'no answer (ECONNREFUSED)'),
        );
        expect(sent).toHaveLength(2);
    });

    test('a call with no answer rejects with a SlackError naming the method and the code, the error Bun threw as its cause', async () => {
        // Given - a lookup dropped twice
        const lookup = unanswered('EAI_AGAIN');
        const { slack } = slackAnswering(lookup, lookup);

        const failure: unknown = await slack
            .post('C0ALERTS', { text: 'hi' })
            .catch((error: unknown) => error);

        // Then - the message an operator reads in the log, and Bun's error kept beneath it
        expect(
            failure instanceof Error ? [failure.name, failure.message, failure.cause] : failure,
        ).toStrictEqual([
            'SlackError',
            'Slack chat.postMessage failed: no answer (EAI_AGAIN)',
            lookup,
        ]);
    });

    test('an unknown transport rejection never retries a post', async () => {
        // Given - the transport rejects without an error or a system code
        const send = vi.fn<Transport['fetch']>().mockRejectedValue(null);
        const slack = new SlackWebApi('unused', { fetch: send, wait: vi.fn<Transport['wait']>() });

        // Then - the rejection gives no evidence that the first post was safe to repeat
        await expect(slack.post('C0ALERTS', { text: 'hi' })).rejects.toThrow(
            new SlackError('chat.postMessage', 'no answer (Error)'),
        );
        expect(send).toHaveBeenCalledOnce();
    });

    test('a post that may have reached Slack is never sent twice', async () => {
        // Given - a post that timed out, then one whose connection was reset after it was sent
        const { sent, slack } = slackAnswering(timedOut(), unanswered('ECONNRESET'));

        // Then - each rejects at its first attempt, so no incident is posted twice
        await expect(slack.post('C0ALERTS', { text: 'hi' })).rejects.toThrow(
            new SlackError('chat.postMessage', 'no answer (TimeoutError)'),
        );
        await expect(slack.post('C0ALERTS', { text: 'hi' })).rejects.toThrow(
            new SlackError('chat.postMessage', 'no answer (ECONNRESET)'),
        );
        expect(sent).toHaveLength(2);
    });

    test('an edit and a history read that got no answer are sent once more', async () => {
        // Given - each times out once, then is answered
        const { sent, slack, waited } = slackAnswering(
            timedOut(),
            ok({ ts: '1.0' }),
            unanswered('ECONNRESET'),
            ok({ messages: [] }),
        );

        await slack.update('C0ALERTS', '1.0', { text: 'hi' });
        const page = await slack.readHistory('C0ALERTS', { cursor: undefined, oldest: 1 });

        // Then - both answered at their second attempt, sending twice is harmless for both
        expect([page, waited, sent.map(({ method }) => method)]).toStrictEqual([
            { messages: [] },
            [500, 500],
            ['POST', 'POST', 'GET', 'GET'],
        ]);
    });

    test('a rate limit outside the batch budget fails without an early retry', async () => {
        // Given - a rate limit outside the batch budget fails without an early retry
        const { slack, waited } = slackAnswering(limited('90'));
        // Then - verify the delivery outcome
        await expect(slack.post('C', { text: 'hello' })).rejects.toThrow(
            'Retry-After outside webhook budget',
        );
        expect(waited).toStrictEqual([]);
    });

    test('propagates the shared cancellation to fetch', async () => {
        // Given - a batch which expired between calls
        const slack = new SlackWebApi('test', {
            fetch: async (_, init) => Response.json({ ok: init?.signal?.aborted }),
            wait: async () => {
                await Promise.resolve();
            },
        });
        // Then - the wire sees the cancellation
        await expect(
            slack.forBatch(AbortSignal.abort()).update('C', 'TS', { text: 'ok' }),
        ).resolves.toBeUndefined();
    });

    test('accepts inclusive Retry-After bounds and rejects malformed delays', async () => {
        // Given - a zero delay and the full budget
        const { slack, waited } = slackAnswering(
            limited('0'),
            ok(),
            limited('25'),
            ok(),
            limited('-1'),
            limited('bad'),
        );
        // Then - bad limits never lead to early writes
        await slack.update('C', 'TS', { text: 'ok' });
        await slack.update('C', 'TS', { text: 'ok' });
        expect(waited).toStrictEqual([0, 25_000]);
        await expect(slack.post('C', { text: 'one' })).rejects.toThrow(
            'Retry-After outside webhook budget',
        );
        await expect(slack.post('C', { text: 'two' })).rejects.toThrow(
            'Retry-After outside webhook budget',
        );
    });
});
