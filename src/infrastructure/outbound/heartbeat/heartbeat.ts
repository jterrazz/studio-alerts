import { context } from '@opentelemetry/api';
import { suppressTracing } from '@opentelemetry/core';

import type { SlackChannels } from '../../../application/ports/inbound/configuration.port.js';
import type { SlackPort } from '../../../application/ports/outbound/slack.port.js';

// hazard: the heartbeat URL is a credential. Never attach it to an HTTP span or an error.
export async function heartbeat(
    url: string,
    slack: SlackPort,
    channels: SlackChannels,
    send = fetch,
): Promise<boolean> {
    const signal = AbortSignal.timeout(20_000);
    const client = slack.forBatch(signal);
    try {
        await client.authenticate();
        for (const channel of [channels.critical, channels.warning]) {
            await client.readHistory(channel, {
                oldest: Math.floor(Date.now() / 1000),
                cursor: undefined,
            });
        }
        const response = await context.with(
            suppressTracing(context.active()),
            async () => await send(url, { redirect: 'error', signal }),
        );
        return response.ok;
    } catch {
        return false;
    }
}
