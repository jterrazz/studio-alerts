import { NoopLoggerAdapter } from '@jterrazz/telemetry';
import { mockOf } from '@jterrazz/test';

import { TestSlack } from '../../../../specs/api/__setup__/slack.adapter.js';
import type { RelayMetricsPort } from '../../ports/outbound/metrics.port.js';
import { RelayAlertsUseCase } from '../relay-alerts.use-case.js';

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
        relay: new RelayAlertsUseCase(slack, channels, logger, metrics),
        slack,
    };
}
