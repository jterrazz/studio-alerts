import { describe, expect, test } from 'vitest';

import { configurationFrom } from '../environment-configuration.js';

const TOKEN = { SLACK_BOT_TOKEN: 'xoxb-1-2-abc' };

const CHANNELS = { SLACK_CHANNEL_CRITICAL: 'C0CRITICAL', SLACK_CHANNEL_WARNING: 'C0WARNING' };

describe('configurationFrom', () => {
    test('a bare environment serves on 8080, logs at info, and posts each severity to its channel', () => {
        // Given - the token and one channel per severity
        const configuration = configurationFrom({ ...TOKEN, ...CHANNELS });

        // Then - the defaults around them
        expect(configuration).toStrictEqual({
            http: { host: '0.0.0.0', port: 8080 },
            logger: { level: 'info' },
            slack: {
                botToken: 'xoxb-1-2-abc',
                channels: { critical: 'C0CRITICAL', warning: 'C0WARNING' },
            },
        });
    });

    test('the port and the log level are read when set', () => {
        // Given - PORT and LOG_LEVEL beside the Slack variables
        const configuration = configurationFrom({
            ...TOKEN,
            ...CHANNELS,
            LOG_LEVEL: 'warn',
            PORT: '3000',
        });

        // Then - both taken, the port as a number
        expect([configuration.http.port, configuration.logger.level]).toStrictEqual([3000, 'warn']);
    });

    test('a single SLACK_CHANNEL_ID serves both severities', () => {
        // Given - the one channel of a local run
        const configuration = configurationFrom({ ...TOKEN, SLACK_CHANNEL_ID: 'C0ALERTS' });

        // Then - both severities post there
        expect(configuration.slack.channels).toStrictEqual({
            critical: 'C0ALERTS',
            warning: 'C0ALERTS',
        });
    });

    test('a severity channel wins over SLACK_CHANNEL_ID, and an empty one falls back to it', () => {
        // Given - a critical channel of its own, an empty warning one, and the shared channel
        const configuration = configurationFrom({
            ...TOKEN,
            SLACK_CHANNEL_CRITICAL: 'C0CRITICAL',
            SLACK_CHANNEL_ID: 'C0ALERTS',
            SLACK_CHANNEL_WARNING: '',
        });

        // Then - critical to its own, warning to the shared one
        expect(configuration.slack.channels).toStrictEqual({
            critical: 'C0CRITICAL',
            warning: 'C0ALERTS',
        });
    });

    test('a severity left with no channel fails at start, naming it', () => {
        // Given - a warning channel alone
        const environment = { ...TOKEN, SLACK_CHANNEL_WARNING: 'C0WARNING' };

        // Then - the start fails on the critical channel
        expect(() => configurationFrom(environment)).toThrow(
            new Error(
                'Invalid environment: SLACK_CHANNEL_CRITICAL: unset, and no SLACK_CHANNEL_ID to fall back to',
            ),
        );
    });

    test('a missing token and no channel at all fail at start, naming each', () => {
        // Given - an empty environment
        const environment = {};

        // Then - the start fails on the token and both channels
        expect(() => configurationFrom(environment)).toThrow(
            new Error(
                'Invalid environment: SLACK_BOT_TOKEN: Invalid input: expected string, received undefined; SLACK_CHANNEL_CRITICAL: unset, and no SLACK_CHANNEL_ID to fall back to; SLACK_CHANNEL_WARNING: unset, and no SLACK_CHANNEL_ID to fall back to',
            ),
        );
    });

    test('a token that is not a bot token fails at start, saying what it should be', () => {
        // Given - a user token, the channels set
        const environment = { ...CHANNELS, SLACK_BOT_TOKEN: 'xoxp-user' };

        // Then - the start fails on the token alone
        expect(() => configurationFrom(environment)).toThrow(
            new Error(
                'Invalid environment: SLACK_BOT_TOKEN: SLACK_BOT_TOKEN must be a bot token, xoxb-...',
            ),
        );
    });
});
