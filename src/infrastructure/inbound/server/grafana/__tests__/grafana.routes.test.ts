import { OtelTracerAdapter } from '@jterrazz/telemetry';
import { describe, expect, test, vi } from 'vitest';

import { compose } from '../../../../../composition/compose.js';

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
});
