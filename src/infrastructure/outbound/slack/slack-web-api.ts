import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';

import type { SlackConfiguration } from '../../../application/ports/inbound/configuration.port.js';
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

const answerSchema = z.object({ error: z.string().optional(), ok: z.boolean() });

const postedSchema = z.object({ ts: z.string() });

const markSchema = z.object({
    event_payload: z.object({
        fingerprint: z.string(),
        starts_at: z.string(),
        status: z.enum(['firing', 'resolved']),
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
    wait: (milliseconds: number) => Promise<void>;
}

const NODE_TRANSPORT: Transport = {
    fetch: async (input, init) => await fetch(input, init),
    wait: async (milliseconds) => {
        await delay(milliseconds);
    },
};

/** The Slack Web API over HTTPS with a bot token, writing to the one configured channel. */
export class SlackWebApi implements SlackPort {
    private readonly configuration: SlackConfiguration;
    private readonly transport: Transport;

    constructor(configuration: SlackConfiguration, transport?: Transport) {
        this.configuration = configuration;
        this.transport = transport ?? NODE_TRANSPORT;
    }

    async post(message: SlackMessage, threadTs?: string): Promise<string> {
        const answer = await this.write('chat.postMessage', {
            ...this.wireOf(message),
            ...(threadTs === undefined ? {} : { thread_ts: threadTs }),
        });

        return postedSchema.parse(answer).ts;
    }

    // outside: conversations.history is a read method, which Slack takes as a query string, not as a JSON body.
    async readHistory({ cursor, oldest }: HistoryQuery): Promise<HistoryPage> {
        const query = new URLSearchParams({
            channel: this.configuration.channelId,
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

    async update(ts: string, message: SlackMessage): Promise<void> {
        await this.write('chat.update', { ...this.wireOf(message), ts });
    }

    private async write(method: string, body: Record<string, unknown>): Promise<unknown> {
        return await this.call(method, { body: JSON.stringify(body), method: 'POST' });
    }

    // outside: Slack answers a refusal with HTTP 200 and `ok: false`, and a rate limit with 429 and the
    // seconds to wait in Retry-After; one wait is honoured, a second 429 fails the call.
    private async call(
        path: string,
        { body, method }: { body?: string; method: 'GET' | 'POST' },
    ): Promise<unknown> {
        const name = path.split('?')[0] ?? path;
        const headers: Record<string, string> = {
            authorization: `Bearer ${this.configuration.botToken}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json; charset=utf-8' }),
        };
        const request = async (): Promise<Response> =>
            await this.transport.fetch(`${API}/${path}`, {
                ...(body === undefined ? {} : { body }),
                headers,
                method,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });
        let response = await request();
        if (response.status === 429) {
            const retryAfter = response.headers.get('retry-after');
            await this.transport.wait(Number(retryAfter ?? DEFAULT_RETRY_AFTER_SECONDS) * 1000);
            response = await request();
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

    private wireOf({ attachment, mark, text }: SlackMessage): Record<string, unknown> {
        return {
            channel: this.configuration.channelId,
            text,
            ...(attachment === undefined ? {} : { attachments: [attachment] }),
            ...(mark === undefined ? {} : { metadata: metadataOf(mark) }),
        };
    }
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
