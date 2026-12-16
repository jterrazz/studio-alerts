import { z } from 'zod';

import type { Alert } from '../../../../domain/alert/alert.js';

const instantSchema = z.iso.datetime({ offset: true }).transform((text) => new Date(text));

// outside: Grafana's webhook contact point, payload version 1; fields the relay does not read are kept
// out of the schema and tolerated, since Grafana adds them across releases.
const alertSchema = z.object({
    annotations: z.record(z.string(), z.string()).default({}),
    dashboardURL: z.string().optional(),
    endsAt: instantSchema,
    fingerprint: z.string().min(1),
    labels: z.record(z.string(), z.string()).default({}),
    panelURL: z.string().optional(),
    silenceURL: z.string().optional(),
    startsAt: instantSchema,
    status: z.enum(['firing', 'resolved']),
});

const notificationSchema = z.object({
    alerts: z.array(alertSchema),
    truncatedAlerts: z.literal(0).optional(),
});

/** The alerts of a Grafana webhook notification, or undefined when the body is not one. */
export function alertsOf(body: unknown): Alert[] | undefined {
    const parsed = notificationSchema.safeParse(body);
    if (!parsed.success) {
        return undefined;
    }

    return parsed.data.alerts.map(
        ({
            annotations,
            dashboardURL,
            endsAt,
            fingerprint,
            labels,
            panelURL,
            silenceURL,
            startsAt,
            status,
        }) => ({
            annotations,
            endsAt,
            fingerprint,
            labels,
            links: {
                ...(dashboardURL === undefined ? {} : { dashboard: dashboardURL }),
                ...(panelURL === undefined ? {} : { panel: panelURL }),
                ...(silenceURL === undefined ? {} : { silence: silenceURL }),
            },
            startsAt,
            status,
        }),
    );
}
