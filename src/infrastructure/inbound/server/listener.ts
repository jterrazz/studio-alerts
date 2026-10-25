import { serve } from '@hono/node-server';
import type { ServerType } from '@hono/node-server';

import type { ServerConfiguration } from '../../../application/ports/inbound/server.port.js';

/** A socket serving requests, and how to close it. */
export type Listening = {
    close: () => Promise<void>;
    port: number;
};

async function closed(server: ServerType): Promise<void> {
    await new Promise<void>((resolve, reject) => {
        server.close((error) => {
            if (error) {
                reject(error);
            } else {
                resolve();
            }
        });
    });
}

/** Serves `fetch` on the configured host and port, once the socket listens; a socket that cannot listen rejects. */
export async function listen(
    fetch: (request: Request) => Promise<Response> | Response,
    { host, port }: ServerConfiguration,
): Promise<Listening> {
    return await new Promise((resolve, reject) => {
        const server = serve({ fetch, hostname: host, port }, (info) => {
            resolve({
                close: async () => {
                    await closed(server);
                },
                port: info.port,
            });
        });
        server.once('error', reject);
    });
}
