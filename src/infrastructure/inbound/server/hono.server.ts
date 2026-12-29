import { traceHttpServer } from '@jterrazz/telemetry';
import type { LoggerPort } from '@jterrazz/telemetry';
import { Hono } from 'hono';

import type {
    ServerConfiguration,
    ServerPort,
} from '../../../application/ports/inbound/server.port.js';
import type { RelayAlertsUseCase } from '../../../application/use-cases/relay-alerts.use-case.js';
import { createGrafanaRouter } from './grafana/grafana.routes.js';
import { createHealthRouter } from './health/health.routes.js';
import { listen } from './listener.js';
import type { Listening } from './listener.js';

export class HonoServer implements ServerPort {
    private readonly app: Hono;
    private listening: Listening | null = null;
    private readonly logger: LoggerPort;

    constructor(
        logger: LoggerPort,
        relayAlerts: Pick<RelayAlertsUseCase, 'execute'>,
        beat?: () => Promise<boolean>,
    ) {
        this.logger = logger;
        this.app = new Hono();
        this.app.route('/health', createHealthRouter());
        this.app.route('/grafana', createGrafanaRouter(relayAlerts, beat));
        this.app.onError((error, c) => {
            this.logger.error('Request failed', { type: error.name });
            return c.json({ error: 'internal error' }, 500);
        });
    }

    /** The route table the app serves, as Hono lists it, which a route-coverage measure reads. */
    get routes(): Hono['routes'] {
        return this.app.routes;
    }

    async request(path: string, init?: RequestInit): Promise<Response> {
        return await this.app.request(path, init);
    }

    async start(configuration: ServerConfiguration): Promise<void> {
        this.listening = await listen(async (request) => {
            if (new URL(request.url).pathname === '/health') {
                return await this.app.fetch(request);
            }
            return await traceHttpServer(request, async () => {
                const response = await this.app.fetch(request);
                this.logger.debug('HTTP request', { status: response.status });
                return response;
            });
        }, configuration);
        this.logger.info('HTTP server listening', {
            host: configuration.host,
            port: this.listening.port,
        });
    }

    async stop(): Promise<void> {
        if (!this.listening) {
            return;
        }
        await this.listening.close();
        this.listening = null;
    }
}
