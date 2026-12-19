import '@jterrazz/telemetry/register';
import { once } from 'node:events';

import { compose } from './composition/compose.js';

const app = compose();
try {
    await app.server.start(app.configuration.http);
    // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- process inherits EventEmitter at runtime, its ambient type is an interface
    await Promise.race([once(process, 'SIGTERM'), once(process, 'SIGINT')]);
    app.logger.info('Stopping');
} finally {
    await app[Symbol.asyncDispose]();
}
