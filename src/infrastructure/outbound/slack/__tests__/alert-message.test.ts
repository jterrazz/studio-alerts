import { describe, expect, test } from 'vitest';

import { firingAlert, resolvedAlert } from '../../../../domain/alert/__tests__/alert.fixtures.js';
import { firingMessage, resolutionReply, resolvedMessage } from '../alert-message.js';

const SINCE = '<!date^1792915200^{time} · {date_short_pretty}|2026-10-25T08:00:00.000Z>';

const LASTED =
    'Lasted 1 h 25 min (<!date^1792915200^{time}|2026-10-25T08:00:00.000Z> → <!date^1792920300^{time}|2026-10-25T09:25:00.000Z>).';

const PANEL = 'https://grafana.jterrazz.com/d/signews-api-service?viewPanel=4';
const RUNBOOK = 'https://github.com/jterrazz/signews-api/blob/main/docs/runbook.md';
const SILENCE = 'https://grafana.jterrazz.com/alerting/silence/new?matcher=alertname';

const button = (text: string, url: string) => ({
    text: { text, type: 'plain_text' },
    type: 'button',
    url,
});

const section = (text: string) => ({ text: { text, type: 'mrkdwn' }, type: 'section' });

const CONTEXT = {
    elements: [{ text: 'signews-api · rule signews-api-eventloop-lag', type: 'mrkdwn' }],
    type: 'context',
};

const MARK = { fingerprint: 'a1b2c3d4e5f60718', startsAt: '2026-10-25T08:00:00.000Z' };

describe('alert-message', () => {
    test('the first post of a critical alert pings the channel and carries every block', () => {
        // Given - the critical fixture, every field filled, opening its incident
        const message = firingMessage(firingAlert(), { firstPost: true });

        // Then - the ping, the five blocks in red, and the incident's mark
        expect(message).toStrictEqual({
            attachment: {
                blocks: [
                    section('🔴 *signews-api · Event-loop lag high*  `CRITICAL`'),
                    section('Requests wait on a blocked event loop.'),
                    {
                        fields: [
                            { text: '*Environment*\nprod', type: 'mrkdwn' },
                            { text: `*Since*\n${SINCE}`, type: 'mrkdwn' },
                            { text: '*Value*\n412 ms', type: 'mrkdwn' },
                        ],
                        type: 'section',
                    },
                    {
                        elements: [
                            button('Open panel', PANEL),
                            button('Runbook', RUNBOOK),
                            button('Silence', SILENCE),
                        ],
                        type: 'actions',
                    },
                    CONTEXT,
                ],
                color: '#E01E5A',
                fallback:
                    '🔴 signews-api · Event-loop lag high: Requests wait on a blocked event loop.',
            },
            mark: { ...MARK, status: 'firing' },
            text: '<!here>',
        });
    });

    test('a refresh of a critical alert does not ping again', () => {
        // Given - the critical fixture, refreshing a message already posted
        const message = firingMessage(firingAlert(), { firstPost: false });

        // Then - nothing above the attachment, whose fallback is unchanged
        expect(message.text).toBe('');
        expect(message.attachment?.fallback).toBe(
            '🔴 signews-api · Event-loop lag high: Requests wait on a blocked event loop.',
        );
    });

    test('a warning is orange and never pings, even on its first post', () => {
        // Given - a warning opening its incident
        const message = firingMessage(
            firingAlert({
                labels: { alertname: 'Disk almost full', grafana_folder: '', severity: 'warning' },
            }),
            { firstPost: true },
        );

        // Then - an orange marker and bar, a WARNING badge, no ping, and a rule in no folder
        expect([
            message.attachment?.fallback,
            message.text,
            message.attachment?.color,
            message.attachment?.blocks[0],
            message.attachment?.blocks.at(-1),
        ]).toStrictEqual([
            '🟠 Disk almost full: Requests wait on a blocked event loop.',
            '',
            '#ECB22E',
            section('🟠 *Disk almost full*  `WARNING`'),
            {
                elements: [{ text: 'rule Disk almost full', type: 'mrkdwn' }],
                type: 'context',
            },
        ]);
    });

    test('an alert with no annotation, no environment and no link keeps the title, the start and the rule', () => {
        // Given - a rule with empty annotations, no namespace, no folder and no link
        const alert = firingAlert({
            annotations: { summary: '', value: '' },
            labels: { alertname: 'disk almost full', severity: 'critical' },
            links: {},
        });

        // Then - three blocks: the title, the start, the rule
        expect(firingMessage(alert, { firstPost: false })).toStrictEqual({
            attachment: {
                blocks: [
                    section('🔴 *Disk almost full*  `CRITICAL`'),
                    { fields: [{ text: `*Since*\n${SINCE}`, type: 'mrkdwn' }], type: 'section' },
                    {
                        elements: [{ text: 'rule disk almost full', type: 'mrkdwn' }],
                        type: 'context',
                    },
                ],
                color: '#E01E5A',
                fallback: '🔴 Disk almost full',
            },
            mark: { ...MARK, status: 'firing' },
            text: '',
        });
    });

    test('a link that is not https is left out, and the dashboard stands in for a panel', () => {
        // Given - a panel and a runbook on http, and a relative silence link
        const message = firingMessage(
            firingAlert({
                annotations: { runbook_url: 'http://wiki.local/runbook' },
                links: {
                    dashboard: 'https://grafana.jterrazz.com/d/signews-api-service',
                    panel: 'http://localhost:3000/d/x?viewPanel=4',
                    silence: '/alerting/silence/new',
                },
            }),
            { firstPost: false },
        );

        // Then - one button, on the dashboard
        expect(message.attachment?.blocks[2]).toStrictEqual({
            elements: [button('Open panel', 'https://grafana.jterrazz.com/d/signews-api-service')],
            type: 'actions',
        });
    });

    test('text from labels and annotations is escaped, so it cannot ping or link', () => {
        // Given - labels and annotations full of mrkdwn control characters
        const message = firingMessage(
            firingAlert({
                annotations: { summary: '<!channel> p99 > 2s', value: 'a & b' },
                labels: {
                    alertname: 'Errors <5xx>',
                    deployment_environment: '<prod>',
                    grafana_folder: 'a&b',
                    severity: 'critical',
                },
                links: {},
            }),
            { firstPost: false },
        );

        // Then - every one escaped, in the fallback and in each block
        expect([message.attachment?.fallback, message.attachment?.blocks]).toStrictEqual([
            '🔴 a&amp;b · Errors &lt;5xx&gt;: &lt;!channel&gt; p99 &gt; 2s',
            [
                section('🔴 *a&amp;b · Errors &lt;5xx&gt;*  `CRITICAL`'),
                section('&lt;!channel&gt; p99 &gt; 2s'),
                {
                    fields: [
                        { text: '*Environment*\n&lt;prod&gt;', type: 'mrkdwn' },
                        { text: `*Since*\n${SINCE}`, type: 'mrkdwn' },
                        { text: '*Value*\na &amp; b', type: 'mrkdwn' },
                    ],
                    type: 'section',
                },
                {
                    elements: [{ text: 'a&amp;b · rule Errors &lt;5xx&gt;', type: 'mrkdwn' }],
                    type: 'context',
                },
            ],
        ]);
    });

    test('a resolved incident turns green, says how long it lasted, and keeps the panel and the runbook', () => {
        // Given - the fixture, resolved after 1 h 25 min
        const message = resolvedMessage(resolvedAlert());

        // Then - green, the duration between two dates, two buttons, the rule
        expect(message).toStrictEqual({
            attachment: {
                blocks: [
                    section('🟢 *Resolved · signews-api · Event-loop lag high*'),
                    section(LASTED),
                    {
                        elements: [button('Open panel', PANEL), button('Runbook', RUNBOOK)],
                        type: 'actions',
                    },
                    CONTEXT,
                ],
                color: '#2EB67D',
                fallback: '🟢 Resolved · signews-api · Event-loop lag high',
            },
            mark: { ...MARK, status: 'resolved' },
            text: '',
        });
    });

    test('a resolved incident with no link carries no actions block', () => {
        // Given - a resolved alert with neither runbook nor link
        const message = resolvedMessage(resolvedAlert({ annotations: {}, links: {} }));

        // Then - the title, the duration and the rule alone
        expect(message.attachment?.blocks).toStrictEqual([
            section('🟢 *Resolved · signews-api · Event-loop lag high*'),
            section(LASTED),
            CONTEXT,
        ]);
    });

    test('the reply dates the resolution, the duration and the last value', () => {
        // Given - the fixture, resolved with a value
        const reply = resolutionReply(resolvedAlert());

        // Then - when, after how long, and the last value
        expect(reply).toStrictEqual({
            text: 'Resolved at <!date^1792920300^{time} · {date_short_pretty}|2026-10-25T09:25:00.000Z>, after 1 h 25 min. Last value: 412 ms.',
        });
    });

    test('a reply with no value states the resolution alone', () => {
        // Given - a resolved alert with an empty value
        const reply = resolutionReply(resolvedAlert({ annotations: { value: '' } }));

        // Then - when, and after how long
        expect(reply).toStrictEqual({
            text: 'Resolved at <!date^1792920300^{time} · {date_short_pretty}|2026-10-25T09:25:00.000Z>, after 1 h 25 min.',
        });
    });

    test('renders the action with escaped text', () => {
        // Given - an explicit first step
        const alert = firingAlert({ annotations: { action: 'Read <logs>' } });
        // Then - the first step gets a section
        expect(firingMessage(alert, { firstPost: true }).attachment?.blocks).toContainEqual(
            section('*First step* Read &lt;logs&gt;'),
        );
    });
});
