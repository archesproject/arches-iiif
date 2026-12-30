import { describe, expect, it } from "vitest";

import {
    isWebAddress,
    providerText,
    providerWith,
} from "@/arches_iiif/ServicePage/DetailsTab/provider.ts";

const MUSEUM = {
    id: "https://example.org/provider",
    type: "Agent",
    label: { en: ["The Museum"], fr: ["Le Musée"] },
    homepage: [
        {
            id: "https://example.org",
            type: "Text",
            label: { en: ["The Museum"] },
            format: "text/html",
            language: ["en"],
        },
        {
            id: "https://example.org/fr",
            type: "Text",
            label: { fr: ["Musée"] },
        },
    ],
    logo: [{ id: "https://example.org/logo.png", type: "Image" }],
};
const PARTNER = { type: "Agent", label: { none: ["Partner"] } };

describe("providerText", () => {
    it("shows nothing when there is no provider", () => {
        expect(providerText(null, "en")).toBeNull();
        expect(providerText([], "en")).toBeNull();
    });

    it("shows the first agent's name and homepage", () => {
        expect(providerText([MUSEUM, PARTNER], "fr")).toEqual({
            name: "Le Musée",
            homepage: "https://example.org",
        });
    });

    it("shows a blank name and homepage when the agent has neither", () => {
        expect(providerText([{ type: "Agent" }], "en")).toEqual({
            name: "",
            homepage: "",
        });
    });
});

describe("providerWith", () => {
    it("makes a provider from nothing", () => {
        expect(
            providerWith(null, "en", {
                name: "Archives",
                homepage: " https://archives.example ",
            }),
        ).toEqual([
            {
                type: "Agent",
                label: { en: ["Archives"] },
                homepage: [
                    {
                        id: "https://archives.example",
                        type: "Text",
                        label: { en: ["Archives"] },
                        format: "text/html",
                    },
                ],
            },
        ]);
    });

    it("keeps the other languages, properties, pages and agents", () => {
        const [agent, other] = providerWith([MUSEUM, PARTNER], "en", {
            name: "The Gallery",
            homepage: "https://gallery.example",
        });

        expect(agent).toEqual({
            ...MUSEUM,
            label: { en: ["The Gallery"], fr: ["Le Musée"] },
            homepage: [
                {
                    ...MUSEUM.homepage[0],
                    id: "https://gallery.example",
                    label: { en: ["The Gallery"] },
                },
                MUSEUM.homepage[1],
            ],
        });
        expect(other).toBe(PARTNER);
    });

    it("removes the homepage when it is blank", () => {
        const [agent] = providerWith([MUSEUM], "en", {
            name: "The Museum",
            homepage: " ",
        });

        expect(agent).not.toHaveProperty("homepage");
        expect(agent.logo).toEqual(MUSEUM.logo);
    });
});

describe("isWebAddress", () => {
    it("accepts only http and https addresses", () => {
        expect(isWebAddress("https://example.org")).toBe(true);
        expect(isWebAddress("http://example.org/page")).toBe(true);
        expect(isWebAddress("ftp://example.org")).toBe(false);
        expect(isWebAddress("example.org")).toBe(false);
    });
});
