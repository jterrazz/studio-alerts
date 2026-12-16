import type { LoggerLevel } from '@jterrazz/telemetry';

import type { AlertSeverity } from '../../../domain/alert/alert.js';
import type { ServerConfiguration } from './server.port.js';

/** Everything the process reads from its environment, read once at start. */
export interface Configuration {
    heartbeatUrl?: string;
    http: ServerConfiguration;
    logger: { level: LoggerLevel };
    slack: SlackConfiguration;
}

/** The channel each severity's incidents live in; the bot must be a member of each. */
export type SlackChannels = Readonly<Record<AlertSeverity, string>>;

export interface SlackConfiguration {
    /** The bot token, `xoxb-...`, of an app holding `chat:write` and the channels' history scope. */
    botToken: string;
    channels: SlackChannels;
}
