import type {
    HistoryPage,
    HistoryQuery,
    PostedMessage,
    SlackClient,
    SlackMessage,
    SlackSession,
} from '../../../src/infrastructure/outbound/slack/slack-client.js';

/** One call the relay made to Slack, in the order it made them, with the channel it named. */
export type SlackCall =
    | { channel: string; message: SlackMessage; method: 'post'; threadTs?: string }
    | { channel: string; message: SlackMessage; method: 'update'; ts: string }
    | { channel: string; method: 'readHistory'; query: HistoryQuery };

/** A Slack workspace in memory: it records every call, serves each channel's messages newest first, and refuses on demand. */
export class TestSlack implements SlackClient {
    readonly calls: SlackCall[] = [];
    /** The method Slack refuses, as it would with `ok: false`; undefined while Slack answers. */
    refuses: SlackCall['method'] | undefined;
    pageSize = 200;
    private channels = new Map<string, PostedMessage[]>();
    private posted = 0;

    /** Places a message in a channel, as if posted before the test. */
    holds(channel: string, message: PostedMessage): void {
        this.channels.set(channel, [message, ...this.messagesOf(channel)]);
    }

    forBatch(): SlackSession {
        return this;
    }

    async authenticate(): Promise<void> {
        await Promise.resolve();
    }

    reset(): void {
        this.calls.length = 0;
        this.channels = new Map();
        this.posted = 0;
        this.refuses = undefined;
        this.pageSize = 200;
    }

    async post(channel: string, message: SlackMessage, threadTs?: string): Promise<string> {
        this.calls.push(
            threadTs === undefined
                ? { channel, message, method: 'post' }
                : { channel, message, method: 'post', threadTs },
        );
        this.refuse('post');
        this.posted += 1;
        const ts = `1800000000.00000${this.posted}`;
        if (threadTs === undefined) {
            this.holds(channel, message.mark === undefined ? { ts } : { mark: message.mark, ts });
        }

        return await Promise.resolve(ts);
    }

    async readHistory(channel: string, query: HistoryQuery): Promise<HistoryPage> {
        this.calls.push({ channel, method: 'readHistory', query });
        this.refuse('readHistory');
        const all = this.messagesOf(channel);
        const from = Number(query.cursor ?? 0);
        const to = from + this.pageSize;
        const messages = all.slice(from, to);

        return await Promise.resolve(
            to < all.length ? { messages, nextCursor: String(to) } : { messages },
        );
    }

    async update(channel: string, ts: string, message: SlackMessage): Promise<void> {
        this.calls.push({ channel, message, method: 'update', ts });
        this.refuse('update');
        this.channels.set(
            channel,
            this.messagesOf(channel).map((posted) =>
                posted.ts === ts && message.mark !== undefined
                    ? { mark: message.mark, ts }
                    : posted,
            ),
        );
        await Promise.resolve();
    }

    private messagesOf(channel: string): PostedMessage[] {
        return this.channels.get(channel) ?? [];
    }

    private refuse(method: SlackCall['method']): void {
        if (this.refuses === method) {
            throw new Error(`Slack ${method} failed: channel_not_found`);
        }
    }
}
