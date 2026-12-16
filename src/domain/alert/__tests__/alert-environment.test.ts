import { describe, expect, test } from 'vitest';

import { environmentOf } from '../alert-environment.js';
import { firingAlert } from './alert.fixtures.js';

const environmentOfLabels = (labels: Record<string, string>): string | undefined =>
    environmentOf(firingAlert({ labels }));

describe('environmentOf', () => {
    test('the deployment environment label wins over the namespace', () => {
        // Given - both a deployment environment and a prod namespace
        const labels = { deployment_environment: 'next', namespace: 'signews-api-prod' };

        // Then - the label Grafana carries
        expect(environmentOfLabels(labels)).toBe('next');
    });

    test('a namespace ending in -prod or -staging names the environment', () => {
        // Given - an app namespace of each environment, one beside an empty label
        const prod = { namespace: 'signews-api-prod' };
        const staging = { deployment_environment: '', namespace: 'web-staging' };

        // Then - the suffix
        expect([environmentOfLabels(prod), environmentOfLabels(staging)]).toStrictEqual([
            'prod',
            'staging',
        ]);
    });

    test('a service namespace, an unknown suffix or no namespace, names no environment', () => {
        // Given - a service namespace, an unrecognised suffix, others with no suffix, and none
        const namespaces = [
            { namespace: 'services-telemetry' },
            { namespace: 'example-worker' },
            { namespace: 'prod-tools' },
            { namespace: 'preprod' },
            {},
        ];

        // Then - no environment for any of them
        expect(namespaces.map(environmentOfLabels)).toStrictEqual([
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
        ]);
    });
});
