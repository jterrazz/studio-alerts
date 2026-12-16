import { file } from '@jterrazz/test';
import { describe, expect, test } from 'vitest';

import { api, testSlack } from '../../api.specification.js';

const POSTED_TS = '1792915201.000100';

const INCIDENT = { fingerprint: 'a1b2c3d4e5f60718', startsAt: '2026-10-25T08:00:00.000Z' };

describe('relay', () => {
    test('a firing alert with no message yet is posted, red, pinging the channel', async () => {
        // Given - an empty channel
        testSlack.reset();

        const result = await api.post('/grafana', file('./__requests__/firing.json'));

        // Then - 200, and one message posted with the incident's mark
        expect(result.response).toMatch(`
            HTTP/1.1 200 OK
            content-type: application/json

            {"relayed": 1}
        `);
        expect(testSlack.calls).toStrictEqual([
            {
                channel: 'C0CRITICAL',
                method: 'readHistory',
                query: { cursor: undefined, oldest: 1_792_915_140 },
            },
            {
                message: {
                    attachment: {
                        blocks: [
                            {
                                text: {
                                    text: '🔴 *signews-api · Event-loop lag high*  `CRITICAL`',
                                    type: 'mrkdwn',
                                },
                                type: 'section',
                            },
                            {
                                text: {
                                    text: 'Requests wait on a blocked event loop.',
                                    type: 'mrkdwn',
                                },
                                type: 'section',
                            },
                            {
                                fields: [
                                    { text: '*Environment*\nprod', type: 'mrkdwn' },
                                    {
                                        text: '*Since*\n<!date^1792915200^{time} · {date_short_pretty}|2026-10-25T08:00:00.000Z>',
                                        type: 'mrkdwn',
                                    },
                                    { text: '*Value*\n412 ms', type: 'mrkdwn' },
                                ],
                                type: 'section',
                            },
                            {
                                elements: [
                                    {
                                        text: { text: 'Open panel', type: 'plain_text' },
                                        type: 'button',
                                        url: 'https://grafana.jterrazz.com/d/signews-api-service?viewPanel=4',
                                    },
                                    {
                                        text: { text: 'Runbook', type: 'plain_text' },
                                        type: 'button',
                                        url: 'https://github.com/jterrazz/signews-api/blob/main/docs/runbook.md',
                                    },
                                    {
                                        text: { text: 'Silence', type: 'plain_text' },
                                        type: 'button',
                                        url: 'https://grafana.jterrazz.com/alerting/silence/new?matcher=alertname',
                                    },
                                ],
                                type: 'actions',
                            },
                            {
                                elements: [
                                    {
                                        text: 'signews-api · rule signews-api-eventloop-lag',
                                        type: 'mrkdwn',
                                    },
                                ],
                                type: 'context',
                            },
                        ],
                        color: '#E01E5A',
                        fallback:
                            '🔴 signews-api · Event-loop lag high: Requests wait on a blocked event loop.',
                    },
                    mark: { ...INCIDENT, status: 'firing' },
                    text: '<!here>',
                },
                channel: 'C0CRITICAL',
                method: 'post',
            },
        ]);
    });

    test('a resolved alert turns its message green and replies in its thread', async () => {
        // Given - the incident's message, posted while it fired
        testSlack.reset();
        testSlack.holds('C0CRITICAL', { mark: { ...INCIDENT, status: 'firing' }, ts: POSTED_TS });

        const result = await api.post('/grafana', {
            status: 'resolved',
            version: '1',
            alerts: [
                {
                    status: 'resolved',
                    labels: {
                        __alert_rule_uid__: 'signews-api-eventloop-lag',
                        alertname: 'signews-api event-loop lag high',
                        grafana_folder: 'signews-api',
                        namespace: 'signews-api-prod',
                        severity: 'critical',
                    },
                    annotations: {
                        summary: 'Requests wait on a blocked event loop.',
                        value: '38 ms',
                    },
                    startsAt: '2026-10-25T08:00:00Z',
                    endsAt: '2026-10-25T09:25:00Z',
                    fingerprint: 'a1b2c3d4e5f60718',
                    panelURL: 'https://grafana.jterrazz.com/d/signews-api-service?viewPanel=4',
                },
            ],
        });

        // Then - 200, the message updated in place, then one reply in its thread
        expect(result.response).toMatch(`
            HTTP/1.1 200 OK
            content-type: application/json

            {"relayed": 1}
        `);
        expect(testSlack.calls).toMatchObject([
            {
                channel: 'C0CRITICAL',
                method: 'readHistory',
                query: { cursor: undefined, oldest: 1_792_915_140 },
            },
            {
                message: {
                    attachment: { fallback: '🟢 Resolved · signews-api · Event-loop lag high' },
                    mark: { ...INCIDENT, status: 'reply-pending' },
                    text: '',
                },
                channel: 'C0CRITICAL',
                method: 'update',
                ts: POSTED_TS,
            },
            {
                message: {
                    text: 'Resolved at <!date^1792920300^{time} · {date_short_pretty}|2026-10-25T09:25:00.000Z>, after 1 h 25 min. Last value: 38 ms.',
                },
                channel: 'C0CRITICAL',
                method: 'post',
                threadTs: POSTED_TS,
            },
            { method: 'update', message: { mark: { ...INCIDENT, status: 'resolved' } } },
        ]);
    });
});
