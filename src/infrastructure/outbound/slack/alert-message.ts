import type { IncidentStatus } from '../../../application/ports/outbound/incident-channel.port.js';
import { environmentOf } from '../../../domain/alert/alert-environment.js';
import { titleOf } from '../../../domain/alert/alert-title.js';
import { incidentOf, severityOf } from '../../../domain/alert/alert.js';
import type { Alert, AlertSeverity } from '../../../domain/alert/alert.js';
import { durationBetween } from '../../../domain/alert/incident-duration.js';
import { escapeMrkdwn, slackDate } from './mrkdwn.js';
import type { MrkdwnText, SlackBlock, SlackButton, SlackMessage } from './slack-client.js';

// value: Slack's own brand red, yellow and green, the colours its users already read as down, degraded, fine.
const COLOURS = { critical: '#E01E5A', resolved: '#2EB67D', warning: '#ECB22E' } as const;

const MARKERS: Readonly<Record<AlertSeverity, string>> = { critical: '🔴', warning: '🟠' };

const SINCE_FORMAT = '{time} · {date_short_pretty}';

// outside: the label Grafana stamps with the uid of the rule that fired.
const RULE_UID_LABEL = '__alert_rule_uid__';

/** The message of a firing alert; `firstPost` is whether it opens the incident, the one post that pings the channel when critical. */
export function firingMessage(alert: Alert, { firstPost }: { firstPost: boolean }): SlackMessage {
    const severity = severityOf(alert);
    const title = escapeMrkdwn(titleOf(alert));
    const summary = textOf(alert.annotations.summary);
    const action = textOf(alert.annotations.action);
    const blocks: SlackBlock[] = [
        section(`${MARKERS[severity]} *${title}*  \`${severity.toUpperCase()}\``),
        ...(summary === undefined ? [] : [section(summary)]),
        ...(action === undefined ? [] : [section(`*First step* ${action}`)]),
        { fields: factsOf(alert), type: 'section' },
        ...actionsOf([panelButton(alert), runbookButton(alert), silenceButton(alert)]),
        contextOf(alert),
    ];
    // invariant: only the post that opens a critical incident pings; an update of it never notifies. The mention is
    // the one line above the attachment: anything more there repeats what the attachment already says.
    const ping = firstPost && severity === 'critical' ? '<!here>' : '';

    return {
        attachment: {
            blocks,
            color: COLOURS[severity],
            fallback: `${MARKERS[severity]} ${title}${summary === undefined ? '' : `: ${summary}`}`,
        },
        mark: { ...incidentOf(alert), status: 'firing' },
        text: ping,
    };
}

/** The message an incident ends as: green, how long it lasted, and the links still worth opening. */
export function resolvedMessage(
    alert: Alert,
    status: Exclude<IncidentStatus, 'firing'> = 'resolved',
): SlackMessage {
    const title = escapeMrkdwn(titleOf(alert));
    const start = slackDate(alert.startsAt, '{time}');
    const end = slackDate(alert.endsAt, '{time}');
    const blocks: SlackBlock[] = [
        section(`🟢 *Resolved · ${title}*`),
        section(`Lasted ${durationBetween(alert.startsAt, alert.endsAt)} (${start} → ${end}).`),
        ...actionsOf([panelButton(alert), runbookButton(alert)]),
        contextOf(alert),
    ];

    return {
        attachment: { blocks, color: COLOURS.resolved, fallback: `🟢 Resolved · ${title}` },
        mark: { ...incidentOf(alert), status },
        text: '',
    };
}

/** The thread reply that records the resolution under the incident's message, which an edit alone would not timestamp. */
export function resolutionReply(alert: Alert): SlackMessage {
    const value = textOf(alert.annotations.value);
    const resolvedAt = slackDate(alert.endsAt, SINCE_FORMAT);
    const lasted = durationBetween(alert.startsAt, alert.endsAt);

    return {
        text: `Resolved at ${resolvedAt}, after ${lasted}.${value === undefined ? '' : ` Last value: ${value}.`}`,
    };
}

function factsOf(alert: Alert): MrkdwnText[] {
    const environment = environmentOf(alert);
    const value = textOf(alert.annotations.value);

    return [
        ...(environment === undefined
            ? []
            : [mrkdwn(`*Environment*\n${escapeMrkdwn(environment)}`)]),
        mrkdwn(`*Since*\n${slackDate(alert.startsAt, SINCE_FORMAT)}`),
        ...(value === undefined ? [] : [mrkdwn(`*Value*\n${value}`)]),
    ];
}

function textOf(annotation: string | undefined): string | undefined {
    return annotation === undefined || annotation === '' ? undefined : escapeMrkdwn(annotation);
}

// invariant: an actions block with no element is refused by Slack, so a message with no link carries none.
function actionsOf(buttons: (SlackButton | undefined)[]): SlackBlock[] {
    const elements = buttons.filter((candidate) => candidate !== undefined);

    return elements.length === 0 ? [] : [{ elements, type: 'actions' }];
}

function panelButton({ links }: Alert): SlackButton | undefined {
    return linkButton('Open panel', [links.panel, links.dashboard].find(isHttps));
}

function runbookButton({ annotations }: Alert): SlackButton | undefined {
    return linkButton('Runbook', [annotations.runbook_url].find(isHttps));
}

function silenceButton({ links }: Alert): SlackButton | undefined {
    return linkButton('Silence', [links.silence].find(isHttps));
}

function linkButton(label: string, url: string | undefined): SlackButton | undefined {
    return url === undefined
        ? undefined
        : { text: { text: label, type: 'plain_text' }, type: 'button', url };
}

// hazard: Slack refuses a whole message over one button url that is not absolute https, a 502 per alert.
function isHttps(url: string | undefined): url is string {
    return url?.startsWith('https://') === true;
}

function contextOf({ labels }: Alert): SlackBlock {
    const rule = labels[RULE_UID_LABEL] ?? labels.alertname ?? '';
    const folder = labels.grafana_folder ?? '';
    const where = folder === '' ? '' : `${folder} · `;

    return { elements: [mrkdwn(escapeMrkdwn(`${where}rule ${rule}`))], type: 'context' };
}

function section(text: string): SlackBlock {
    return { text: mrkdwn(text), type: 'section' };
}

function mrkdwn(text: string): MrkdwnText {
    return { text, type: 'mrkdwn' };
}
