import { describe, expect, test } from 'vitest';

import { incidentOf, severityOf } from '../alert.js';
import { firingAlert } from './alert.fixtures.js';

describe('alert', () => {
    test('a rule labelled critical is critical', () => {
        // Given - the fixture's critical rule
        const alert = firingAlert();

        // Then - it is shown critical
        expect(severityOf(alert)).toBe('critical');
    });

    test('a rule labelled warning is a warning', () => {
        // Given - a warning rule
        const alert = firingAlert({ labels: { severity: 'warning' } });

        // Then - it is shown as a warning
        expect(severityOf(alert)).toBe('warning');
    });

    test('any other severity, or none, is shown as a warning', () => {
        // Given - a severity the relay does not know, and none at all
        const info = firingAlert({ labels: { severity: 'info' } });
        const unlabelled = firingAlert({ labels: {} });

        // Then - both read as warnings
        expect([severityOf(info), severityOf(unlabelled)]).toStrictEqual(['warning', 'warning']);
    });

    test('an incident is the fingerprint and the start, as ISO text', () => {
        // Given - the fixture firing since 08:00 UTC
        const alert = firingAlert();

        // Then - its series and its start
        expect(incidentOf(alert)).toStrictEqual({
            fingerprint: 'a1b2c3d4e5f60718',
            startsAt: '2026-10-25T08:00:00.000Z',
        });
    });
});
