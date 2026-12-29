import type { Alert, AlertStatus } from '../../../domain/alert/alert.js';

export type IncidentStatus = 'reply-pending' | AlertStatus;

/** Bound to the incident and its incoming alert. Only a missing message can be posted. */
export type IncidentMessage =
    | { readonly status: 'absent'; readonly post: () => Promise<void> }
    | {
          readonly status: IncidentStatus;
          readonly edit: (status: IncidentStatus) => Promise<void>;
          readonly reply: () => Promise<void>;
      };

/** All reads and writes for one notification share its deadline. */
export type IncidentChannel = (budget: AbortSignal) => {
    readonly find: (alert: Alert) => Promise<IncidentMessage>;
};
