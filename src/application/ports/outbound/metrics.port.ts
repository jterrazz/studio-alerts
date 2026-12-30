import type { MetricsPort, TelemetryBaseMetrics } from '@jterrazz/telemetry';

// outside: exported over OTLP under the `studio_alerts` namespace, so the collector writes the
// counter as `studio_alerts_deliveries_total`, the series the manifest's `deliveries-succeed` check reads.
export type RelayMetrics = TelemetryBaseMetrics & {
    /** One alert of a notification, by whether its message reached Slack. */
    deliveries: { outcome: 'failed' | 'ok' };
};

export type RelayMetricsPort = Pick<MetricsPort<RelayMetrics>, 'counter'>;
