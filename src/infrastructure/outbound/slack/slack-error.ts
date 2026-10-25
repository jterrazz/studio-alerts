/** A call Slack refused, answered with an error, or could not answer. */
export class SlackError extends Error {
    constructor(method: string, reason: string) {
        super(`Slack ${method} failed: ${reason}`);
        this.name = 'SlackError';
    }
}
