import { describe, expect, test } from 'vitest';

import { titleOf, unitOf } from '../alert-title.js';
import { firingAlert } from './alert.fixtures.js';

const titled = (labels: Record<string, string>): string => titleOf(firingAlert({ labels }));

describe('alert-title', () => {
    test('a rule named after its folder loses the copy, and its problem is capitalised', () => {
        // Given - a rule of signews-api named after its folder
        const labels = {
            alertname: 'signews-api event-loop lag high',
            grafana_folder: 'signews-api',
        };

        // Then - the app, then the problem alone
        expect(titled(labels)).toBe('signews-api · Event-loop lag high');
    });

    test('the copy is matched whatever its case, with every space after it', () => {
        // Given - a copy in another case, followed by several spaces
        const labels = { alertname: 'Signews-API   error rate', grafana_folder: 'signews-api' };

        // Then - the copy and its spaces are gone
        expect(titled(labels)).toBe('signews-api · Error rate');
    });

    test('a rule not named after its folder keeps its name', () => {
        // Given - a rule whose name does not start with its folder
        const labels = { alertname: 'disk almost full', grafana_folder: 'infrastructure' };

        // Then - its name, capitalised
        expect(titled(labels)).toBe('infrastructure · Disk almost full');
    });

    test('the folder is stripped only where the name starts with it', () => {
        // Given - a name holding its folder further in
        const labels = { alertname: 'lag on signews-api', grafana_folder: 'signews-api' };

        // Then - the name is kept whole
        expect(titled(labels)).toBe('signews-api · Lag on signews-api');
    });

    test('a name that is only the folder keeps it, never an empty problem', () => {
        // Given - a rule named exactly as its folder
        const labels = { alertname: 'signews-api', grafana_folder: 'signews-api' };

        // Then - the name stands as the problem
        expect(titled(labels)).toBe('signews-api · Signews-api');
    });

    test('a folder is matched as text, its dots never as a pattern', () => {
        // Given - a folder with a dot, and a name its dot would match as a pattern
        const lookalike = { alertname: 'web-app down', grafana_folder: 'web.app' };
        const copy = { alertname: 'web.app down', grafana_folder: 'web.app' };

        // Then - only the literal copy is stripped
        expect([titled(lookalike), titled(copy)]).toStrictEqual([
            'web.app · Web-app down',
            'web.app · Down',
        ]);
    });

    test('a rule in no folder is titled by its problem alone', () => {
        // Given - a rule with no folder label, and one with an empty folder
        const noFolder = { alertname: 'disk almost full' };
        const emptyFolder = { alertname: 'disk almost full', grafana_folder: '' };

        // Then - the problem alone
        expect([titled(noFolder), titled(emptyFolder)]).toStrictEqual([
            'Disk almost full',
            'Disk almost full',
        ]);
    });

    test("a rule in a nested folder is titled by the unit, the path's last segment", () => {
        // Given - the folders the chart derives for an application and a service
        const application = {
            alertname: 'signews-api event-loop lag high',
            grafana_folder: 'Applications/signews-api',
        };
        const service = {
            alertname: 'Node disk under 10% free',
            grafana_folder: 'Services/telemetry/platform',
        };

        // Then - the unit, never the path, then the problem
        expect([titled(application), titled(service)]).toStrictEqual([
            'signews-api · Event-loop lag high',
            'platform · Node disk under 10% free',
        ]);
    });

    test('a rule with no name and no folder has an empty title', () => {
        // Given - no label at all
        const labels = {};

        // Then - nothing to title it with
        expect(titled(labels)).toBe('');
    });

    test('unitOf: a path names its last segment, a flat folder itself, an empty one nothing', () => {
        // Given - a nested path, a flat folder, a trailing slash and nothing
        const folders = [
            'Services/ai/cli-proxy-api',
            'signews-api',
            'Applications/studio-prober/',
            '',
        ];

        // Then - the unit of each
        expect(folders.map(unitOf)).toStrictEqual([
            'cli-proxy-api',
            'signews-api',
            'studio-prober',
            '',
        ]);
    });
});
