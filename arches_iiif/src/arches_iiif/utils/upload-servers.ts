import type { ImageServer } from "@/arches_iiif/types.ts";

// Which image server an upload goes to, as the backend decides it
// (uploads.py): the service's own server if it takes uploads, else the
// default.

// Local servers with an upload directory take uploads.
export function takesUploads(server: ImageServer): boolean {
    return server.kind === "local" && server.upload_directory !== "";
}

// The default server, or the first by name that takes uploads.
export function defaultUploadServer(
    servers: ImageServer[],
): ImageServer | null {
    const candidates = servers
        .filter(takesUploads)
        .sort(
            (first, second) =>
                Number(second.is_default) - Number(first.is_default) ||
                first.name.localeCompare(second.name),
        );
    return candidates[0] ?? null;
}

// Where a service's uploads go, or null if no server takes them.
export function uploadServerFor(
    servers: ImageServer[],
    serviceServerId: string | null,
): ImageServer | null {
    const own = servers.find(
        (server) => server.id === serviceServerId && takesUploads(server),
    );
    return own ?? defaultUploadServer(servers);
}
