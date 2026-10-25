import { describe, expect, test } from 'vitest';

import { api, testSlack } from '../../api.specification.js';

const alertOf = (fingerprint: string, severity: string) => ({
    annotations: { summary: `A ${severity} alert.` },
    endsAt: '0001-01-01T00:00:00Z',
    fingerprint,
    labels: { alertname: `${severity} rule`, grafana_folder: 'signews-api', severity },
    startsAt: '2026-10-25T08:00:00Z',
    status: 'firing',
});

describe('channels', () => {
    test('a critical alert and a warning of one notification each land in the channel of their severity', async () => {
        // Given - two empty channels, one per severity
        testSlack.reset();

        const result = await api.post('/grafana', {
            alerts: [
                alertOf('c0c0c0c0c0c0c0c0', 'critical'),
                alertOf('w0w0w0w0w0w0w0w0', 'warning'),
            ],
            status: 'firing',
            version: '1',
        });

        // Then - 200, each alert looked up and posted in its own channel
        expect(result.response).toMatch(`
            HTTP/1.1 200 OK
            content-type: application/json

            {"relayed": 2}
        `);
        expect(testSlack.calls.map(({ channel, method }) => `${method} ${channel}`)).toStrictEqual([
            'readHistory C0CRITICAL',
            'post C0CRITICAL',
            'readHistory C0WARNING',
            'post C0WARNING',
        ]);
    });
});
