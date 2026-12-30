import { SlackWebApi } from '../slack-web-api.js';
import type { Transport } from '../slack-web-api.js';

type Sent = { body: unknown; headers: unknown; method: unknown; signal: boolean; url: unknown };

export function slackAnswering(...replies: (Error | Response)[]) {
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
