/** Serializes overlapping webhooks until the preceding Slack operation settles. */
export class IncidentLocks {
    private readonly active = new Map<string, Promise<void>>();

    get size(): number {
        return this.active.size;
    }

    async run(key: string, budget: AbortSignal, deliver: () => Promise<void>): Promise<void> {
        const previous = this.active.get(key);
        const delivery = (async () => {
            await previous?.catch(() => undefined);
            budget.throwIfAborted();
            await deliver();
        })();
        this.active.set(key, delivery);
        try {
            await delivery;
        } finally {
            if (this.active.get(key) === delivery) {
                this.active.delete(key);
            }
        }
    }
}
