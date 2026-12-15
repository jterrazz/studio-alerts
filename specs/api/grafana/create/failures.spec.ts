import { file } from '@jterrazz/test';
import { describe, expect, test } from 'vitest';

import { api, testSlack } from '../../api.specification.js';

describe('failures', () => {
    test('a Slack refusal answers 502, so Grafana records the notification failed', async () => {
        // Given - Slack refuses every post
        testSlack.reset();
        testSlack.refuses = 'post';

        const result = await api.post('/grafana', file('./__requests__/firing.json'));

        // Then - 502, counting the alert that failed
        expect(result.response).toMatch(`
            HTTP/1.1 502 Bad Gateway
            content-type: application/json

            {"failed": 1, "relayed": 0}
        `);
    });

    test('a body that is not a Grafana notification answers 400, and Slack is never called', async () => {
        // Given - an alert with no fingerprint
        testSlack.reset();

        const result = await api.post('/grafana', { alerts: [{ status: 'firing' }] });

        // Then - 400, nothing read or posted
        expect(result.response).toMatch(`
            HTTP/1.1 400 Bad Request
            content-type: application/json

            {"error": "not a Grafana webhook notification"}
        `);
        expect(testSlack.calls).toStrictEqual([]);
    });

    test('a body that is not JSON answers 400', async () => {
        // Given - a text body
        const result = await api.request(`
            POST /grafana
            content-type: application/json

            not json
        `);

        // Then - 400
        expect(result.response).toMatch(`
            HTTP/1.1 400 Bad Request
            content-type: application/json

            {"error": "not a Grafana webhook notification"}
        `);
    });
});
