import { describe, expect, it } from "vitest";

import {
    hasMarkup,
    insertLink,
    isLinkAddress,
    plainSummary,
    summaryForEditing,
    summaryForSaving,
    toggleTag,
} from "@/arches_iiif/utils/summary-html.ts";

describe("hasMarkup", () => {
    it("finds tags but not a lone angle bracket", () => {
        expect(hasMarkup("A <b>b</b>")).toBe(true);
        expect(hasMarkup("</p>")).toBe(true);
        expect(hasMarkup("1 < 2 > 0")).toBe(false);
    });
});

describe("summaryForEditing", () => {
    it("takes off a <p> around the whole summary", () => {
        expect(summaryForEditing("<p>A <b>b</b></p>")).toBe("A <b>b</b>");
    });

    it("keeps several paragraphs and plain text as they are", () => {
        expect(summaryForEditing("<p>One</p><p>Two</p>")).toBe(
            "<p>One</p><p>Two</p>",
        );
        expect(summaryForEditing("Plain")).toBe("Plain");
    });
});

describe("summaryForSaving", () => {
    it("wraps HTML that doesn't start and end with a tag", () => {
        expect(summaryForSaving(" A <b>b</b> ")).toBe("<p>A <b>b</b></p>");
    });

    it("keeps plain text and HTML that is already wrapped", () => {
        expect(summaryForSaving(" Plain ")).toBe("Plain");
        expect(summaryForSaving("<b>All</b>")).toBe("<b>All</b>");
    });
});

describe("plainSummary", () => {
    it("shows the words of HTML", () => {
        expect(
            plainSummary(
                '<p>A <b>bold</b>\n<a href="https://e.org">link</a></p>',
            ),
        ).toBe("A bold link");
    });

    it("keeps plain text as it is", () => {
        expect(plainSummary("1 < 2")).toBe("1 < 2");
    });
});

describe("toggleTag", () => {
    it("puts the selection inside the tag, keeping it selected", () => {
        expect(toggleTag("A bold move", 2, 6, "b")).toEqual({
            text: "A <b>bold</b> move",
            start: 5,
            end: 9,
        });
    });

    it("puts an empty tag at the cursor", () => {
        expect(toggleTag("Text", 4, 4, "i")).toEqual({
            text: "Text<i></i>",
            start: 7,
            end: 7,
        });
    });

    it("takes the tag away when the selection is just inside it", () => {
        expect(toggleTag("A <b>bold</b> move", 5, 9, "b")).toEqual({
            text: "A bold move",
            start: 2,
            end: 6,
        });
    });
});

describe("insertLink", () => {
    it("replaces the selection with a link, putting the cursor after it", () => {
        const edit = insertLink(
            "See the museum.",
            4,
            14,
            ' https://e.org/?a=1&b="2" ',
            "the museum",
        );

        const link =
            '<a href="https://e.org/?a=1&amp;b=&quot;2&quot;">the museum</a>';
        expect(edit.text).toBe(`See ${link}.`);
        expect([edit.start, edit.end]).toEqual([
            4 + link.length,
            4 + link.length,
        ]);
    });

    it("shows the address when there is no text", () => {
        expect(insertLink("", 0, 0, "https://e.org", " ").text).toBe(
            '<a href="https://e.org">https://e.org</a>',
        );
    });
});

describe("isLinkAddress", () => {
    it("accepts web and email addresses", () => {
        expect(isLinkAddress("https://e.org")).toBe(true);
        expect(isLinkAddress("http://e.org")).toBe(true);
        expect(isLinkAddress("mailto:a@e.org")).toBe(true);
        expect(isLinkAddress("javascript:alert(1)")).toBe(false);
        expect(isLinkAddress("e.org")).toBe(false);
    });
});
