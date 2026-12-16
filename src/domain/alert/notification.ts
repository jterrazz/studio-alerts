import type { Alert } from './alert.js';

// invariant: a system notification can inherit the broken rule's severity and annotations.
// Its value and impact are unknown. Only the source and rule identities are trustworthy.
export function messagesOf(alerts: readonly Alert[]): Alert[] {
    const errors = new Map<string, Alert[]>();
    const messages: Alert[] = [];
    for (const alert of alerts) {
        const { labels } = alert;
        if (labels.alertname === 'DatasourceError') {
            const source = labels.datasource_uid ?? 'unknown';
            const group = errors.get(source) ?? [];
            group.push(alert);
            errors.set(source, group);
        } else if (labels.alertname === 'DatasourceNoData') {
            messages.push({
                ...alert,
                labels: { alertname: `NO DATA · ${labels.rulename ?? alert.fingerprint}` },
                annotations: {
                    summary: 'The query returned no series.',
                    action: 'Check the producer and its last scrape.',
                },
            });
        } else if (
            labels.check !== undefined &&
            labels.unit !== undefined &&
            alert.annotations.action === undefined
        ) {
            messages.push({
                ...alert,
                annotations: {
                    ...alert.annotations,
                    action: `Inspect ${labels.unit} / ${labels.check} in Studio OS.`,
                },
            });
        } else {
            messages.push(alert);
        }
    }
    return [...messages, ...summaries(errors)];
}

function summaries(errors: Map<string, Alert[]>): Alert[] {
    const messages: Alert[] = [];
    for (const [source, group] of errors) {
        const representative = group.find((alert) => alert.status === 'firing') ?? group[0];
        if (representative === undefined) {
            continue;
        }
        const rules = group.map(
            ({ labels, status }) =>
                `${labels.grafana_folder}/${labels.rulename} (${labels.ref_id}) · ${status}`,
        );
        messages.push({
            ...representative,
            labels: { alertname: `Query error · ${source}` },
            annotations: {
                summary: rules.join('\n').slice(0, 2500),
                action: 'Inspect the failing queries and datasource connectivity.',
            },
        });
    }
    return messages;
}
