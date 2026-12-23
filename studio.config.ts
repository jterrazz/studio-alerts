import { docs } from '@jterrazz/documentation/config';
import { test } from '@jterrazz/test/config';
import { defineConfig } from '@jterrazz/typescript/config';

export default defineConfig({
    kind: 'api',
    platform: 'bun',
    presets: [docs(), test()],
    docs: { public: true },
    typescript: { architecture: { hexagonal: true } },
});
