/** Serializes overlapping webhooks until the preceding Slack operation settles. */
export class IncidentLocks {
    private readonly active = new Map<string, Promise<undefined>>();

    get size(): number {
        return this.active.size;
    }

    async run(key: string, budget: AbortSignal, deliver: () => Promise<void>): Promise<void> {
        budget.throwIfAborted();
        const previous = this.active.get(key);
        const released = Promise.withResolvers<undefined>();
        this.active.set(key, released.promise);
        const delivery = (async () => {
            await previous;
            try {
                budget.throwIfAborted();
                await deliver();
            } finally {
                released.resolve(undefined);
                if (this.active.get(key) === released.promise) {
                    this.active.delete(key);
                }
            }
        })();

        // invariant: the webhook can expire before an earlier send settles. Only the last
        // delivery in the chain can free its incident, even after the caller has left.
        const expired = Promise.withResolvers<undefined>();
        const stop = () => {
            expired.resolve(undefined);
        };
        budget.addEventListener('abort', stop);
        try {
            await Promise.race([delivery, expired.promise]);
            budget.throwIfAborted();
        } finally {
            budget.removeEventListener('abort', stop);
        }
    }
}
