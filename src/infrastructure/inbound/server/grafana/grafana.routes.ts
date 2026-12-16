import { Hono } from 'hono';

import type { RelayAlertsUseCase } from '../../../../application/use-cases/relay-alerts.use-case.js';
import { alertsOf } from './grafana-notification.js';

/** The webhook Grafana's contact point calls: 200 once every alert reached Slack, 502 when one did not, which a later group notification may repeat. */
export const createGrafanaRouter = (relayAlerts: RelayAlertsUseCase) => {
    const app = new Hono();

    app.post('/', async (c) => {
        const body: unknown = await c.req.json().catch(() => undefined);
        const alerts = alertsOf(body);
        if (alerts === undefined) {
            return c.json({ error: 'not a Grafana webhook notification' }, 400);
        }
        const { failed, relayed } = await relayAlerts.execute(alerts);
        if (failed > 0) {
            return c.json({ failed, relayed }, 502);
        }

        return c.json({ relayed }, 200);
    });

    return app;
};
