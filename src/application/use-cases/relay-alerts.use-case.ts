import type { LoggerPort } from '@jterrazz/telemetry';

import { incidentOf, severityOf } from '../../domain/alert/alert.js';
import type { Alert } from '../../domain/alert/alert.js';
import { messagesOf } from '../../domain/alert/notification.js';
import { firingMessage, resolutionReply, resolvedMessage } from '../messages/alert-message.js';
import type { SlackChannels } from '../ports/inbound/configuration.port.js';
import type { RelayMetricsPort } from '../ports/outbound/metrics.port.js';
import type { PostedMessage, SlackPort } from '../ports/outbound/slack.port.js';
import { IncidentLocks } from './incident-locks.js';

// value: a message is posted after the alert started, but Grafana's startsAt and Slack's ts come from two
// clocks; a minute absorbs their drift without widening the read.
const LOOKBACK_SECONDS = 60;

// value: five pages of 200 is a thousand messages since the incident started, far more than an alert
// channel holds; past it the incident is treated as unposted rather than read without end.
const MAX_PAGES = 5;

/** How many alerts of a notification reached Slack, and how many did not. */
export interface RelayOutcome {
    failed: number;
    relayed: number;
}

/** Turns each alert of a Grafana notification into the one Slack message of its incident: posted, refreshed, or resolved. */
export class RelayAlertsUseCase {
    private readonly channels: SlackChannels;
    private readonly logger: LoggerPort;
    private readonly metrics: RelayMetricsPort;
    private readonly slack: SlackPort;

    constructor(
        slack: SlackPort,
        channels: SlackChannels,
        logger: LoggerPort,
        metrics: RelayMetricsPort,
    ) {
        this.slack = slack;
        this.channels = channels;
        this.logger = logger;
        this.metrics = metrics;
    }

    private readonly active = new IncidentLocks();

    // invariant: Grafana can resend openings and resolutions at the next group interval.
    // value: leave five seconds of the webhook timeout for transport and the response.
    async execute(alerts: readonly Alert[]): Promise<RelayOutcome> {
        const budget = AbortSignal.timeout(25_000);
        const slack = this.slack.forBatch(budget);
        let relayed = 0;
        const messages = messagesOf(alerts);
        for (const alert of messages) {
            try {
                const key = JSON.stringify(incidentOf(alert));
                await this.active.run(key, budget, async () => {
                    await this.relay(alert, slack);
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

    // hazard: the channel follows the severity label, so a rule whose severity changes mid-incident is
    // looked up in the other channel and opens a second message there.
    private async relay(alert: Alert, slack: SlackPort): Promise<void> {
        const channel = this.channels[severityOf(alert)];
        const posted = await RelayAlertsUseCase.lookup(channel, alert, slack);
        const status = posted?.mark?.status;
        if (status === 'resolved' || (status === 'reply-pending' && alert.status === 'firing')) {
            return;
        }
        if (alert.status === 'firing') {
            await (posted === undefined
                ? slack.post(channel, firingMessage(alert, { firstPost: true }))
                : slack.update(channel, posted.ts, firingMessage(alert, { firstPost: false })));
            return;
        }
        if (posted === undefined) {
            // invariant: an incident that fired while the relay was down still ends with a message.
            await slack.post(channel, resolvedMessage(alert));
            return;
        }
        // invariant: the durable mark stays pending until the thread accepts its reply.
        if (status === 'firing') {
            await slack.update(channel, posted.ts, {
                ...resolvedMessage(alert),
                mark: { ...incidentOf(alert), status: 'reply-pending' },
            });
        }
        await slack.post(channel, resolutionReply(alert), posted.ts);
        await slack.update(channel, posted.ts, resolvedMessage(alert));
    }

    // invariant: the channel is the only state: the incident's message is the one whose mark names it.
    private static async lookup(
        channel: string,
        alert: Alert,
        slack: SlackPort,
    ): Promise<PostedMessage | undefined> {
        const { fingerprint, startsAt } = incidentOf(alert);
        const oldest = Math.floor(alert.startsAt.getTime() / 1000) - LOOKBACK_SECONDS;
        let cursor: string | undefined;
        for (let page = 0; page < MAX_PAGES; page += 1) {
            const history = await slack.readHistory(channel, { cursor, oldest });
            const posted = history.messages.find(
                ({ mark }) => mark?.fingerprint === fingerprint && mark.startsAt === startsAt,
            );
            if (posted !== undefined || history.nextCursor === undefined) {
                return posted;
            }
            cursor = history.nextCursor;
        }

        return undefined;
    }
}
