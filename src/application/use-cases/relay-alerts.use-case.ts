import type { LoggerPort } from '@jterrazz/telemetry';

import { incidentOf, severityOf } from '../../domain/alert/alert.js';
import type { Alert } from '../../domain/alert/alert.js';
import { firingMessage, resolutionReply, resolvedMessage } from '../messages/alert-message.js';
import type { SlackChannels } from '../ports/inbound/configuration.port.js';
import type { RelayMetricsPort } from '../ports/outbound/metrics.port.js';
import type { PostedMessage, SlackPort } from '../ports/outbound/slack.port.js';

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

    // invariant: each alert is relayed on its own, so one Slack refusal fails that alert alone; the
    // caller answers 502, which Grafana does not retry: a firing alert comes back at its repeat
    // interval, where the lookup makes the resend idempotent, and a resolution never does.
    // invariant: every alert is counted once per attempt, by its outcome: the failed count is what the
    // platform's delivery check reads, so a resend that succeeds leaves the earlier failure counted.
    async execute(alerts: readonly Alert[]): Promise<RelayOutcome> {
        let relayed = 0;
        for (const alert of alerts) {
            try {
                await this.relay(alert);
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

        return { failed: alerts.length - relayed, relayed };
    }

    // hazard: the channel follows the severity label, so a rule whose severity changes mid-incident is
    // looked up in the other channel and opens a second message there.
    private async relay(alert: Alert): Promise<void> {
        const channel = this.channels[severityOf(alert)];
        const posted = await this.lookup(channel, alert);
        if (alert.status === 'firing') {
            await (posted === undefined
                ? this.slack.post(channel, firingMessage(alert, { firstPost: true }))
                : this.slack.update(
                      channel,
                      posted.ts,
                      firingMessage(alert, { firstPost: false }),
                  ));
            return;
        }
        if (posted === undefined) {
            // invariant: an incident that fired while the relay was down still ends with a message.
            await this.slack.post(channel, resolvedMessage(alert));
            return;
        }
        await this.slack.update(channel, posted.ts, resolvedMessage(alert));
        // invariant: a resolution sent twice finds the message already
        // resolved, and leaves the thread with the one reply it has.
        if (posted.mark?.status === 'firing') {
            await this.slack.post(channel, resolutionReply(alert), posted.ts);
        }
    }

    // invariant: the channel is the only state: the incident's message is the one whose mark names it.
    private async lookup(channel: string, alert: Alert): Promise<PostedMessage | undefined> {
        const { fingerprint, startsAt } = incidentOf(alert);
        const oldest = Math.floor(alert.startsAt.getTime() / 1000) - LOOKBACK_SECONDS;
        let cursor: string | undefined;
        for (let page = 0; page < MAX_PAGES; page += 1) {
            const history = await this.slack.readHistory(channel, { cursor, oldest });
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
