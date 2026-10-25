import type { Alert } from '../alert.js';

/** A critical alert of signews-api firing since 08:00 UTC, every field Grafana can send filled. */
export function firingAlert(overrides: Partial<Alert> = {}): Alert {
    return {
        annotations: {
            runbook_url: 'https://github.com/jterrazz/signews-api/blob/main/docs/runbook.md',
            summary: 'Requests wait on a blocked event loop.',
            value: '412 ms',
        },
        endsAt: new Date('0001-01-01T00:00:00Z'),
        fingerprint: 'a1b2c3d4e5f60718',
        labels: {
            __alert_rule_uid__: 'signews-api-eventloop-lag',
            alertname: 'signews-api event-loop lag high',
            grafana_folder: 'signews-api',
            namespace: 'signews-api-prod',
            severity: 'critical',
        },
        links: {
            dashboard: 'https://grafana.jterrazz.com/d/signews-api-service',
            panel: 'https://grafana.jterrazz.com/d/signews-api-service?viewPanel=4',
            silence: 'https://grafana.jterrazz.com/alerting/silence/new?matcher=alertname',
        },
        startsAt: new Date('2026-10-25T08:00:00Z'),
        status: 'firing',
        ...overrides,
    };
}

/** The same alert, resolved at 09:25 UTC. */
export function resolvedAlert(overrides: Partial<Alert> = {}): Alert {
    return firingAlert({
        endsAt: new Date('2026-10-25T09:25:00Z'),
        status: 'resolved',
        ...overrides,
    });
}
