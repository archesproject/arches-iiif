import { describe, expect, it } from "vitest";

import { usePartnerChecks } from "@/arches_iiif/composables/use-partner-checks.ts";
import {
    makePartnerPreview,
    makePartnerServer,
} from "@/arches_iiif/test-utils.ts";

const { checksOf, hostOf } = usePartnerChecks();

function shown(...overrides: Parameters<typeof makePartnerPreview>) {
    return checksOf(makePartnerPreview(...overrides)).map((check) => [
        check.level,
        check.text,
    ]);
}

describe("usePartnerChecks", () => {
    it("says what the manifest is and where its images come from", () => {
        expect(shown()).toEqual([
            ["passed", "Valid IIIF Presentation 3 manifest · 3 images"],
            [
                "passed",
                "Images come from images.museum.example, which will be added as a partner image server (read only)",
            ],
        ]);
    });

    it("counts sections, and names one image", () => {
        expect(shown({ image_count: 1, section_count: 2 })[0][1]).toBe(
            "Valid IIIF Presentation 3 manifest · 1 image · 2 sections",
        );
        expect(shown({ section_count: 1 })[0][1]).toBe(
            "Valid IIIF Presentation 3 manifest · 3 images · 1 section",
        );
    });

    it("warns about a server that didn't answer or blocks this site", () => {
        const checks = shown({
            servers: [
                makePartnerServer({ answers: false, cors_allowed: null }),
                makePartnerServer({
                    base_url: "https://tiles.example/iiif/",
                    server_id: "known",
                    cors_allowed: false,
                }),
                makePartnerServer({
                    base_url: "http://localhost:8182/iiif/3/",
                    server_id: "local",
                    kind: "local",
                    answers: null,
                    cors_allowed: null,
                }),
            ],
        });

        expect(checks.slice(1)).toEqual([
            [
                "warning",
                "Images come from images.museum.example, which didn't answer when asked for one. Viewers may not show them.",
            ],
            [
                "passed",
                "Images come from tiles.example, an image server Arches already knows",
            ],
            [
                "warning",
                "tiles.example doesn’t allow browsers on this site to load its images yet (CORS), so viewers here can’t show them",
            ],
            [
                "passed",
                "Images come from localhost:8182, an image server Arches already knows",
            ],
        ]);
    });

    it("names the rights, by their label when Arches knows them", () => {
        expect(
            shown({ rights: "http://creativecommons.org/licenses/by/4.0/" }),
        ).toContainEqual(["passed", "Rights: CC BY 4.0"]);
        expect(shown({ rights: "https://example.org/terms" })).toContainEqual([
            "passed",
            "Rights: https://example.org/terms",
        ]);
    });

    it("passes on what wasn't read, and services already made from it", () => {
        const checks = shown({
            warnings: ["Canvas 4 has no IIIF image service; not imported."],
            existing: [
                { id: "a", label: { en: ["Ledger"] }, is_linked: true },
                { id: "b", label: {}, is_linked: false },
            ],
        });

        expect(checks.slice(2)).toEqual([
            ["warning", "Canvas 4 has no IIIF image service; not imported."],
            ["warning", "Already in your library, linked: “Ledger”"],
            [
                "warning",
                "Already in your library, as an editable copy: “Untitled image service”",
            ],
        ]);
    });

    it("names a server's host, or the address if it isn't a URL", () => {
        expect(hostOf("https://images.example:8443/iiif/")).toBe(
            "images.example:8443",
        );
        expect(hostOf("not a url")).toBe("not a url");
    });
});
