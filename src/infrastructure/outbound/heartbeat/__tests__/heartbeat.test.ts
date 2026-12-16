import { describe, expect, test, vi } from 'vitest';

import { TestSlack } from '../../../../../specs/api/__setup__/slack.adapter.js';
import { heartbeat } from '../heartbeat.js';

const channels = { critical: 'critical', warning: 'warning' };
const url = 'https://example.test/beat';
describe('heartbeat', () => {
    test('checks both channels before renewing and propagates a refusal', async () => {
        // Given - an external receiver which refuses the second renewal
        const slack = new TestSlack();
        const send = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(new Response())
            .mockResolvedValueOnce(new Response(null, { status: 503 }));
        // Then - identity, both histories and one bounded request per delivery
        await expect(heartbeat(url, slack, channels, send)).resolves.toBe(true);
        expect(slack.calls.map((call) => call.channel)).toStrictEqual(['critical', 'warning']);
        const sent = send.mock.calls[0];
        expect([
            sent?.[0],
            sent?.[1]?.redirect,
            sent?.[1]?.signal instanceof AbortSignal,
        ]).toStrictEqual([url, 'error', true]);
        await expect(heartbeat(url, slack, channels, send)).resolves.toBe(false);
    });

    test('a refused identity or channel never sends a success', async () => {
        // Given - two failures before the external call
        const slack = new TestSlack();
        const send = vi.fn<typeof fetch>();
        vi.spyOn(slack, 'authenticate').mockRejectedValueOnce(new Error('refused'));
        // Then - neither masked by the external receiver
        await expect(heartbeat(url, slack, channels, send)).resolves.toBe(false);
        slack.refuses = 'readHistory';
        await expect(heartbeat(url, slack, channels, send)).resolves.toBe(false);
        expect(send).not.toHaveBeenCalled();
    });
});
