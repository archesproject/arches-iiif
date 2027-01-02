import { describe, expect, it } from "vitest";

import {
    defaultUploadServer,
    takesUploads,
    uploadServerFor,
} from "@/arches_iiif/utils/upload-servers.ts";
import { makeImageServer } from "@/arches_iiif/test-utils.ts";

import type { ImageServer } from "@/arches_iiif/types.ts";

function server(overrides: Partial<ImageServer>): ImageServer {
    return makeImageServer({ upload_directory: "/images", ...overrides });
}

const LOCAL = server({
    id: "local",
    name: "Local Cantaloupe",
    is_default: true,
});
const ARCHIVE = server({ id: "archive", name: "Archive Cantaloupe" });
const READ_ONLY = server({
    id: "read-only",
    name: "Aardvark",
    upload_directory: "",
});
const PARTNER = server({
    id: "partner",
    name: "Partner museum",
    kind: "partner",
    upload_directory: "",
});

describe("takesUploads", () => {
    it("is true only for local servers with an upload directory", () => {
        expect(takesUploads(LOCAL)).toBe(true);
        expect(takesUploads(READ_ONLY)).toBe(false);
        expect(takesUploads(PARTNER)).toBe(false);
    });
});

describe("defaultUploadServer", () => {
    it("is the default server", () => {
        expect(defaultUploadServer([ARCHIVE, LOCAL])).toBe(LOCAL);
    });

    it("is the first by name without a default", () => {
        const other = server({ id: "other", name: "Zebra" });
        expect(defaultUploadServer([other, ARCHIVE, READ_ONLY])).toBe(ARCHIVE);
    });

    it("is null when no server takes uploads", () => {
        expect(defaultUploadServer([READ_ONLY, PARTNER])).toBeNull();
    });
});

describe("uploadServerFor", () => {
    const servers = [LOCAL, ARCHIVE, READ_ONLY, PARTNER];

    it("is the service's own server when it takes uploads", () => {
        expect(uploadServerFor(servers, "archive")).toBe(ARCHIVE);
    });

    it("is the default without one", () => {
        expect(uploadServerFor(servers, null)).toBe(LOCAL);
    });

    it("is the default when the service's server takes no uploads", () => {
        expect(uploadServerFor(servers, "read-only")).toBe(LOCAL);
        expect(uploadServerFor(servers, "partner")).toBe(LOCAL);
    });
});
