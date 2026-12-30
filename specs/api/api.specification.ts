import { specification } from '@jterrazz/test';
import type { HonoApp } from '@jterrazz/test';
import { afterAll } from 'vitest';

import { compose } from '../../src/composition/compose.js';
import type { App } from '../../src/composition/compose.js';
import { TestSlack } from './__setup__/slack-client.adapter.js';

export const testSlack = new TestSlack();

let app: App | undefined;

export const { api, cleanup } = await specification.api({
    server: (): HonoApp => {
        app = compose(
            {
                http: { host: '127.0.0.1', port: 0 },
                logger: { level: 'silent' },
                slack: {
                    botToken: 'xoxb-spec',
                    channels: { critical: 'C0CRITICAL', warning: 'C0WARNING' },
                },
            },
            { slack: testSlack },
        );

        return app.server;
    },
});

afterAll(async () => {
    await app?.[Symbol.asyncDispose]();
    await cleanup();
});
