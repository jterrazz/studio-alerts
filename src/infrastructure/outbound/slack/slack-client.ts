import type { IncidentStatus } from '../../../application/ports/outbound/incident-channel.port.js';
import type { Incident } from '../../../domain/alert/alert.js';

/** The channels the relay writes to, as the Slack Web API exposes them. Every method rejects when Slack refuses or cannot be reached. */
export interface SlackClient {
    forBatch: (signal: AbortSignal) => SlackSession;
}

export interface SlackSession {
    authenticate: () => Promise<void>;
    /** Posts a message to the channel, or into a thread of it when `threadTs` is set, and resolves to its `ts`. */
    post: (channel: string, message: SlackMessage, threadTs?: string) => Promise<string>;

    /** One page of the channel's messages posted at or after `oldest` (unix seconds), newest first. */
    readHistory: (channel: string, query: HistoryQuery) => Promise<HistoryPage>;

    /** Replaces the text, the attachment and the mark of the message at `ts` in the channel. */
    update: (channel: string, ts: string, message: SlackMessage) => Promise<void>;
}

/** The mark a message carries so a later notification can find it again: which incident, in which state. */
export interface IncidentMark extends Incident {
    status: IncidentStatus;
}

export interface SlackMessage {
    /** The attachment holding the blocks, so the colour bar shows. */
    attachment?: SlackAttachment;
    mark?: IncidentMark;
    /** The line shown above the attachment: empty for an alert, whose attachment says everything, but for the
     * mention that pings the channel, which Slack ignores inside an attachment. */
    text: string;
}

export interface SlackAttachment {
    blocks: SlackBlock[];
    color: string;
    /** What a notification and a client without blocks show in the attachment's place. */
    fallback: string;
}

export type SlackBlock =
    | { elements: MrkdwnText[]; type: 'context' }
    | { elements: SlackButton[]; type: 'actions' }
    | { fields: MrkdwnText[]; type: 'section' }
    | { text: MrkdwnText; type: 'section' };

export interface MrkdwnText {
    text: string;
    type: 'mrkdwn';
}

export interface SlackButton {
    text: { text: string; type: 'plain_text' };
    type: 'button';
    url: string;
}

export interface HistoryQuery {
    /** The `nextCursor` of the page before, undefined for the first page. */
    cursor: string | undefined;
    oldest: number;
}

export interface HistoryPage {
    messages: PostedMessage[];
    /** The cursor of the next page, absent on the last one. */
    nextCursor?: string;
}

export interface PostedMessage {
    mark?: IncidentMark;
    ts: string;
}
