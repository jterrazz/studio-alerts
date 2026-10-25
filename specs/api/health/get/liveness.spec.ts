import { describe, expect, test } from 'vitest';

import { api } from '../../api.specification.js';

describe('liveness', () => {
    test('answers ok whenever the process serves', async () => {
        // Given - nothing: health asks nothing of Slack
        const result = await api.get('/health');

        // Then - the plain ok the probes read
        expect(result.response).toMatch(`
            HTTP/1.1 200 OK
            content-type: text/plain;charset=UTF-8

            ok
        `);
    });
});
