export type AlertStatus = 'firing' | 'resolved';

export type AlertSeverity = 'critical' | 'warning';

/** One alert of a Grafana notification, in the relay's terms. */
export interface Alert {
    annotations: Readonly<Record<string, string>>;
    /** The instant Grafana saw the alert resolve; a year-1 placeholder while it fires. */
    endsAt: Date;
    /** Grafana's hash of the alert's labels: the same rule over the same series keeps it across firings. */
    fingerprint: string;
    labels: Readonly<Record<string, string>>;
    links: AlertLinks;
    startsAt: Date;
    status: AlertStatus;
}

/** The Grafana pages an alert points to, each absent when Grafana sent none. */
export interface AlertLinks {
    dashboard?: string;
    panel?: string;
    silence?: string;
}

/** What one incident is: the series that fired, and when it started. A re-fire of the same series starts a new incident. */
export interface Incident {
    fingerprint: string;
    startsAt: string;
}

/** The severity an alert is shown with: `critical` when its rule says so, `warning` for anything else. */
export function severityOf(alert: Alert): AlertSeverity {
    return alert.labels.severity === 'critical' ? 'critical' : 'warning';
}

export function incidentOf(alert: Alert): Incident {
    return { fingerprint: alert.fingerprint, startsAt: alert.startsAt.toISOString() };
}
