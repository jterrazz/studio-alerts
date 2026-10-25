import type { LoggerLevel } from '@jterrazz/telemetry';

import type { ServerConfiguration } from './server.port.js';

/** Everything the process reads from its environment, read once at start. */
export interface Configuration {
    http: ServerConfiguration;
    logger: { level: LoggerLevel };
    slack: SlackConfiguration;
}

export interface SlackConfiguration {
    /** The bot token, `xoxb-...`, of an app holding `chat:write` and the channel's history scope. */
    botToken: string;
    /** The channel every alert is posted to; the bot must be a member. */
    channelId: string;
}
