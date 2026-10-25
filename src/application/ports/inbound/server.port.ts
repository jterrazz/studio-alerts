export interface ServerConfiguration {
    host: string;

    port: number;
}

export interface ServerPort {
    /** Answers a request in process, as the network would; a spec sends the server its requests here. */
    request: (path: string, init?: RequestInit) => Promise<Response>;

    start: (configuration: ServerConfiguration) => Promise<void>;

    stop: () => Promise<void>;
}
