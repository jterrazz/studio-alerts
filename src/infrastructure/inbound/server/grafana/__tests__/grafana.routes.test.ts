import { createLogger, createMetrics, OtelTracerAdapter } from '@jterrazz/telemetry';
import { describe, expect, test, vi } from 'vitest';

import { TestSlack } from '../../../../../../specs/api/__setup__/slack.adapter.js';
import type { RelayMetrics } from '../../../../../application/ports/outbound/metrics.port.js';
import { RelayAlertsUseCase } from '../../../../../application/use-cases/relay-alerts.use-case.js';
import { compose } from '../../../../../composition/compose.js';
import { createGrafanaRouter } from '../grafana.routes.js';

const channels = { critical: 'critical', warning: 'warning' };

const heartbeatEvaluatedAgo = (seconds: number) => ({
    alerts: [
        {
            endsAt: '0001-01-01T00:00:00Z',
            fingerprint: 'beat',
            labels: {
                alertname: 'Alert chain heartbeat',
                grafana_folder: 'Services/telemetry/grafana',
                purpose: 'heartbeat',
            },
            startsAt: '2026-10-25T08:00:00Z',
            status: 'firing',
            values: { B: Date.now() / 1000 - seconds, C: 1 },
        },
    ],
    receiver: 'studio-alerts-heartbeat',
    status: 'firing',
});

const deliver = async (body: unknown, beat?: () => Promise<boolean>) => {
    const slack = new TestSlack();
    const relayAlerts = new RelayAlertsUseCase(
        slack,
        channels,
        createLogger({ level: 'silent' }),
        createMetrics<RelayMetrics>({ namespace: 'test' }),
    );
    const response = await createGrafanaRouter(relayAlerts, beat).request('/', {
        body: JSON.stringify(body),
        method: 'POST',
    });
    const answer: unknown = await response.json();

    return { answer, slack: slack.calls, status: response.status };
};

describe('createGrafanaRouter', () => {
    test('labels rejected requests with the route alone', async () => {
        // Given - a webhook with a query outside the route
        const attribute = vi.spyOn(OtelTracerAdapter.prototype, 'setAttribute');
        await using app = compose({
            http: { host: '127.0.0.1', port: 0 },
            logger: { level: 'silent' },
            slack: { botToken: 'test', channels: { critical: 'critical', warning: 'warning' } },
        });

        // When - validation rejects the body
        await app.server.request('/grafana?test=1', { method: 'POST' });

        // Then - only the fixed route is recorded
        expect(attribute.mock.calls).toStrictEqual([['http.route', '/grafana']]);
        attribute.mockRestore();
    });

    test('a fresh heartbeat renews the outside witness and never reaches Slack', async () => {
        // Given - an outside witness that accepts the renewal
        const beat = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

        // When - the watchdog delivers a current evaluation
        const delivery = await deliver(heartbeatEvaluatedAgo(10), beat);

        // Then - one renewal, and no message for the readers of the channel
        expect(delivery).toStrictEqual({ answer: { relayed: 1 }, slack: [], status: 200 });
        expect(beat).toHaveBeenCalledOnce();
    });

    test('a late heartbeat is refused, neither renewed nor relayed as an alert', async () => {
        // Given - an outside witness that would accept the renewal
        const beat = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

        // When - the watchdog repeats an evaluation from ten minutes ago
        const delivery = await deliver(heartbeatEvaluatedAgo(600), beat);

        // Then - 400, and nothing leaves the relay
        expect(delivery).toStrictEqual({
            answer: { error: 'invalid heartbeat' },
            slack: [],
            status: 400,
        });
        expect(beat).not.toHaveBeenCalled();
    });

    test('a heartbeat that cannot be renewed answers 502', async () => {
        // Given - no witness configured, then one that refuses
        const refused = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
        const unavailable = {
            answer: { error: 'heartbeat unavailable' },
            slack: [],
            status: 502,
        };

        // Then - Grafana learns that the delivery failed, both times
        await expect(deliver(heartbeatEvaluatedAgo(10))).resolves.toStrictEqual(unavailable);
        await expect(deliver(heartbeatEvaluatedAgo(10), refused)).resolves.toStrictEqual(
            unavailable,
        );
    });
});
