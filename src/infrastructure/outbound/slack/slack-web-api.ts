import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';

import type {
    HistoryPage,
    HistoryQuery,
    IncidentMark,
    SlackMessage,
    SlackPort,
} from '../../../application/ports/outbound/slack.port.js';
import { SlackError } from './slack-error.js';

const API = 'https://slack.com/api';

// outside: the metadata event type a message is filed under; a message the relay did not post never carries it.
const EVENT_TYPE = 'grafana_alert';

// value: the largest page conversations.history serves.
const PAGE_LIMIT = 200;

// value: a Retry-After Slack omits is read as one second, its documented minimum.
const DEFAULT_RETRY_AFTER_SECONDS = 1;

// value: well under Grafana's 30 s webhook timeout, so a hung call fails the alert rather than the notification.
const REQUEST_TIMEOUT_MS = 10_000;

// value: one more attempt, half a second later: a lookup the resolver dropped answers by then, and two
// attempts of a call that never connects (musl gives up a lookup after 5 s) stay inside Grafana's 30 s.
const RETRY_DELAY_MS = 500;

// outside: undici rejects fetch with TypeError('fetch failed'), its cause naming the system or undici
// code; these are failures to resolve or to connect, so Slack never received the request.
const UNSENT_CODES = new Set([
    'EAI_AGAIN',
    'ECONNREFUSED',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ENOTFOUND',
    'UND_ERR_CONNECT_TIMEOUT',
]);

// invariant: sent twice, these leave Slack as sent once: a read, and an edit that replaces the whole
// message. chat.postMessage is not among them: a post lost after Slack took it would be posted twice.
const IDEMPOTENT_METHODS = new Set(['chat.update', 'conversations.history']);

const answerSchema = z.object({ error: z.string().optional(), ok: z.boolean() });

const postedSchema = z.object({ ts: z.string() });

const markSchema = z.object({
    event_payload: z.object({
        fingerprint: z.string(),
        starts_at: z.string(),
        status: z.enum(['firing', 'resolved', 'reply-pending']),
    }),
    event_type: z.literal(EVENT_TYPE),
});

const historyMessageSchema = z.object({ metadata: z.unknown().optional(), ts: z.string() });

const historySchema = z.object({
    messages: z.array(historyMessageSchema),
    response_metadata: z.object({ next_cursor: z.string().optional() }).optional(),
});

/** What the adapter reaches the network with: `fetch`, and the wait a rate limit asks for. */
export interface Transport {
    fetch: typeof fetch;
    wait: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
}

const NODE_TRANSPORT: Transport = {
    fetch: async (input, init) => await fetch(input, init),
    wait: async (milliseconds, signal) => {
        await delay(milliseconds, undefined, { signal });
    },
};

/** The Slack Web API over HTTPS with a bot token, writing to whichever channel each call names. */
export class SlackWebApi implements SlackPort {
    private readonly botToken: string;
    private readonly transport: Transport;

    private readonly budget: AbortSignal;

    forBatch(signal: AbortSignal): SlackWebApi {
        return new SlackWebApi(this.botToken, this.transport, signal);
    }

    constructor(botToken: string, transport?: Transport, budget = new AbortController().signal) {
        this.budget = budget;
        this.botToken = botToken;
        this.transport = transport ?? NODE_TRANSPORT;
    }

    async authenticate(): Promise<void> {
        await this.write('auth.test', {});
    }
    async post(channel: string, message: SlackMessage, threadTs?: string): Promise<string> {
        const answer = await this.write('chat.postMessage', {
            ...wireOf(channel, message),
            ...(threadTs === undefined ? {} : { thread_ts: threadTs }),
        });

        return postedSchema.parse(answer).ts;
    }

    // outside: conversations.history is a read method, which Slack takes as a query string, not as a JSON body.
    async readHistory(channel: string, { cursor, oldest }: HistoryQuery): Promise<HistoryPage> {
        const query = new URLSearchParams({
            channel,
            include_all_metadata: 'true',
            limit: String(PAGE_LIMIT),
            oldest: String(oldest),
        });
        if (cursor !== undefined) {
            query.set('cursor', cursor);
        }
        const answer = await this.call(`conversations.history?${query.toString()}`, {
            method: 'GET',
        });
        const { messages, response_metadata: page } = historySchema.parse(answer);
        const nextCursor = page?.next_cursor;

        return {
            messages: messages.map(({ metadata, ts }) => {
                const mark = markOf(metadata);
                return mark === undefined ? { ts } : { mark, ts };
            }),
            ...(nextCursor === undefined || nextCursor === '' ? {} : { nextCursor }),
        };
    }

    async update(channel: string, ts: string, message: SlackMessage): Promise<void> {
        await this.write('chat.update', { ...wireOf(channel, message), ts });
    }

    private async write(method: string, body: Record<string, unknown>): Promise<unknown> {
        return await this.call(method, { body: JSON.stringify(body), method: 'POST' });
    }

    // outside: Slack answers a refusal with HTTP 200 and `ok: false`, and a rate limit with 429 and the
    // seconds to wait in Retry-After; one wait is honoured, a second 429 fails the call.
    // invariant: a request that got no answer is sent once more when Slack cannot have received it, or
    // when sending it twice is harmless; a later webhook can also repeat the batch.
    private async call(
        path: string,
        { body, method }: { body?: string; method: 'GET' | 'POST' },
    ): Promise<unknown> {
        const name = path.split('?')[0] ?? path;
        const headers: Record<string, string> = {
            authorization: `Bearer ${this.botToken}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json; charset=utf-8' }),
        };
        const request = async (): Promise<Response> =>
            await this.transport.fetch(`${API}/${path}`, {
                ...(body === undefined ? {} : { body }),
                headers,
                method,
                signal: AbortSignal.any([this.budget, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
            });
        const send = async (): Promise<Response> => {
            try {
                return await request();
            } catch (error) {
                if (!UNSENT_CODES.has(codeOf(error)) && !IDEMPOTENT_METHODS.has(name)) {
                    throw unanswered(name, error);
                }
            }
            await this.transport.wait(RETRY_DELAY_MS, this.budget);
            try {
                return await request();
            } catch (error) {
                throw unanswered(name, error);
            }
        };
        let response = await send();
        if (response.status === 429) {
            const retryAfter = response.headers.get('retry-after');
            const seconds = Number(retryAfter ?? DEFAULT_RETRY_AFTER_SECONDS);
            if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 25) {
                throw new SlackError(name, 'Retry-After outside webhook budget');
            }
            await this.transport.wait(seconds * 1000, this.budget);
            response = await send();
        }
        if (!response.ok) {
            throw new SlackError(name, `HTTP ${response.status}`);
        }
        const answer: unknown = await response.json();
        const { error, ok } = answerSchema.parse(answer);
        if (!ok) {
            throw new SlackError(name, error ?? 'unknown error');
        }

        return answer;
    }
}

// outside: undici's TypeError carries the code on its cause; a timeout is a DOMException by name.
function codeOf(error: unknown): string {
    const { cause, name } = error instanceof Error ? error : new Error(String(error));
    const code: unknown =
        typeof cause === 'object' && cause !== null ? Reflect.get(cause, 'code') : undefined;

    return typeof code === 'string' ? code : name;
}

function unanswered(method: string, error: unknown): SlackError {
    return new SlackError(method, `no answer (${codeOf(error)})`, { cause: error });
}

function wireOf(
    channel: string,
    { attachment, mark, text }: SlackMessage,
): Record<string, unknown> {
    return {
        channel,
        text,
        ...(attachment === undefined ? {} : { attachments: [attachment] }),
        ...(mark === undefined ? {} : { metadata: metadataOf(mark) }),
    };
}

function metadataOf({ fingerprint, startsAt, status }: IncidentMark) {
    return { event_payload: { fingerprint, starts_at: startsAt, status }, event_type: EVENT_TYPE };
}

function markOf(metadata: unknown): IncidentMark | undefined {
    const parsed = markSchema.safeParse(metadata);
    if (!parsed.success) {
        return undefined;
    }
    const { fingerprint, starts_at: startsAt, status } = parsed.data.event_payload;

    return { fingerprint, startsAt, status };
}
