import type { ImageServer, ImageServerChanges } from "@/arches_iiif/types.ts";

// The fields the details card edits.
export interface ServerDraft {
    name: string;
    base_url: string;
    internal_url: string;
    upload_directory: string;
    api_version: "2" | "3";
    is_default: boolean;
    owner: string;
    contact: string;
}

const TEXT_FIELDS = [
    "name",
    "base_url",
    "internal_url",
    "upload_directory",
    "owner",
    "contact",
] as const;

export function draftOf(server: ImageServer): ServerDraft {
    return {
        name: server.name,
        base_url: server.base_url,
        internal_url: server.internal_url,
        upload_directory: server.upload_directory,
        api_version: server.api_version,
        is_default: server.is_default,
        owner: server.owner,
        contact: server.contact,
    };
}

// Only the fields the draft changed; text is trimmed.
export function changesOf(
    draft: ServerDraft,
    server: ImageServer,
): ImageServerChanges {
    const changes: ImageServerChanges = {};
    for (const field of TEXT_FIELDS) {
        const value = draft[field].trim();
        if (value !== server[field]) {
            changes[field] = value;
        }
    }
    if (draft.api_version !== server.api_version) {
        changes.api_version = draft.api_version;
    }
    if (draft.is_default !== server.is_default) {
        changes.is_default = draft.is_default;
    }
    return changes;
}
