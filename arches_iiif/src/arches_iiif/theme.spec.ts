import { describe, expect, it } from "vitest";

import { DEFAULT_THEME } from "@/arches_vue_components/themes";

import { IIIF_THEME } from "@/arches_iiif/theme.ts";

describe("IIIF_THEME", () => {
    it("keeps core's options and builds on core's preset", () => {
        expect(IIIF_THEME.theme.options).toEqual(DEFAULT_THEME.theme.options);
        expect(IIIF_THEME.theme.preset).not.toBe(DEFAULT_THEME.theme.preset);
    });

    it("uses the design boards' navy primary color", () => {
        const preset = IIIF_THEME.theme.preset as {
            semantic: { primary: Record<string, string> };
        };
        expect(preset.semantic.primary[600]).toBe("#092c8d");
    });
});
