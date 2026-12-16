import type { Alert } from './alert.js';

const NAMESPACE_ENVIRONMENT = /-(?<environment>prod|staging)$/u;

/** The environment an alert fired in: the label Grafana carries, else the suffix of a `<app>-<env>` namespace, else none. */
export function environmentOf(alert: Alert): string | undefined {
    const declared = alert.labels.deployment_environment ?? alert.labels.environment;
    if (declared !== undefined && declared !== '') {
        return declared;
    }

    // Stryker disable next-line StringLiteral: an absent namespace and any text without the suffix both name no environment
    return NAMESPACE_ENVIRONMENT.exec(alert.labels.namespace ?? '')?.groups?.environment;
}
