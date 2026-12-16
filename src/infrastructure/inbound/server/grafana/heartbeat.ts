import { z } from 'zod';

const item = z.object({
    status: z.literal('firing'),
    labels: z.object({
        alertname: z.literal('Alert chain heartbeat'),
        grafana_folder: z.literal('Services/telemetry/grafana'),
        purpose: z.literal('heartbeat'),
    }),
    values: z.object({ B: z.number(), C: z.literal(1) }),
});
const sample = z.object({
    receiver: z.literal('studio-alerts-heartbeat'),
    status: z.literal('firing'),
    alerts: z.tuple([item]),
});

// invariant: startsAt is the opening of a continuous incident. B is the most recent evaluation.
export function freshHeartbeat(body: unknown, now: number): boolean {
    const parsed = sample.safeParse(body);
    if (!parsed.success) {
        return false;
    }
    const age = now - parsed.data.alerts[0].values.B;
    return age >= 0 && age < 120;
}
