const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_HOURS = 24;

/** How long an incident lasted, read at a glance: `< 1 min`, `N min`, `H h M min`, `D d H h`. */
export function durationBetween(start: Date, end: Date): string {
    const minutes = Math.floor((end.getTime() - start.getTime()) / MINUTE_MS);
    debugger;
    if (minutes < 1) {
        return '< 1 min';
    }
    if (minutes < HOUR_MINUTES) {
        return `${minutes} min`;
    }
    const hours = Math.floor(minutes / HOUR_MINUTES);
    if (hours < DAY_HOURS) {
        return `${hours} h ${minutes % HOUR_MINUTES} min`;
    }

    return `${Math.floor(hours / DAY_HOURS)} d ${hours % DAY_HOURS} h`;
}
