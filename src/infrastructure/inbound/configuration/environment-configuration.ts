import { LoggerLevelSchema } from '@jterrazz/telemetry';
import { z } from 'zod';

import type {
    Configuration,
    SlackChannels,
} from '../../../application/ports/inbound/configuration.port.js';

// value: the port the platform's chart injects as PORT and probes; the default keeps a bare `npm start` on it.
const DEFAULT_PORT = 8080;

const environmentSchema = z.object({
    HEARTBEAT_URL: z.url({ protocol: /^https$/u }).optional(),
    LOG_LEVEL: LoggerLevelSchema.default('info'),
    PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
    SLACK_BOT_TOKEN: z
        .string()
        .startsWith('xoxb-', 'SLACK_BOT_TOKEN must be a bot token, xoxb-...'),
});

// invariant: a relay that cannot post fails at start, never on the first alert it would have lost.
/** The configuration read from the process environment; throws, naming each variable, when one is missing or malformed. */
export function configurationFrom(
    environment: Readonly<Record<string, string | undefined>>,
): Configuration {
    const parsed = environmentSchema.safeParse(environment);
    const problems = parsed.success
        ? []
        : parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    const channels = channelsFrom(environment, problems);
    if (!parsed.success || channels === undefined) {
        throw new Error(`Invalid environment: ${problems.join('; ')}`);
    }
    const { LOG_LEVEL, PORT, SLACK_BOT_TOKEN } = parsed.data;

    return {
        ...(parsed.data.HEARTBEAT_URL === undefined
            ? {}
            : { heartbeatUrl: parsed.data.HEARTBEAT_URL }),
        http: { host: '0.0.0.0', port: PORT },
        logger: { level: LOG_LEVEL },
        slack: { botToken: SLACK_BOT_TOKEN, channels },
    };
}

// invariant: each severity's channel falls back to SLACK_CHANNEL_ID, the one channel of a local run; a
// severity left with no channel is a problem, since its alerts would have nowhere to go.
function channelsFrom(
    environment: Readonly<Record<string, string | undefined>>,
    problems: string[],
): SlackChannels | undefined {
    const shared = textOf(environment.SLACK_CHANNEL_ID);
    const critical = textOf(environment.SLACK_CHANNEL_CRITICAL) ?? shared;
    const warning = textOf(environment.SLACK_CHANNEL_WARNING) ?? shared;
    if (critical === undefined) {
        problems.push('SLACK_CHANNEL_CRITICAL: unset, and no SLACK_CHANNEL_ID to fall back to');
    }
    if (warning === undefined) {
        problems.push('SLACK_CHANNEL_WARNING: unset, and no SLACK_CHANNEL_ID to fall back to');
    }

    return critical === undefined || warning === undefined ? undefined : { critical, warning };
}

function textOf(value: string | undefined): string | undefined {
    return value === undefined || value === '' ? undefined : value;
}
