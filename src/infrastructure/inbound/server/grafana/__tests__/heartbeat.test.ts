import { describe, expect, test } from 'vitest';

import { freshHeartbeat } from '../heartbeat.js';

const labels = {
    alertname: 'Alert chain heartbeat',
    grafana_folder: 'Services/telemetry/grafana',
    purpose: 'heartbeat',
};
const alert = { labels, values: { B: 1000, C: 1 }, status: 'firing' };
const body = { alerts: [alert], receiver: 'studio-alerts-heartbeat', status: 'firing' };

describe('freshHeartbeat', () => {
    test('requires a current evaluation from the exact watchdog', () => {
        // Given - a delayed repeat from a continuous firing
        const times = [999, 1000, 1119, 1120];
        // Then - only the fresh repeats qualify
        expect(times.map((now) => freshHeartbeat(body, now))).toStrictEqual([
            false,
            true,
            true,
            false,
        ]);
    });

    test('refuses system errors, mixed groups, resolutions and forged labels', () => {
        // Given - deliveries that can share the heartbeat label even on an outage
        const invalid = [
            { ...body, receiver: 'studio-alerts' },
            { ...body, status: 'resolved' },
            { ...body, alerts: [] },
            { ...body, alerts: [alert, alert] },
            ...[
                { status: 'resolved' },
                { values: { B: 1000, C: 0 } },
                { values: {} },
                ...[
                    { alertname: 'DatasourceError' },
                    { alertname: 'DatasourceNoData' },
                    { grafana_folder: 'Other' },
                    { purpose: 'other' },
                ].map((change) => ({ labels: { ...labels, ...change } })),
            ].map((change) => ({ ...body, alerts: [{ ...alert, ...change }] })),
        ];
        // Then - none can renew the external witness
        expect(invalid.some((batch) => freshHeartbeat(batch, 1000))).toBe(false);
    });
});
