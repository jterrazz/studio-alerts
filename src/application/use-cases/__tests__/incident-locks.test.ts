import { getEventListeners } from 'node:events';
import { describe, expect, test } from 'vitest';

import { IncidentLocks } from '../incident-locks.js';

describe('IncidentLocks', () => {
    test('an expired webhook leaves its incident immediately available', async () => {
        // Given - the webhook lost its budget before this incident reached the queue
        const locks = new IncidentLocks();
        const calls: string[] = [];
        const expired = locks.run('shop', AbortSignal.abort(), async () => {
            calls.push('sent');
            await Promise.resolve();
        });

        // Then - it never reserves the incident, even for one turn of the event loop
        expect(locks.size).toBe(0);
        await expect(expired).rejects.toThrow('aborted');
        expect(calls).toStrictEqual([]);
    });

    test('a waiting delivery expires without freeing the incident for the next one', async () => {
        // Given - a sender is still busy when the second webhook runs out of time
        const locks = new IncidentLocks();
        const calls: string[] = [];
        const held = Promise.withResolvers<boolean>();
        const active = new AbortController().signal;
        const second = new AbortController();
        const first = locks.run('shop', active, async () => {
            calls.push('opening');
            await held.promise;
        });
        const waiting = locks.run('shop', second.signal, async () => {
            calls.push('expired');
        });
        second.abort();
        const last = locks.run('shop', active, async () => {
            calls.push('latest');
        });

        // Then - the expired webhook gets an answer while the lock still protects the opening
        await expect(waiting).rejects.toThrow('aborted');
        expect(calls).toStrictEqual(['opening']);
        held.resolve(true);
        await Promise.all([first, last]);
        expect(calls).toStrictEqual(['opening', 'latest']);
        expect(locks.size).toBe(0);
    });

    test('expiry releases the caller while a send is still settling', async () => {
        // Given - the webhook expires after the provider has received the opening
        const locks = new IncidentLocks();
        const active = new AbortController();
        const accepted = Promise.withResolvers<boolean>();
        const held = Promise.withResolvers<boolean>();
        const calls: string[] = [];
        const send = locks.run('shop', active.signal, async () => {
            accepted.resolve(true);
            await held.promise;
            calls.push('sent');
        });
        await accepted.promise;
        active.abort();

        // Then - the next incident read must wait for the outcome of that opening
        await expect(send).rejects.toThrow('aborted');
        expect([locks.size, getEventListeners(active.signal, 'abort')]).toStrictEqual([1, []]);
        const later = new AbortController().signal;
        const next = locks.run('shop', later, async () => {
            calls.push('next');
        });
        held.resolve(true);
        await next;
        expect(calls).toStrictEqual(['sent', 'next']);
        expect([locks.size, getEventListeners(later, 'abort')]).toStrictEqual([0, []]);
    });

    test('only the final holder releases the incident, including after a failure', async () => {
        // Given - two overlapping deliveries for one incident
        const locks = new IncidentLocks();
        const budget = new AbortController().signal;
        const gate = Promise.withResolvers<boolean>();
        const first = locks.run('a', budget, async () => {
            await Promise.reject(new Error('refusal'));
        });
        const next = locks.run('a', budget, async () => {
            await gate.promise;
        });
        // Then - the second holder survives the refusal until its own send settles
        await expect(first).rejects.toThrow('refusal');
        expect(locks.size).toBe(1);
        gate.resolve(true);
        await next;
        expect(locks.size).toBe(0);
    });
});
