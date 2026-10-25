import { describe, expect, test } from 'vitest';

import { escapeMrkdwn, slackDate } from '../mrkdwn.js';

describe('mrkdwn', () => {
    test('the three control characters are escaped, an ampersand first', () => {
        // Given - text that would ping and link in Slack
        const text = 'a <b> & <!here>';

        // Then - it reads as text
        expect(escapeMrkdwn(text)).toBe('a &lt;b&gt; &amp; &lt;!here&gt;');
    });

    test('every occurrence is escaped, not the first alone', () => {
        // Given - each control character twice
        const text = '<<&&>>';

        // Then - every one escaped
        expect(escapeMrkdwn(text)).toBe('&lt;&lt;&amp;&amp;&gt;&gt;');
    });

    test('an instant is a date token on whole unix seconds, the ISO text as its fallback', () => {
        // Given - an instant with milliseconds
        const instant = new Date('2026-10-25T08:00:00.900Z');

        // Then - the seconds rounded down, the ISO text kept whole
        expect(slackDate(instant, '{time}')).toBe(
            '<!date^1792915200^{time}|2026-10-25T08:00:00.900Z>',
        );
    });
});
