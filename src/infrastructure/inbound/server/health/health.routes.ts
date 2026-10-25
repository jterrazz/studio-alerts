import { Hono } from 'hono';

// invariant: health is the process answering; Slack being down fails alerts with a 502, never the probes,
// since a restart would not bring Slack back and would drop the notifications Grafana is retrying.
export const createHealthRouter = () => {
    const app = new Hono();

    app.get('/', (c) => c.text('ok'));

    return app;
};
