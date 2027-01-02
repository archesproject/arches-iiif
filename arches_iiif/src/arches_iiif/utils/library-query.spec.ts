import { afterEach, describe, expect, it } from "vitest";

import {
    editedSince,
    libraryLocation,
    libraryQueryOf,
    libraryStateOf,
    rememberLibraryQuery,
} from "@/arches_iiif/utils/library-query.ts";

import type { LibraryState } from "@/arches_iiif/utils/library-query.ts";

const EVERYTHING: LibraryState = {
    search: "ledger",
    source: "remote",
    status: "waiting",
    server: "local",
    edited: "week",
    order: "title",
    page: 2,
    layout: "list",
};

afterEach(() => {
    sessionStorage.clear();
});

describe("library-query", () => {
    it("reads back the query it writes", () => {
        const query = libraryQueryOf(EVERYTHING);

        expect(query).toEqual({
            search: "ledger",
            source: "remote",
            status: "waiting",
            server: "local",
            edited: "week",
            order: "title",
            page: "3",
            view: "list",
        });
        expect(libraryStateOf(query as Record<string, string>)).toEqual(
            EVERYTHING,
        );
    });

    it("leaves out what is as the library starts", () => {
        expect(
            libraryQueryOf({
                search: "  ",
                source: null,
                status: null,
                server: null,
                edited: null,
                order: "edited",
                page: 0,
                layout: "gallery",
            }),
        ).toEqual({});
    });

    it("ignores what it doesn't know, and takes the first of repeats", () => {
        expect(
            libraryStateOf({
                search: ["first", "second"],
                source: "elsewhere",
                status: "lost",
                edited: "decade",
                order: "random",
                page: "-4",
                view: "tiles",
            }),
        ).toEqual({
            search: "first",
            source: null,
            status: null,
            server: null,
            edited: null,
            order: "edited",
            page: 0,
            layout: null,
        });
        expect(libraryStateOf({ page: "many" }).page).toBe(0);
        expect(libraryStateOf({ search: [null] }).search).toBe("");
    });

    it("turns how recently edited into a start time", () => {
        const now = new Date(2027, 0, 15, 14, 30);

        expect(new Date(editedSince("day", now))).toEqual(
            new Date(2027, 0, 15),
        );
        expect(new Date(editedSince("week", now))).toEqual(
            new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
        );
        expect(new Date(editedSince("month", now))).toEqual(
            new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        );
        expect(new Date(editedSince("year", now))).toEqual(
            new Date(2026, 0, 15, 14, 30),
        );
    });

    it("remembers the last query for links back to the library", () => {
        expect(libraryLocation()).toEqual({ name: "library", query: {} });

        rememberLibraryQuery({ status: "draft", page: "2" });

        expect(libraryLocation()).toEqual({
            name: "library",
            query: { status: "draft", page: "2" },
        });
    });

    it("starts afresh when what it remembered can't be read", () => {
        sessionStorage.setItem("arches-iiif.library-query", "{broken");

        expect(libraryLocation()).toEqual({ name: "library", query: {} });
    });
});
