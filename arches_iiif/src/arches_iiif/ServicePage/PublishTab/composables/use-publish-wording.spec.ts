import { describe, expect, it } from "vitest";

import { usePublishWording } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publish-wording.ts";

import type { PublishCheck } from "@/arches_iiif/types.ts";

const { checkText, checkFix, changeText } = usePublishWording();

function check(
    code: string,
    details: Partial<PublishCheck> = {},
): PublishCheck {
    return { code, level: "warning", ...details };
}

describe("checkText", () => {
    it.each([
        [
            check("images_respond", { count: 1 }),
            "The image responds from its image server",
        ],
        [
            check("images_respond", { count: 40 }),
            "All 40 images respond from their image servers",
        ],
        [
            check("images_not_responding", { count: 1, total: 3 }),
            "1 of 3 images doesn't respond from its image server. Viewers won't be able to show it.",
        ],
        [
            check("images_not_responding", { count: 2 }),
            "2 of 2 images don't respond from their image server. Viewers won't be able to show them.",
        ],
        [check("images_labelled"), "Every image has a label"],
        [
            check("images_without_label", { count: 2 }),
            "2 images have no label. Viewers will show their numbers.",
        ],
        [check("images_with_rights"), "Every image has rights"],
        [
            check("images_without_rights", {
                count: 1,
                service_has_rights: true,
            }),
            "1 image has no rights statement. It will use the service's rights.",
        ],
        [
            check("images_without_rights", { count: 2 }),
            "2 images have no rights statement, and neither has the service.",
        ],
        [
            check("images_without_summary", { count: 1 }),
            "1 image has no summary",
        ],
        [
            check("images_not_in_section", { count: 1 }),
            "1 image isn't in any section, so it won't appear in the table of contents",
        ],
        [
            check("no_sections"),
            "No sections. Large services are easier to browse with a table of contents.",
        ],
        [check("images_without_summary"), "0 images have no summary"],
        [check("something_new"), "something_new"],
    ])("words %o", (given, expected) => {
        expect(checkText(given)).toBe(expected);
    });
});

describe("checkFix", () => {
    it("shows no images when the check names none", () => {
        expect(checkFix(check("images_not_responding"))?.filters).toEqual({
            onlyIds: new Set(),
            onlyReason: "not-responding",
        });
    });

    it("has no fix for checks that passed or are unknown", () => {
        expect(checkFix(check("images_respond"))).toBeNull();
        expect(checkFix(check("something_new"))).toBeNull();
    });
});

describe("changeText", () => {
    it.each([
        [
            {
                code: "service_changed",
                properties: [
                    "summary",
                    "metadata",
                    "requiredStatement",
                    "navDate",
                    "behavior",
                    "viewingDirection",
                    "provider",
                    "thumbnail",
                    "start",
                    "homepage",
                ],
            },
            "Service changed: summary, other fields, required statement, date, how viewers show it, reading direction, provider, cover image, the image it opens at, homepage",
        ],
        [{ code: "service_changed" }, "Service changed: "],
        [{ code: "images_added", count: 1 }, "1 image added"],
        [{ code: "images_removed", count: 3 }, "3 images removed"],
        [{ code: "images_changed", count: 1 }, "1 image changed"],
        [{ code: "sections_added", count: 2 }, "2 sections added"],
        [{ code: "sections_removed", count: 1 }, "1 section removed"],
        [{ code: "sections_changed" }, "0 sections changed"],
        [{ code: "something_new" }, "something_new"],
    ])("words %o", (given, expected) => {
        expect(changeText(given)).toBe(expected);
    });
});
