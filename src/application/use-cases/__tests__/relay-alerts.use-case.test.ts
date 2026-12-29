import { NoopLoggerAdapter } from '@jterrazz/telemetry';
import { mockOf } from '@jterrazz/test';
import { describe, expect, test } from 'vitest';

import { firingAlert, resolvedAlert } from '../../../domain/alert/__tests__/alert.fixtures.js';
import type {
    IncidentChannel,
    IncidentStatus,
} from '../../ports/outbound/incident-channel.port.js';
import type { RelayMetricsPort } from '../../ports/outbound/metrics.port.js';
import { RelayAlertsUseCase } from '../relay-alerts.use-case.js';

describe('RelayAlertsUseCase', () => {
    test('one failed delivery leaves later incidents and both outcomes visible', async () => {
        // Given - the first incident is unreadable but another has no message yet
        const posted: string[] = [];
        const channel: IncidentChannel = () => ({
            async find(alert) {
                if (alert.fingerprint === 'missing') {
                    throw new Error('History unavailable');
                }
                return {
                    status: 'absent',
                    async post() {
                        posted.push(alert.fingerprint);
                    },
                };
            },
        });
        const metrics = mockOf<RelayMetricsPort>({ deep: false });
        const relay = new RelayAlertsUseCase(channel, new NoopLoggerAdapter(), metrics);
        const outcome = await relay.execute([
            firingAlert({ fingerprint: 'missing' }),
            firingAlert({ fingerprint: 'other' }),
        ]);

        // Then - one delivery failed and one reached its destination
        expect(outcome).toStrictEqual({ failed: 1, relayed: 1 });
        expect(posted).toStrictEqual(['other']);
        expect(metrics.counter.mock.calls).toStrictEqual([
            ['deliveries', { attributes: { outcome: 'failed' } }],
            ['deliveries', { attributes: { outcome: 'ok' } }],
        ]);
    });

    test('a refused reply leaves a pending resolution that a late opening cannot undo', async () => {
        // Given - the parent accepts edits but replies are interrupted
        const saved: { status: IncidentStatus; replies: number } = { status: 'firing', replies: 0 };
        let available = false;
        const channel: IncidentChannel = () => ({
            async find() {
                return {
                    status: saved.status,
                    async edit(status) {
                        saved.status = status;
                    },
                    async reply() {
                        if (!available) {
                            throw new Error('Interrupted');
                        }
                        saved.replies += 1;
                    },
                };
            },
        });
        const open = () =>
            new RelayAlertsUseCase(
                channel,
                new NoopLoggerAdapter(),
                mockOf<RelayMetricsPort>({ deep: false }),
            );
        const first = await open().execute([resolvedAlert()]);
        const pending = { ...saved };
        available = true;
        const resumed = await open().execute([firingAlert(), resolvedAlert(), resolvedAlert()]);
        // Then - only the first successful resolution writes a reply
        expect(first).toStrictEqual({ failed: 1, relayed: 0 });
        expect(pending).toStrictEqual({ status: 'reply-pending', replies: 0 });
        expect(resumed).toStrictEqual({ failed: 0, relayed: 3 });
        expect(saved).toStrictEqual({ status: 'resolved', replies: 1 });
    });
});
