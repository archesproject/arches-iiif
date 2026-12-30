import { describe, expect, it } from "vitest";

import { useSourceWording } from "@/arches_iiif/ServicePage/composables/use-source-wording.ts";
import { formatTime } from "@/arches_iiif/utils/dates.ts";

import type { SourceServer } from "@/arches_iiif/types.ts";

const { hostOf, hostName, when, checkedText } = useSourceWording();

function server(overrides: Partial<SourceServer> = {}): SourceServer {
    return {
        id: "partner",
        name: "images.museum.example",
        kind: "partner",
        owner: "The Museum",
        ...overrides,
    };
}

function hoursAgo(hours: number): string {
    return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

describe("useSourceWording", () => {
    it("names the partner who hosts the images, or else their server", () => {
        const local = server({ id: "local", kind: "local", owner: "" });

        expect(hostOf([local, server()])?.id).toBe("partner");
        expect(hostOf([local])?.id).toBe("local");
        expect(hostOf([])).toBeNull();
        expect(hostName(server())).toBe("The Museum");
        expect(hostName(server({ owner: "" }))).toBe("images.museum.example");
    });

    it("says when it was last checked, and changed if that was another time", () => {
        const now = new Date().toISOString();
        const earlier = "2026-03-04T10:00:00Z";

        expect(checkedText(null, null)).toBe("Not checked yet.");
        expect(checkedText(now, now)).toBe(`Last checked ${when(now)}.`);
        expect(checkedText(now, null)).toBe(`Last checked ${when(now)}.`);
        expect(checkedText(now, earlier)).toBe(
            `Last checked ${when(now)}. Last changed ${when(earlier)}.`,
        );
    });

    it("words a time as its day and time", () => {
        const recent = hoursAgo(0);

        expect(when(recent)).toBe(`Today at ${formatTime(recent, "en")}`);
        expect(when("2025-03-04T10:00:00Z")).toMatch(/^Mar 4, 2025 at /);
    });
});
