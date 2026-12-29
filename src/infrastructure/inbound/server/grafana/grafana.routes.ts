import { createTracer } from '@jterrazz/telemetry';
import { Hono } from 'hono';

import type { RelayAlertsUseCase } from '../../../../application/use-cases/relay-alerts.use-case.js';
import { alertsOf } from './grafana-notification.js';
import { freshHeartbeat } from './heartbeat.js';

/** The webhook Grafana's contact point calls: 200 once every alert reached Slack, 502 when one did not, which a later group notification may repeat. */
export const createGrafanaRouter = (
    relayAlerts: Pick<RelayAlertsUseCase, 'execute'>,
    beat?: () => Promise<boolean>,
) => {
    const app = new Hono();

    app.post(async (c) => {
        createTracer().setAttribute('http.route', '/grafana');
        const body: unknown = await c.req.json().catch(() => undefined);
        const alerts = alertsOf(body);
        if (alerts === undefined) {
            return c.json({ error: 'not a Grafana webhook notification' }, 400);
        }
        if (
            typeof body === 'object' &&
            body !== null &&
            'receiver' in body &&
            body.receiver === 'studio-alerts-heartbeat'
        ) {
            if (!freshHeartbeat(body, Date.now() / 1000)) {
                return c.json({ error: 'invalid heartbeat' }, 400);
            }
            if (beat === undefined || !(await beat())) {
                return c.json({ error: 'heartbeat unavailable' }, 502);
            }
            return c.json({ relayed: 1 }, 200);
        }
        // value: reserve five seconds of Grafana's 30-second timeout for transport and the response.
        const { failed, relayed } = await relayAlerts.execute(alerts, AbortSignal.timeout(25_000));
        if (failed > 0) {
            return c.json({ failed, relayed }, 502);
        }

        return c.json({ relayed }, 200);
    });

    return app;
};
