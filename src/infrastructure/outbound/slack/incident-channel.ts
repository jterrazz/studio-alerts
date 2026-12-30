import type { SlackChannels } from '../../../application/ports/inbound/configuration.port.js';
import type {
    IncidentChannel,
    IncidentMessage,
    IncidentStatus,
} from '../../../application/ports/outbound/incident-channel.port.js';
import { incidentOf, severityOf } from '../../../domain/alert/alert.js';
import type { Alert } from '../../../domain/alert/alert.js';
import { firingMessage, resolutionReply, resolvedMessage } from './alert-message.js';
import type { SlackClient, SlackSession } from './slack-client.js';
import { SlackError } from './slack-error.js';

// value: a minute absorbs the drift between Grafana's start time and Slack's clock.
const LOOKBACK_SECONDS = 60;

// value: five pages cover up to a thousand messages. Older incidents start a new message.
const MAX_PAGES = 5;

async function lookup(slack: Pick<SlackSession, 'readHistory'>, channel: string, alert: Alert) {
    const { fingerprint, startsAt } = incidentOf(alert);
    const oldest = Math.floor(alert.startsAt.getTime() / 1000) - LOOKBACK_SECONDS;
    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
        const history = await slack.readHistory(channel, { cursor, oldest });
        for (const { mark, ts } of history.messages) {
            if (mark?.fingerprint === fingerprint && mark.startsAt === startsAt) {
                return { ts, status: mark.status };
            }
        }
        cursor = history.nextCursor;
        if (cursor === undefined) {
            break;
        }
        if (seen.has(cursor)) {
            throw new SlackError('conversations.history', 'History cursor repeated');
        }
        seen.add(cursor);
    }
    return null;
}

function editMessage(alert: Alert, status: IncidentStatus) {
    if (status === 'firing') {
        return firingMessage(alert, { firstPost: false });
    }
    return resolvedMessage(alert, status);
}

export function slackIncidents(api: SlackClient, channels: SlackChannels): IncidentChannel {
    return (budget) => {
        const slack = api.forBatch(budget);
        return {
            async find(alert): Promise<IncidentMessage> {
                // hazard: changing severity moves the lookup to a different channel.
                const channel = channels[severityOf(alert)];
                const posted = await lookup(slack, channel, alert);
                if (posted === null) {
                    return {
                        status: 'absent',
                        async post() {
                            const message =
                                alert.status === 'firing'
                                    ? firingMessage(alert, { firstPost: true })
                                    : resolvedMessage(alert);
                            await slack.post(channel, message);
                        },
                    };
                }
                return {
                    status: posted.status,
                    async edit(status) {
                        await slack.update(channel, posted.ts, editMessage(alert, status));
                    },
                    async reply() {
                        await slack.post(channel, resolutionReply(alert), posted.ts);
                    },
                };
            },
        };
    };
}
