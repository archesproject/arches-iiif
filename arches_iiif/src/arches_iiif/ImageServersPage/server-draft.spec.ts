import { describe, expect, it } from "vitest";

import {
    changesOf,
    draftOf,
} from "@/arches_iiif/ImageServersPage/server-draft.ts";
import { makeImageServer } from "@/arches_iiif/test-utils.ts";

describe("server drafts", () => {
    it("starts from the server's fields and changes nothing", () => {
        const server = makeImageServer({ owner: "Museum", contact: "a@b" });
        const draft = draftOf(server);

        expect(draft).toEqual({
            name: "Server",
            base_url: "http://localhost:8182/iiif/3/",
            internal_url: "",
            upload_directory: "",
            api_version: "3",
            is_default: false,
            owner: "Museum",
            contact: "a@b",
        });
        expect(changesOf(draft, server)).toEqual({});
    });

    it("keeps only the changed fields, with text trimmed", () => {
        const server = makeImageServer();
        const draft = {
            ...draftOf(server),
            name: "  Renamed  ",
            base_url: " http://localhost:8182/iiif/3/ ",
            api_version: "2" as const,
            is_default: true,
        };

        expect(changesOf(draft, server)).toEqual({
            name: "Renamed",
            api_version: "2",
            is_default: true,
        });
    });
});
