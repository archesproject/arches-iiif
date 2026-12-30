import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    fetchService,
    fetchServiceNeighbours,
    fetchServices,
    fetchVersions,
    publishService,
} from "@/arches_iiif/api.ts";
import {
    RouterViewHost,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type { PublishedVersion, Service } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchService: vi.fn(),
    fetchServiceNeighbours: vi.fn(),
    fetchServices: vi.fn(),
    fetchVersions: vi.fn(),
    publishService: vi.fn(),
}));

const PUBLISH_PATH = "/plugins/arches-iiif/services/service-1/publish";
const COPIED_MS = 2000;
// "Today" in the versions list is relative to now.
const NOW = new Date(2026, 11, 30, 12, 0);

function makeVersion(
    number: number,
    overrides: Partial<PublishedVersion> = {},
): PublishedVersion {
    return {
        id: `version-${number}`,
        number,
        note: "",
        published_by: "Ada Admin",
        published_at: new Date(2026, 11, 30, 9, 30).toISOString(),
        ...overrides,
    };
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
    vi.mocked(fetchServiceNeighbours).mockResolvedValue({
        position: 1,
        count: 1,
        previous: null,
        next: null,
    });
    vi.mocked(fetchServices).mockResolvedValue(pageOf([]));
    vi.mocked(fetchVersions).mockResolvedValue([]);
});

afterEach(() => {
    vi.useRealTimers();
});

async function mountTab(service: Service = makeService()) {
    vi.mocked(fetchService).mockResolvedValue(service);
    const mounted = await mountPage(RouterViewHost, { path: PUBLISH_PATH });
    await flushPromises();
    return mounted;
}

function text(wrapper: VueWrapper, selector: string): string {
    return wrapper.find(selector).text().replace(/\s+/g, " ");
}

function publishButton(wrapper: VueWrapper) {
    return wrapper.find(".publish-status-card button");
}

// Each version's title, when and who, and note, joined by " | ".
function versionRows(wrapper: VueWrapper): string[] {
    return wrapper.findAll(".versions-panel .version").map((row) =>
        row
            .findAll(".version-text > *")
            .map((part) => {
                const pieces = part.findAll("span");
                return pieces.length
                    ? pieces.map((piece) => piece.text()).join(" ")
                    : part.text();
            })
            .join(" | "),
    );
}

// The status card's title, tag and explanation.
function statusParts(wrapper: VueWrapper): string[] {
    return [
        ".publish-status-card h2",
        ".publish-status-card .status",
        ".publish-status-card .muted",
    ].map((selector) => text(wrapper, selector));
}

describe("PublishTab", () => {
    it("opens from the Publish tab", async () => {
        const { wrapper } = await mountTab();

        const tab = wrapper.find(".service-tabs a.active");
        expect(tab.text()).toBe("Publish");
        expect(vi.mocked(fetchVersions)).toHaveBeenCalledWith("service-1");
    });

    it("explains a service that was never published", async () => {
        const { wrapper } = await mountTab();

        expect(statusParts(wrapper)).toEqual([
            "Not published yet",
            "Draft",
            "Nobody outside this editor can see the manifest until you publish it.",
        ]);
        expect(publishButton(wrapper).text()).toBe("Publish");
        expect(publishButton(wrapper).attributes("disabled")).toBeUndefined();
        expect(wrapper.find(".publish-status-card.published").exists()).toBe(
            false,
        );
        expect(text(wrapper, ".versions-panel")).toContain(
            "Each publish keeps a version you can go back to.",
        );
        expect(text(wrapper, ".manifest-address-card")).toContain(
            "This address starts working when you publish.",
        );
    });

    it("can't publish a service without images", async () => {
        const { wrapper } = await mountTab(makeService({ image_count: 0 }));

        expect(publishButton(wrapper).attributes("disabled")).toBeDefined();
        expect(text(wrapper, ".publish-status-card")).toContain(
            "Add images before publishing.",
        );
    });

    it("publishes, then shows the new version everywhere", async () => {
        const { wrapper } = await mountTab();
        vi.mocked(publishService).mockResolvedValue(
            makeVersion(1, { published_by: null }),
        );
        vi.mocked(fetchService).mockResolvedValue(
            makeService({ published_version: 1 }),
        );

        await publishButton(wrapper).trigger("click");
        await flushPromises();

        expect(vi.mocked(publishService)).toHaveBeenCalledWith("service-1");
        expect(text(wrapper, ".published-message")).toBe(
            "Published version 1. Viewers and linked resources now see it.",
        );
        expect(wrapper.find(".published-message").attributes("role")).toBe(
            "status",
        );
        expect(text(wrapper, ".service-header .status")).toBe("Version 1 live");
        expect(statusParts(wrapper)).toEqual([
            "Published",
            "Version 1 live",
            "Viewers and linked resources see version 1. Edits you save reach them when you publish again.",
        ]);
        expect(publishButton(wrapper).text()).toBe("Publish version 2");
        expect(versionRows(wrapper)).toEqual([
            "Version 1 · live | Today, 9:30 AM",
        ]);
        expect(text(wrapper, ".manifest-address-card")).toContain(
            "Both versions serve the live version",
        );
    });

    it("shows the published versions, newest first", async () => {
        vi.mocked(fetchVersions).mockResolvedValue([
            makeVersion(3),
            makeVersion(2, {
                note: "Rights added",
                published_at: new Date(2025, 1, 2, 16, 5).toISOString(),
            }),
            makeVersion(1, { published_by: null }),
        ]);

        const { wrapper } = await mountTab(
            makeService({ published_version: 3 }),
        );

        expect(versionRows(wrapper)).toEqual([
            "Version 3 · live | Today, 9:30 AM · Ada Admin",
            "Version 2 | Feb 2, 2025, 4:05 PM · Ada Admin | Rights added",
            "Version 1 | Today, 9:30 AM",
        ]);
        const rows = wrapper.findAll(".versions-panel .version");
        expect(rows[0].findAll("button").map((b) => b.text())).toEqual([
            "View",
        ]);
        expect(rows[1].findAll("button").map((b) => b.text())).toEqual([
            "View",
            "Restore",
        ]);
        expect(
            rows[1]
                .findAll("button")
                .every((button) => button.attributes("disabled") !== undefined),
        ).toBe(true);
        expect(publishButton(wrapper).text()).toBe("Publish version 4");
    });

    it("says why publishing failed", async () => {
        const { wrapper } = await mountTab();
        vi.mocked(publishService).mockRejectedValue(
            new ApiError(409, "Add images before publishing."),
        );

        await publishButton(wrapper).trigger("click");
        await flushPromises();

        expect(text(wrapper, ".publish-body .p-message")).toContain(
            "Add images before publishing.",
        );
        expect(wrapper.find(".published-message").exists()).toBe(false);
        expect(publishButton(wrapper).text()).toBe("Publish");
    });

    it("says why the versions couldn't be loaded", async () => {
        vi.mocked(fetchVersions).mockRejectedValue("Server down");

        const { wrapper } = await mountTab();

        expect(text(wrapper, ".publish-body .p-message")).toContain(
            "Server down",
        );
        expect(versionRows(wrapper)).toEqual([]);
    });

    it("shows the address for each IIIF version, and what 2.1 loses", async () => {
        const service = makeService();
        const { wrapper } = await mountTab(service);
        const address = () =>
            (
                wrapper.find(".manifest-address-card input")
                    .element as HTMLInputElement
            ).value;
        const pick = async (label: string) => {
            const option = wrapper
                .findAll(".manifest-address-card .p-togglebutton")
                .find((button) => button.text() === label)!;
            await option.trigger("click");
        };

        expect(address()).toBe(service.manifest_url);
        expect(wrapper.find(".v2-losses").exists()).toBe(false);

        await pick("Version 2");

        expect(address()).toBe(service.manifest_v2_url);
        expect(wrapper.findAll(".v2-losses li")).toHaveLength(6);

        await pick("Version 3");

        expect(address()).toBe(service.manifest_url);
    });

    it("copies the address", async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.assign(navigator, { clipboard: { writeText } });
        const service = makeService();
        const { wrapper } = await mountTab(service);
        const copyButton = () =>
            wrapper.find(".manifest-address-card .address-row button");
        vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
        vi.setSystemTime(NOW);

        try {
            await copyButton().trigger("click");
            await flushPromises();

            expect(writeText).toHaveBeenCalledWith(service.manifest_url);
            expect(copyButton().text()).toBe("Copied");

            vi.advanceTimersByTime(COPIED_MS);
            await flushPromises();

            expect(copyButton().text()).toBe("Copy");
        } finally {
            vi.useRealTimers();
        }
    });

    it("says when the address couldn't be copied", async () => {
        Object.assign(navigator, {
            clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) },
        });
        const { wrapper } = await mountTab();

        await wrapper
            .find(".manifest-address-card .address-row button")
            .trigger("click");
        await flushPromises();

        expect(text(wrapper, ".copy-failed")).toBe(
            "The address couldn't be copied. Select it and copy it yourself.",
        );
    });

    it("shows the later features disabled, saying why", async () => {
        const { wrapper } = await mountTab();

        const reasons = wrapper
            .findAll(".publish-tab .later-feature .visually-hidden")
            .map((reason) => reason.text());
        expect(reasons).toEqual(
            expect.arrayContaining([
                "Opening the manifest in Mirador or Universal Viewer is coming in a later release.",
                "Limiting who can see a service is coming in a later release. Until then a published service is public.",
                "Linking image services to resources is coming in a later release.",
                "Including image services in Arches package exports is coming in a later release.",
                "The IIIF Change Discovery feed is coming in a later release.",
            ]),
        );
        expect(
            wrapper.find("#publish-access-public").attributes("disabled"),
        ).toBeDefined();
        expect(
            wrapper.find("#publish-package-export").attributes("disabled"),
        ).toBeDefined();
    });

    it("hides the versions panel to a rail", async () => {
        const { wrapper } = await mountTab();

        await wrapper.find(".side-panel .hide-panel").trigger("click");

        expect(wrapper.find(".versions-panel").exists()).toBe(false);
        expect(text(wrapper, ".panel-rail")).toBe("Versions");
    });
});
