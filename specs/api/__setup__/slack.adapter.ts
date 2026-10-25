import type {
    HistoryPage,
    HistoryQuery,
    PostedMessage,
    SlackMessage,
    SlackPort,
} from '../../../src/application/ports/outbound/slack.port.js';

/** One call the relay made to Slack, in the order it made them. */
export type SlackCall =
    | { message: SlackMessage; method: 'post'; threadTs?: string }
    | { message: SlackMessage; method: 'update'; ts: string }
    | { method: 'readHistory'; query: HistoryQuery };

/** A Slack channel in memory: it records every call, serves its messages newest first, and refuses on demand. */
export class TestSlack implements SlackPort {
    readonly calls: SlackCall[] = [];
    /** The method Slack refuses, as it would with `ok: false`; undefined while Slack answers. */
    refuses: SlackCall['method'] | undefined;
    pageSize = 200;
    private channel: PostedMessage[] = [];
    private posted = 0;

    /** Places a message in the channel, as if posted before the test. */
    holds(message: PostedMessage): void {
        this.channel.unshift(message);
    }

    reset(): void {
        this.calls.length = 0;
        this.channel = [];
        this.posted = 0;
        this.refuses = undefined;
        this.pageSize = 200;
    }

    async post(message: SlackMessage, threadTs?: string): Promise<string> {
        this.calls.push(
            threadTs === undefined
                ? { message, method: 'post' }
                : { message, method: 'post', threadTs },
        );
        this.refuse('post');
        this.posted += 1;
        const ts = `1800000000.00000${this.posted}`;
        if (threadTs === undefined) {
            this.channel.unshift(message.mark === undefined ? { ts } : { mark: message.mark, ts });
        }

        return await Promise.resolve(ts);
    }

    async readHistory(query: HistoryQuery): Promise<HistoryPage> {
        this.calls.push({ method: 'readHistory', query });
        this.refuse('readHistory');
        const from = Number(query.cursor ?? 0);
        const to = from + this.pageSize;
        const messages = this.channel.slice(from, to);

        return await Promise.resolve(
            to < this.channel.length ? { messages, nextCursor: String(to) } : { messages },
        );
    }

    async update(ts: string, message: SlackMessage): Promise<void> {
        this.calls.push({ message, method: 'update', ts });
        this.refuse('update');
        this.channel = this.channel.map((posted) =>
            posted.ts === ts && message.mark !== undefined ? { mark: message.mark, ts } : posted,
        );
        await Promise.resolve();
    }

    private refuse(method: SlackCall['method']): void {
        if (this.refuses === method) {
            throw new Error(`Slack ${method} failed: channel_not_found`);
        }
    }
}
