import { describe, expect, test } from 'vitest';

import { environmentOf } from '../alert-environment.js';
import { titleOf } from '../alert-title.js';
import { severityOf } from '../alert.js';
import { messagesOf } from '../notification.js';
import { firingAlert, resolvedAlert } from './alert.fixtures.js';

describe('notification', () => {
    test('a mixed batch warns once per source and keeps missing data separate', () => {
        // Given - a mixed batch warns once per source and keeps missing data separate
        const labels = {
            severity: 'critical',
            alertname: 'DatasourceError',
            datasource_uid: 'vm',
            grafana_folder: 'Host',
            ref_id: 'A',
            rulename: 'Disk',
        };
        const ended = resolvedAlert({ labels });
        const open = firingAlert({ labels: { ...labels, rulename: 'CPU' } });
        const missing = firingAlert({ labels: { ...labels, alertname: 'DatasourceNoData' } });
        const [empty, error, other] = messagesOf([
            ended,
            open,
            missing,
            resolvedAlert({ labels: { ...labels, datasource_uid: 'logs' } }),
        ]);
        // Then - verify the delivery outcome
        expect(empty).toStrictEqual({
            ...missing,
            labels: { alertname: 'NO DATA · Disk' },
            annotations: {
                summary: 'The query returned no series.',
                action: 'Check the producer and its last scrape.',
            },
        });
        expect(error).toStrictEqual({
            ...open,
            labels: { alertname: 'Query error · vm' },
            annotations: {
                summary: 'Host/Disk (A) · resolved\nHost/CPU (A) · firing',
                action: 'Inspect the failing queries and datasource connectivity.',
            },
        });
        expect(other?.status).toBe('resolved');
        expect(messagesOf([ended, open, missing]).map(severityOf)).toStrictEqual([
            'warning',
            'warning',
        ]);
    });

    test('a check uses the unit, check and shared environment without a value', () => {
        // Given - a check uses the unit, check and shared environment without a value
        const alert = firingAlert({
            labels: { unit: 'shop', check: 'ready', environment: 'shared' },
            annotations: {},
        });
        // Then - verify the delivery outcome
        expect([
            titleOf(alert),
            environmentOf(alert),
            messagesOf([alert])[0]?.annotations,
        ]).toStrictEqual([
            'shop · ready',
            'shared',
            { action: 'Inspect shop / ready in Studio OS.' },
        ]);
        const custom = firingAlert({ ...alert, annotations: { action: 'Read logs.' } });
        expect(messagesOf([custom])).toStrictEqual([custom]);
    });

    test('a partial identity leaves a rule alone and a long summary fits one section', () => {
        // Given - ordinary alerts and a source with a long rule title
        const partial = [
            firingAlert({ labels: { unit: 'shop', alertname: 'disk' } }),
            firingAlert({ labels: { check: 'up', alertname: 'lag' } }),
        ];
        const unknown = firingAlert({ labels: { alertname: 'DatasourceError' } });
        const long = firingAlert({
            labels: { alertname: 'DatasourceError', rulename: 'a'.repeat(3000) },
        });
        // Then - only the error changes
        expect(messagesOf([unknown])[0]?.labels.alertname).toBe('Query error · unknown');
        expect(messagesOf(partial)).toStrictEqual(partial);
        expect(partial.map(titleOf)).toStrictEqual(['Disk', 'Lag']);
        expect(messagesOf([long])[0]?.annotations.summary?.length).toBe(2500);
    });
});
