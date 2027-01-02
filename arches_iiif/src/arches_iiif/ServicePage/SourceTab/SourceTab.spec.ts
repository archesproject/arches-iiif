import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import IiifApp from "@/arches_iiif/IiifApp.vue";
import {
    ApiError,
    checkServiceSource,
    copyServiceSource,
    fetchFieldValues,
    fetchFields,
    fetchImageServers,
    fetchSections,
    fetchService,
    fetchServiceNeighbours,
    fetchServices,
} from "@/arches_iiif/api.ts";
import { makeService, mountPage, pageOf } from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";
import type { Service } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchService: vi.fn(),
    fetchServiceNeighbours: vi.fn(),
    fetchServices: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    checkServiceSource: vi.fn(),
    copyServiceSource: vi.fn(),
}));

const fetchServiceMock = vi.mocked(fetchService);
const checkMock = vi.mocked(checkServiceSource);
const copyMock = vi.mocked(copyServiceSource);

const SOURCE_URL = "https://museum.example/iiif/ledger/manifest";

function linked(overrides: Partial<Service> = {}): Service {
    return makeService({
        source_url: SOURCE_URL,
        is_linked: true,
        source_version: "3",
        source_servers: [
            {
                id: "partner",
                name: "images.museum.example",
                kind: "partner",
                owner: "The Museum",
            },
        ],
        source_checked_at: `${new Date().getFullYear()}-03-04T10:00:00Z`,
        source_updated_at: `${new Date().getFullYear()}-03-04T10:00:00Z`,
        rights: "http://creativecommons.org/licenses/by/4.0/",
        ...overrides,
    });
}

// The whole app, for the confirm dialog and toasts it hosts.
async function mountSource(service: Service = linked()) {
    fetchServiceMock.mockResolvedValue(service);
    const mounted = await mountPage(IiifApp, {
        path: "/plugins/arches-iiif/services/service-1/source",
    });
    await flushPromises();
    return mounted;
}

function facts(wrapper: VueWrapper): Record<string, string> {
    const terms = wrapper.findAll(".facts dt").map((term) => term.text());
    const details = wrapper.findAll(".facts dd").map((detail) => detail.text());
    return Object.fromEntries(
        terms.map((term, index) => [term, details[index]]),
    );
}

function bodyElement(selector: string): HTMLElement {
    return document.body.querySelector<HTMLElement>(selector)!;
}

async function requestCopy(wrapper: VueWrapper): Promise<void> {
    await wrapper.find(".make-copy-card button").trigger("click");
    await flushPromises();
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    fetchServiceMock.mockReset();
    checkMock.mockReset();
    copyMock.mockReset();
    vi.mocked(fetchServiceNeighbours).mockResolvedValue({
        position: 1,
        count: 1,
        previous: null,
        next: null,
    });
    vi.mocked(fetchServices).mockResolvedValue(pageOf([]));
    vi.mocked(fetchImageServers).mockResolvedValue([]);
    vi.mocked(fetchFields).mockResolvedValue([]);
    vi.mocked(fetchFieldValues).mockResolvedValue(pageOf([]));
    vi.mocked(fetchSections).mockResolvedValue([]);
});

describe("SourceTab", () => {
    it("says where the service comes from", async () => {
        const { wrapper } = await mountSource();

        const card = wrapper.find(".partner-manifest-card");
        expect((card.find("input").element as HTMLInputElement).value).toBe(
            SOURCE_URL,
        );
        expect(card.find("a.p-button").attributes("href")).toBe(SOURCE_URL);
        expect(facts(wrapper)).toMatchObject({
            "Provided by": "The Museum · their image server",
            Format: "IIIF Presentation 3",
            "Their rights": "CC BY 4.0",
        });
        expect(card.find(".facts a").attributes("href")).toBe(
            "/plugins/arches-iiif/servers/partner",
        );
    });

    it.each([
        ["2", "IIIF Presentation 2.1"],
        ["", "IIIF Presentation"],
    ] as const)(
        "names a version %j manifest's format",
        async (version, format) => {
            const { wrapper } = await mountSource(
                linked({ source_version: version }),
            );

            expect(facts(wrapper).Format).toBe(format);
        },
    );

    it("copes with a manifest that names no rights or host", async () => {
        const { wrapper } = await mountSource(
            linked({ rights: "", source_servers: [] }),
        );

        expect(facts(wrapper)).toMatchObject({
            "Provided by": "A partner · their image server",
            "Their rights": "Not stated",
        });
        expect(wrapper.find(".facts a").exists()).toBe(false);
    });

    it("shows checking on a schedule and package exports disabled", async () => {
        const { wrapper } = await mountSource();

        expect(
            wrapper.findAll(".up-to-date-card .p-select.p-disabled"),
        ).toHaveLength(2);
        expect(
            wrapper.find("#source-package-export").attributes("disabled"),
        ).toBeDefined();
        const reasons = wrapper
            .findAll(".later-feature .visually-hidden")
            .map((reason) => reason.text());
        expect(reasons).toContain(
            "Checking a partner's manifest on a schedule, and updating from it automatically, are coming in a later release. Until then, use Check now.",
        );
        expect(wrapper.find(".up-to-date-card .muted").text()).toMatch(
            /^Last checked Mar 4 at /,
        );
    });

    describe("Check now", () => {
        it("says when nothing changed, and loads the service again", async () => {
            checkMock.mockResolvedValue({ changed: false });
            const { wrapper } = await mountSource();
            fetchServiceMock.mockClear();

            await wrapper.find(".up-to-date-card button").trigger("click");
            await flushPromises();

            expect(checkMock).toHaveBeenCalledWith("service-1");
            expect(wrapper.find(".up-to-date-card .result").text()).toBe(
                "No changes since it was last read.",
            );
            expect(fetchServiceMock).toHaveBeenCalledWith("service-1");
        });

        it("says what changed", async () => {
            checkMock.mockResolvedValue({
                changed: true,
                before: { images: 12, sections: 0 },
                after: { images: 14, sections: 2 },
                warnings: ["Canvas 3 has no IIIF image service; not imported."],
            });
            const { wrapper } = await mountSource();

            await wrapper.find(".up-to-date-card button").trigger("click");
            await flushPromises();

            expect(
                wrapper
                    .findAll(".up-to-date-card .result li")
                    .map((line) => line.text()),
            ).toEqual([
                "The partner changed it, so it was read in again.",
                "Images: 12 → 14. Sections: 0 → 2.",
                "Canvas 3 has no IIIF image service; not imported.",
            ]);
        });

        it("says why the partner couldn't be read", async () => {
            checkMock.mockRejectedValue(
                new ApiError(409, "No answer from museum.example."),
            );
            const { wrapper } = await mountSource();

            await wrapper.find(".up-to-date-card button").trigger("click");
            await flushPromises();

            expect(wrapper.find(".up-to-date-card .p-message").text()).toBe(
                "No answer from museum.example.",
            );
            expect(wrapper.find(".up-to-date-card .result").exists()).toBe(
                false,
            );
        });
    });

    describe("Make an editable copy", () => {
        it("asks first, then opens the copy's Details tab", async () => {
            copyMock.mockResolvedValue(
                linked({ is_linked: false, label: { en: ["Ledger copy"] } }),
            );
            const { wrapper, router } = await mountSource();

            await requestCopy(wrapper);
            expect(bodyElement(".p-confirmdialog").textContent).toContain(
                "“Ledger” will stop following the partner’s changes, and can’t be linked to them again.",
            );
            bodyElement(".p-confirmdialog-accept-button").click();
            await flushPromises();

            expect(copyMock).toHaveBeenCalledWith("service-1");
            expect(router.currentRoute.value.name).toBe("service-details");
            expect(bodyElement(".p-toast").textContent).toContain(
                "“Ledger” is now an editable copy",
            );
            expect(wrapper.find(".service-header .partner-tag").exists()).toBe(
                false,
            );
            expect(wrapper.findAll(".service-tabs a.tab").at(-1)!.text()).toBe(
                "Publish",
            );
        });

        it("does nothing when cancelled", async () => {
            const { wrapper } = await mountSource(linked({ label: {} }));

            await requestCopy(wrapper);
            expect(bodyElement(".p-confirmdialog").textContent).toContain(
                "“Untitled image service” will stop following",
            );
            bodyElement(".p-confirmdialog-reject-button").click();
            await flushPromises();

            expect(copyMock).not.toHaveBeenCalled();
        });

        it("says why no copy was made", async () => {
            copyMock.mockRejectedValue("This service is already editable.");
            const { wrapper, router } = await mountSource();

            await requestCopy(wrapper);
            bodyElement(".p-confirmdialog-accept-button").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-source");
            const toast = bodyElement(".p-toast").textContent;
            expect(toast).toContain("No copy was made");
            expect(toast).toContain("This service is already editable.");
        });
    });
});
