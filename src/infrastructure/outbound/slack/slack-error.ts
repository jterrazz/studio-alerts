/** A call Slack refused, answered with an error, or could not answer. */
export class SlackError extends Error {
    constructor(method: string, reason: string, options?: ErrorOptions) {
        super(`Slack ${method} failed: ${reason}`, options);
        this.name = 'SlackError';
    }
}
