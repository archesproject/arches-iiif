import { describe, expect, it } from "vitest";

import { formatShortDate, formatTime } from "@/arches_iiif/utils/dates.ts";

const WORDS = { today: "Today", yesterday: "Yesterday" };
const NOW = new Date(2026, 11, 29, 9, 0);

describe("formatShortDate", () => {
    it("says today and yesterday by calendar day", () => {
        expect(
            formatShortDate(
                new Date(2026, 11, 29, 0, 5).toISOString(),
                "en",
                WORDS,
                NOW,
            ),
        ).toBe("Today");
        expect(
            formatShortDate(
                new Date(2026, 11, 28, 23, 55).toISOString(),
                "en",
                WORDS,
                NOW,
            ),
        ).toBe("Yesterday");
    });

    it("leaves out the year for dates this year", () => {
        expect(
            formatShortDate(
                new Date(2026, 11, 19).toISOString(),
                "en",
                WORDS,
                NOW,
            ),
        ).toBe("Dec 19");
        expect(
            formatShortDate(
                new Date(2026, 11, 19).toISOString(),
                "fr",
                WORDS,
                NOW,
            ),
        ).toBe("19 déc.");
    });

    it("adds the year for earlier years", () => {
        expect(
            formatShortDate(
                new Date(2025, 11, 19).toISOString(),
                "en",
                WORDS,
                NOW,
            ),
        ).toBe("Dec 19, 2025");
    });

    it("uses the current time by default", () => {
        expect(formatShortDate(new Date().toISOString(), "en", WORDS)).toBe(
            "Today",
        );
    });
});

describe("formatTime", () => {
    it("gives hours and minutes in the language's style", () => {
        const time = new Date(2026, 11, 29, 14, 5).toISOString();

        expect(formatTime(time, "en")).toBe("2:05 PM");
        expect(formatTime(time, "de")).toBe("14:05");
    });
});
