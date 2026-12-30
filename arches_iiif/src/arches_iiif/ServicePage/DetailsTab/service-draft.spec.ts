import { describe, expect, it } from "vitest";

import {
    behaviorWith,
    changesFrom,
    draftOf,
    layoutOf,
} from "@/arches_iiif/ServicePage/DetailsTab/service-draft.ts";
import { makeService } from "@/arches_iiif/test-utils.ts";

const CC_BY = "http://creativecommons.org/licenses/by/4.0/";

describe("layoutOf", () => {
    it("reads the layout from a service's behaviors", () => {
        expect(layoutOf([])).toBe("individuals");
        expect(layoutOf(["auto-advance", "paged"])).toBe("paged");
        expect(layoutOf(["continuous"])).toBe("continuous");
        expect(layoutOf(["individuals"])).toBe("individuals");
    });
});

describe("behaviorWith", () => {
    it("changes the layout and keeps the other behaviors", () => {
        expect(behaviorWith(["auto-advance", "paged"], "continuous")).toEqual([
            "auto-advance",
            "continuous",
        ]);
        expect(behaviorWith(["paged", "individuals"], "individuals")).toEqual(
            [],
        );
    });
});

describe("draftOf", () => {
    it("shows a service's fields as text in the language shown", () => {
        const service = makeService({
            label: { en: ["Ledger"], fr: ["Registre"] },
            rights: CC_BY,
            required_statement: {
                label: { en: ["Attribution"] },
                value: { none: ["Museum archives"] },
            },
            behavior: ["paged"],
            viewing_direction: "right-to-left",
            image_server: "server-1",
            start_image: "image-3",
        });

        expect(draftOf(service, "fr")).toEqual({
            title: "Registre",
            summary: "Accounts, 1921–1924",
            rights: CC_BY,
            statementLabel: "Attribution",
            statementValue: "Museum archives",
            layout: "paged",
            direction: "right-to-left",
            imageServer: "server-1",
            startImage: "image-3",
            provider: null,
        });
    });

    it("shows no required statement as blank", () => {
        const draft = draftOf(makeService(), "en");

        expect([draft.statementLabel, draft.statementValue]).toEqual(["", ""]);
    });
});

describe("changesFrom", () => {
    it("changes nothing when nothing was edited", () => {
        const service = makeService();

        expect(changesFrom(draftOf(service, "en"), service, "en")).toEqual({});
    });

    it("changes only the fields edited, in the language shown", () => {
        const service = makeService({
            label: { en: ["Ledger"], fr: ["Registre"] },
            behavior: ["auto-advance"],
        });
        const draft = {
            ...draftOf(service, "en"),
            title: " Ledger 1 ",
            summary: "",
            rights: CC_BY,
            layout: "paged" as const,
            direction: "top-to-bottom" as const,
            imageServer: "server-2",
            startImage: "image-2",
        };

        expect(changesFrom(draft, service, "en")).toEqual({
            label: { en: ["Ledger 1"], fr: ["Registre"] },
            summary: {},
            rights: CC_BY,
            behavior: ["auto-advance", "paged"],
            viewing_direction: "top-to-bottom",
            image_server: "server-2",
            start_image: "image-2",
        });
    });

    it("sets, changes and removes the required statement", () => {
        const service = makeService();
        const draft = draftOf(service, "en");

        expect(
            changesFrom(
                { ...draft, statementLabel: "Attribution" },
                service,
                "en",
            ),
        ).toEqual({
            required_statement: { label: { en: ["Attribution"] }, value: {} },
        });

        const withStatement = makeService({
            required_statement: {
                label: { en: ["Attribution"], de: ["Nachweis"] },
                value: { en: ["Archives"] },
            },
        });
        const kept = draftOf(withStatement, "en");
        expect(
            changesFrom(
                { ...kept, statementValue: "Museum" },
                withStatement,
                "en",
            ),
        ).toEqual({
            required_statement: {
                label: { en: ["Attribution"], de: ["Nachweis"] },
                value: { en: ["Museum"] },
            },
        });
        expect(
            changesFrom(
                { ...kept, statementLabel: " ", statementValue: "" },
                withStatement,
                "en",
            ),
        ).toEqual({ required_statement: null });
    });

    it("edits a formatted summary without its <p>, and saves it with one", () => {
        const service = makeService({
            summary: { en: ["<p>Accounts, <i>1921</i></p>"], fr: ["Comptes"] },
        });
        const draft = draftOf(service, "en");

        expect(draft.summary).toBe("Accounts, <i>1921</i>");
        expect(changesFrom(draft, service, "en")).toEqual({});
        expect(
            changesFrom(
                { ...draft, summary: "Accounts, <b>1921</b>" },
                service,
                "en",
            ),
        ).toEqual({
            summary: {
                en: ["<p>Accounts, <b>1921</b></p>"],
                fr: ["Comptes"],
            },
        });
    });

    it("sets and clears the provider", () => {
        const provider = [{ type: "Agent", label: { none: ["Archives"] } }];
        const service = makeService();
        const draft = draftOf(service, "en");

        expect(changesFrom({ ...draft, provider }, service, "en")).toEqual({
            provider,
        });

        const withProvider = makeService({ provider });
        expect(
            changesFrom(draftOf(withProvider, "en"), withProvider, "en"),
        ).toEqual({});
        expect(
            changesFrom(
                { ...draftOf(withProvider, "en"), provider: null },
                withProvider,
                "en",
            ),
        ).toEqual({ provider: null });
    });
});
