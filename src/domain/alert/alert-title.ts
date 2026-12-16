import type { Alert } from './alert.js';

/** The title an alert is read by: `<unit> · <problem>`, or the problem alone when the rule sits in no folder. */
export function titleOf({ labels }: Alert): string {
    if (labels.unit !== undefined && labels.check !== undefined) {
        return `${labels.unit} · ${labels.check}`;
    }
    const app = unitOf(labels.grafana_folder ?? '');
    const alertname = labels.alertname ?? '';
    if (app === '') {
        return capitalised(alertname);
    }
    // invariant: a rule named after its folder (`signews-api event-loop lag high`) loses the copy, since the
    // title already starts with the app; a name that is only the folder keeps it, never an empty problem.
    const problem = alertname.replace(new RegExp(`^${escapeRegExp(app)}\\s*`, 'iu'), '');

    return `${app} · ${capitalised(problem === '' ? alertname : problem)}`;
}

/** The unit a folder names: the last segment of `Services/<capability>/<service>` or `Applications/<app>` (infrastructure ADR-041). */
export function unitOf(folder: string): string {
    return folder.split('/').findLast((segment) => segment !== '') ?? '';
}

function capitalised(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function escapeRegExp(text: string): string {
    return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
}
