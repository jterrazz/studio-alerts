import { describe, expect, test } from 'vitest';

import { configurationFrom } from '../environment-configuration.js';

const SLACK = { SLACK_BOT_TOKEN: 'xoxb-1-2-abc', SLACK_CHANNEL_ID: 'C0ALERTS' };

describe('configurationFrom', () => {
    test('a bare environment serves on 8080, logs at info, and posts with the bot token', () => {
        // Given - the two Slack variables alone
        const configuration = configurationFrom(SLACK);

        // Then - the defaults around them
        expect(configuration).toStrictEqual({
            http: { host: '0.0.0.0', port: 8080 },
            logger: { level: 'info' },
            slack: { botToken: 'xoxb-1-2-abc', channelId: 'C0ALERTS' },
        });
    });

    test('the port and the log level are read when set', () => {
        // Given - PORT and LOG_LEVEL beside the Slack variables
        const configuration = configurationFrom({ ...SLACK, LOG_LEVEL: 'warn', PORT: '3000' });

        // Then - both taken, the port as a number
        expect([configuration.http.port, configuration.logger.level]).toStrictEqual([3000, 'warn']);
    });

    test('a missing token or channel fails at start, naming each', () => {
        // Given - an empty environment
        const environment = {};

        // Then - the start fails on both variables
        expect(() => configurationFrom(environment)).toThrow(
            new Error(
                'Invalid environment: SLACK_BOT_TOKEN: Invalid input: expected string, received undefined; SLACK_CHANNEL_ID: Invalid input: expected string, received undefined',
            ),
        );
    });

    test('a token that is not a bot token, or an empty channel, fails at start', () => {
        // Given - a user token and an empty channel
        const environment = { SLACK_BOT_TOKEN: 'xoxp-user', SLACK_CHANNEL_ID: '' };

        // Then - the start fails, saying what each should be
        expect(() => configurationFrom(environment)).toThrow(
            new Error(
                'Invalid environment: SLACK_BOT_TOKEN: SLACK_BOT_TOKEN must be a bot token, xoxb-...; SLACK_CHANNEL_ID: Too small: expected string to have >=1 characters',
            ),
        );
    });
});
