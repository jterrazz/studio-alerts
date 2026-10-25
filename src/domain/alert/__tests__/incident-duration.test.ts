import { describe, expect, test } from 'vitest';

import { durationBetween } from '../incident-duration.js';

const START = new Date('2026-10-25T08:00:00Z');

const after = (milliseconds: number): string =>
    durationBetween(START, new Date(START.getTime() + milliseconds));

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('durationBetween', () => {
    test('under a minute reads as less than one', () => {
        // Given - no time, 59 seconds, and an end before the start
        const lengths = [0, 59 * SECOND, -MINUTE];

        // Then - each reads as less than a minute
        expect(lengths.map(after)).toStrictEqual(['< 1 min', '< 1 min', '< 1 min']);
    });

    test('under an hour reads in whole minutes', () => {
        // Given - one minute, and a second short of an hour
        const lengths = [MINUTE, 59 * MINUTE + 59 * SECOND];

        // Then - whole minutes, rounded down
        expect(lengths.map(after)).toStrictEqual(['1 min', '59 min']);
    });

    test('under a day reads in hours and minutes', () => {
        // Given - one hour, and a minute short of a day
        const lengths = [HOUR, 23 * HOUR + 59 * MINUTE];

        // Then - hours and the minutes left
        expect(lengths.map(after)).toStrictEqual(['1 h 0 min', '23 h 59 min']);
    });

    test('a day or more reads in days and hours', () => {
        // Given - one day, and two days, an hour and a half
        const lengths = [DAY, 2 * DAY + HOUR + 30 * MINUTE];

        // Then - days and the hours left
        expect(lengths.map(after)).toStrictEqual(['1 d 0 h', '2 d 1 h']);
    });
});
