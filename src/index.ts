import '@jterrazz/telemetry/register';
import { once } from 'node:events';

import { compose } from './composition/compose.js';

const app = compose();
try {
    await app.server.start(app.configuration.http);
    await Promise.race([once(process, 'SIGTERM'), once(process, 'SIGINT')]);
    app.logger.info('Stopping');
} finally {
    await app[Symbol.asyncDispose]();
}
