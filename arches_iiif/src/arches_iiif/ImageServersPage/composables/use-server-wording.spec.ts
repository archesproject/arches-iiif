import { describe, expect, it } from "vitest";

import { useServerWording } from "@/arches_iiif/ImageServersPage/composables/use-server-wording.ts";

import type { ServerCheck } from "@/arches_iiif/types.ts";

const URL = "http://images.example.org/iiif/3/";
const HOST = "arches.example.org";

const { checkText, statusText } = useServerWording();

function textOf(check: ServerCheck, checks: ServerCheck[] = [check]): string {
    return checkText(check, { url: URL, host: HOST, checks });
}

describe("checkText", () => {
    it("says info.json was read when an image was asked about", () => {
        const reachable: ServerCheck = {
            code: "reachable",
            level: "passed",
            ms: 21,
        };
        const imageApi: ServerCheck = {
            code: "image_api",
            level: "passed",
            version: "3",
            compliance: "2",
        };

        expect(textOf(reachable, [reachable, imageApi])).toBe(
            "Reachable · info.json in 21 ms",
        );
        expect(textOf(reachable)).toBe("Reachable · answered in 21 ms");
        expect(textOf({ code: "reachable", level: "passed" })).toBe(
            "Reachable · answered in 0 ms",
        );
        expect(textOf({ code: "reachable", level: "passed" }, [imageApi])).toBe(
            "Reachable · info.json in 0 ms",
        );
    });

    it("says why a server can't be reached", () => {
        expect(
            textOf({
                code: "unreachable",
                level: "problem",
                reason: "timeout",
                seconds: 10,
            }),
        ).toBe(`No answer from ${URL} (timed out after 10 s)`);
        expect(
            textOf({
                code: "unreachable",
                level: "problem",
                reason: "timeout",
            }),
        ).toBe(`No answer from ${URL} (timed out after 0 s)`);
        expect(
            textOf({
                code: "unreachable",
                level: "problem",
                reason: "status",
                status: 503,
            }),
        ).toBe(`${URL} answered with an error (503)`);
        expect(
            textOf({ code: "unreachable", level: "problem", reason: "status" }),
        ).toBe(`${URL} answered with an error ()`);
        expect(
            textOf({
                code: "unreachable",
                level: "problem",
                reason: "no_answer",
            }),
        ).toBe(`No answer from ${URL}`);
        expect(
            textOf({
                code: "unreachable",
                level: "problem",
                reason: "private",
            }),
        ).toBe(
            `${URL} is on a private network. Partner servers must be public.`,
        );
    });

    it("names the Image API version and compliance level", () => {
        expect(
            textOf({
                code: "image_api",
                level: "passed",
                version: "2",
                compliance: "1",
            }),
        ).toBe("Image API 2, compliance level 1");
        expect(
            textOf({
                code: "image_api",
                level: "passed",
                version: "3",
                compliance: null,
            }),
        ).toBe("Image API 3");
        expect(textOf({ code: "image_api", level: "passed" })).toBe(
            "Image API ",
        );
        expect(
            textOf({ code: "image_api", level: "passed", compliance: "1" }),
        ).toBe("Image API , compliance level 1");
        expect(textOf({ code: "image_api_unknown", level: "warning" })).toBe(
            "Image API version unknown until it has an image to ask about",
        );
    });

    it("words the login, CORS and folder checks", () => {
        expect(textOf({ code: "login_needed", level: "warning" })).toBe(
            "Asks for a login, so viewers will ask people to sign in",
        );
        expect(textOf({ code: "no_login", level: "passed" })).toBe(
            "No login needed",
        );
        expect(textOf({ code: "cors_allowed", level: "passed" })).toBe(
            `Allows browsers on ${HOST} to load its images (CORS)`,
        );
        expect(textOf({ code: "cors_blocked", level: "warning" })).toContain(
            `Doesn’t yet allow browsers on ${HOST} (CORS)`,
        );
        expect(textOf({ code: "folder_writable", level: "passed" })).toBe(
            "Arches can write to its image folder",
        );
        expect(textOf({ code: "folder_missing", level: "problem" })).toBe(
            "Its image folder doesn’t exist, so uploads will fail",
        );
        expect(textOf({ code: "folder_not_writable", level: "problem" })).toBe(
            "Arches can’t write to its image folder, so uploads will fail",
        );
    });

    it("shows a code it doesn't know as it is", () => {
        expect(textOf({ code: "something_new", level: "warning" })).toBe(
            "something_new",
        );
    });
});

describe("statusText", () => {
    it("words each status", () => {
        expect(statusText("online")).toBe("Online");
        expect(statusText("offline")).toBe("Not reachable");
        expect(statusText("checking")).toBe("Checking…");
        expect(statusText("unknown")).toBe("Not tested");
    });
});
