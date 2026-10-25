import { createLogger } from '@jterrazz/telemetry';
import type { LoggerPort } from '@jterrazz/telemetry';

import type { Configuration } from '../application/ports/inbound/configuration.port.js';
import type { ServerPort } from '../application/ports/inbound/server.port.js';
import type { SlackPort } from '../application/ports/outbound/slack.port.js';
import { RelayAlertsUseCase } from '../application/use-cases/relay-alerts.use-case.js';
import { configurationFrom } from '../infrastructure/inbound/configuration/environment-configuration.js';
import { HonoServer } from '../infrastructure/inbound/server/hono.server.js';
import { SlackWebApi } from '../infrastructure/outbound/slack/slack-web-api.js';

/** The ports a caller may hand in place of the ones the app builds. */
export type Ports = {
    slack: SlackPort;
};

export type App = AsyncDisposable & {
    configuration: Configuration;
    logger: LoggerPort;
    server: HonoServer & ServerPort;
};

/** Builds the app: the logger, the Slack client unless one is handed in, the use case, and the server in front of it. */
export function compose(
    configuration: Configuration = configurationFrom(process.env),
    overrides: Partial<Ports> = {},
): App {
    const logger = createLogger({ level: configuration.logger.level });
    const slack = overrides.slack ?? new SlackWebApi(configuration.slack.botToken);
    const relayAlerts = new RelayAlertsUseCase(slack, configuration.slack.channels, logger);
    const server = new HonoServer(logger, relayAlerts);

    return {
        [Symbol.asyncDispose]: async () => {
            await server.stop();
        },
        configuration,
        logger,
        server,
    };
}
