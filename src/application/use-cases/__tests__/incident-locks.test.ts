import { describe, expect, test } from 'vitest';

import { IncidentLocks } from '../incident-locks.js';

describe('IncidentLocks', () => {
    test('only the final holder releases the incident, including after a failure', async () => {
        // Given - overlapping deliveries and one expired batch
        const locks = new IncidentLocks();
        const budget = new AbortController().signal;
        const gate = Promise.withResolvers<boolean>();
        const first = locks.run('a', budget, async () => {
            await Promise.reject(new Error('refusal'));
        });
        const next = locks.run('a', budget, async () => {
            await gate.promise;
        });
        // Then - the second holder survives the refusal and the expired batch never delivers
        await expect(first).rejects.toThrow('refusal');
        expect(locks.size).toBe(1);
        gate.resolve(true);
        await next;
        expect(locks.size).toBe(0);
        await expect(
            locks.run('a', AbortSignal.abort(), async () => {
                await Promise.resolve();
            }),
        ).rejects.toThrow('aborted');
        expect(locks.size).toBe(0);
    });
});
