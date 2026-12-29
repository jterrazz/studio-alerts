import { createLogger, createMetrics } from '@jterrazz/telemetry';
import type { LoggerPort } from '@jterrazz/telemetry';

import type { Configuration } from '../application/ports/inbound/configuration.port.js';
import type { ServerPort } from '../application/ports/inbound/server.port.js';
import type { RelayMetrics, RelayMetricsPort } from '../application/ports/outbound/metrics.port.js';
import { RelayAlertsUseCase } from '../application/use-cases/relay-alerts.use-case.js';
import { configurationFrom } from '../infrastructure/inbound/configuration/environment-configuration.js';
import { HonoServer } from '../infrastructure/inbound/server/hono.server.js';
import { heartbeat } from '../infrastructure/outbound/heartbeat/heartbeat.js';
import { slackIncidents } from '../infrastructure/outbound/slack/incident-channel.js';
import type { SlackClient } from '../infrastructure/outbound/slack/slack-client.js';
import { SlackWebApi } from '../infrastructure/outbound/slack/slack-web-api.js';

// invariant: the prefix of every metric the relay exports: `studio_alerts.deliveries` is written by
// the collector as `studio_alerts_deliveries_total`.
const METRICS_NAMESPACE = 'studio_alerts';

type Ports = {
    metrics: RelayMetricsPort;
    slack: SlackClient;
};

export type App = AsyncDisposable & {
    logger: Pick<LoggerPort, 'info'>;
    server: Pick<ServerPort, 'request'>;
    start: () => Promise<void>;
};

/** Builds the app: the logger, the Slack client and the metrics unless handed in, the use case, and the server in front of it. */
export function compose(
    configuration: Configuration = configurationFrom(process.env),
    overrides: Partial<Ports> = {},
): App {
    const logger = createLogger({ level: configuration.logger.level });
    const slack = overrides.slack ?? new SlackWebApi(configuration.slack.botToken);
    // outside: a no-op until `@jterrazz/telemetry/register` starts the SDK, which it does only where
    // OTEL_EXPORTER_OTLP_ENDPOINT is set.
    const metrics =
        overrides.metrics ?? createMetrics<RelayMetrics>({ namespace: METRICS_NAMESPACE });
    const relayAlerts = new RelayAlertsUseCase(
        slackIncidents(slack, configuration.slack.channels),
        logger,
        metrics,
    );
    const { heartbeatUrl, http } = configuration;
    const server = new HonoServer(
        logger,
        relayAlerts,
        heartbeatUrl === undefined
            ? undefined
            : async () => {
                  const accepted = await heartbeat(
                      heartbeatUrl,
                      slack,
                      configuration.slack.channels,
                  );
                  logger.info('Alerting heartbeat', { accepted });
                  return accepted;
              },
    );

    return {
        [Symbol.asyncDispose]: async () => {
            await server.stop();
        },
        logger,
        server,
        start: async () => {
            await server.start(http);
        },
    };
}
