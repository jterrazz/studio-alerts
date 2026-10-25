import { LoggerLevelSchema } from '@jterrazz/telemetry';
import { z } from 'zod';

import type { Configuration } from '../../../application/ports/inbound/configuration.port.js';

// value: the port the platform's app chart injects as PORT and probes; the default keeps a bare `npm start` on it.
const DEFAULT_PORT = 8080;

const environmentSchema = z.object({
    LOG_LEVEL: LoggerLevelSchema.default('info'),
    PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
    SLACK_BOT_TOKEN: z
        .string()
        .startsWith('xoxb-', 'SLACK_BOT_TOKEN must be a bot token, xoxb-...'),
    SLACK_CHANNEL_ID: z.string().min(1),
});

// invariant: a relay that cannot post fails at start, never on the first alert it would have lost.
/** The configuration read from the process environment; throws, naming each variable, when one is missing or malformed. */
export function configurationFrom(
    environment: Readonly<Record<string, string | undefined>>,
): Configuration {
    const parsed = environmentSchema.safeParse(environment);
    if (!parsed.success) {
        const problems = parsed.error.issues.map(
            (issue) => `${issue.path.join('.')}: ${issue.message}`,
        );
        throw new Error(`Invalid environment: ${problems.join('; ')}`);
    }
    const { LOG_LEVEL, PORT, SLACK_BOT_TOKEN, SLACK_CHANNEL_ID } = parsed.data;

    return {
        http: { host: '0.0.0.0', port: PORT },
        logger: { level: LOG_LEVEL },
        slack: { botToken: SLACK_BOT_TOKEN, channelId: SLACK_CHANNEL_ID },
    };
}
