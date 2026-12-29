import { NoopLoggerAdapter } from '@jterrazz/telemetry';
import { mockOf } from '@jterrazz/test';

import { TestSlack } from '../../../../../specs/api/__setup__/slack-client.adapter.js';
import type { RelayMetricsPort } from '../../../../application/ports/outbound/metrics.port.js';
import { RelayAlertsUseCase } from '../../../../application/use-cases/relay-alerts.use-case.js';
import { slackIncidents } from '../incident-channel.js';

class RecordingLogger extends NoopLoggerAdapter {
    readonly errors: {
        message: string;
        meta: Record<string, unknown> | undefined;
    }[] = [];

    override error(message: string, meta?: Record<string, unknown>): void {
        this.errors.push({ message, meta });
    }
}

export function relayOver(...held: Parameters<TestSlack['holds']>[1][]) {
    const slack = new TestSlack();
    for (const message of held) {
        slack.holds('C0CRITICAL', message);
    }
    const logger = new RecordingLogger();
    const metrics = mockOf<RelayMetricsPort>({ deep: false });
    const channels = { critical: 'C0CRITICAL', warning: 'C0WARNING' };

    return {
        logger,
        metrics,
        relay: new RelayAlertsUseCase(slackIncidents(slack, channels), logger, metrics),
        slack,
    };
}

export const MARK = { fingerprint: 'a1b2c3d4e5f60718', startsAt: '2026-10-25T08:00:00.000Z' };

export const POSTED_TS = '1792915201.000100';

export function buriedUnder(count: number) {
    const { relay, slack } = relayOver(
        { mark: { ...MARK, status: 'firing' }, ts: POSTED_TS },
        ...Array.from({ length: count }, (_, index) => ({ ts: `179291530${index}.000100` })),
    );
    slack.pageSize = 1;

    return { relay, slack };
}
