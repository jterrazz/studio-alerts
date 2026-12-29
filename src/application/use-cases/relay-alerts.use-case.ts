import type { LoggerPort } from '@jterrazz/telemetry';

import { incidentOf } from '../../domain/alert/alert.js';
import type { Alert, AlertStatus } from '../../domain/alert/alert.js';
import { messagesOf } from '../../domain/alert/notification.js';
import type { IncidentChannel, IncidentMessage } from '../ports/outbound/incident-channel.port.js';
import type { RelayMetricsPort } from '../ports/outbound/metrics.port.js';
import { IncidentLocks } from './incident-locks.js';

async function relay(incoming: AlertStatus, message: IncidentMessage): Promise<void> {
    if (message.status === 'absent') {
        // invariant: an incident that fired while the relay was down still ends with a message.
        await message.post();
        return;
    }
    if (message.status === 'resolved') {
        return;
    }
    if (incoming === 'firing') {
        if (message.status === 'firing') {
            await message.edit('firing');
        }
        return;
    }
    // invariant: the durable mark stays pending until the thread accepts its reply.
    if (message.status === 'firing') {
        await message.edit('reply-pending');
    }
    await message.reply();
    await message.edit('resolved');
}

interface RelayOutcome {
    failed: number;
    relayed: number;
}

/** Turns each alert of a Grafana notification into the one Slack message of its incident: posted, refreshed, or resolved. */
export class RelayAlertsUseCase {
    private readonly open: IncidentChannel;
    private readonly logger: Pick<LoggerPort, 'error'>;
    private readonly metrics: RelayMetricsPort;

    constructor(
        open: IncidentChannel,
        logger: Pick<LoggerPort, 'error'>,
        metrics: RelayMetricsPort,
    ) {
        this.open = open;
        this.logger = logger;
        this.metrics = metrics;
    }

    private readonly active = new IncidentLocks();

    // invariant: Grafana can resend openings and resolutions at the next group interval.
    // value: leave five seconds of the webhook timeout for transport and the response.
    async execute(alerts: readonly Alert[]): Promise<RelayOutcome> {
        const budget = AbortSignal.timeout(25_000);
        const channel = this.open(budget);
        let relayed = 0;
        const messages = messagesOf(alerts);
        for (const alert of messages) {
            try {
                const key = JSON.stringify(incidentOf(alert));
                await this.active.run(key, budget, async () => {
                    await relay(alert.status, await channel.find(alert));
                });
                relayed += 1;
                this.metrics.counter('deliveries', { attributes: { outcome: 'ok' } });
            } catch (error) {
                this.metrics.counter('deliveries', { attributes: { outcome: 'failed' } });
                this.logger.error('Alert not relayed to Slack', {
                    error,
                    fingerprint: alert.fingerprint,
                    status: alert.status,
                });
            }
        }

        return { failed: messages.length - relayed, relayed };
    }
}
