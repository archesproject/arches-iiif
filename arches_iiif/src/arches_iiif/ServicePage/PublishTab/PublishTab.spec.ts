import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    fetchChanges,
    fetchChecks,
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchService,
    fetchServiceImages,
    fetchServiceNeighbours,
    fetchServices,
    fetchVersions,
    publishService,
} from "@/arches_iiif/api.ts";
import {
    RouterViewHost,
    makeImages,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type {
    PublishCheck,
    PublishedVersion,
    Service,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchService: vi.fn(),
    fetchServiceNeighbours: vi.fn(),
    fetchServices: vi.fn(),
    fetchVersions: vi.fn(),
    fetchChecks: vi.fn(),
    fetchChanges: vi.fn(),
    publishService: vi.fn(),
    // For the Images tab, where a check's fix goes.
    fetchServiceImages: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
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
    vi.mocked(fetchChecks).mockResolvedValue([]);
    vi.mocked(fetchChanges).mockResolvedValue({
        live_version: null,
        changes: null,
    });
    vi.mocked(fetchServiceImages).mockResolvedValue(pageOf(makeImages(3)));
    vi.mocked(fetchFields).mockResolvedValue([]);
    vi.mocked(fetchFieldValues).mockResolvedValue(pageOf([]));
    vi.mocked(fetchSections).mockResolvedValue([]);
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

    it("publishes, then shows the new version everywhere", async () => {
        const { wrapper } = await mountTab();
        vi.mocked(publishService).mockResolvedValue(
            makeVersion(1, { published_by: null }),
        );
        vi.mocked(fetchService).mockResolvedValue(
            makeService({ published_version: 1 }),
        );
        vi.mocked(fetchChanges).mockResolvedValue({
            live_version: 1,
            changes: [],
        });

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
            "Published and up to date",
            "Version 1 live",
            "Viewers and linked resources see the latest version.",
        ]);
        expect(publishButton(wrapper).text()).toBe("Publish version 2");
        expect(publishButton(wrapper).attributes("disabled")).toBeDefined();
        expect(
            wrapper.find(".publish-status-card button").element.parentElement
                ?.title,
        ).toBe("Nothing has changed since version 1.");
        expect(text(wrapper, ".pending-changes")).toContain("Nothing waiting.");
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

// Each check's level, text and fix, joined by " | ".
function checkRows(wrapper: VueWrapper): string[] {
    return wrapper.findAll(".checks-card .check").map((row) =>
        [".visually-hidden", ".check-text", "button"]
            .map((selector) => row.find(selector))
            .filter((part) => part.exists())
            .map((part) => part.text())
            .join(" | "),
    );
}

async function openFix(wrapper: VueWrapper, label: string, row = 0) {
    const buttons = wrapper
        .findAll(".checks-card .check button")
        .filter((button) => button.text() === label);
    await buttons[row].trigger("click");
    await flushPromises();
}

const WARNINGS: PublishCheck[] = [
    {
        code: "images_not_responding",
        level: "warning",
        count: 2,
        total: 3,
        image_ids: ["image-1", "image-3"],
    },
    { code: "images_without_label", level: "warning", count: 1 },
    { code: "images_with_rights", level: "passed" },
];

describe("PublishTab checks", () => {
    it("lists the checks, saying how serious each is", async () => {
        vi.mocked(fetchChecks).mockResolvedValue(WARNINGS);

        const { wrapper } = await mountTab();

        expect(checkRows(wrapper)).toEqual([
            "Warning: | 2 of 3 images don't respond from their image server. Viewers won't be able to show them. | Show them",
            "Warning: | 1 image has no label. Viewers will show its number. | Fix on Images tab",
            "Passed: | Every image has rights",
        ]);
        expect(
            wrapper.findAll(".checks-card .check").map((row) => row.classes()),
        ).toEqual([
            expect.arrayContaining(["warning"]),
            expect.arrayContaining(["warning"]),
            expect.arrayContaining(["passed"]),
        ]);
        expect(text(wrapper, ".publish-status-card .readiness")).toBe(
            "Ready, with 2 warnings",
        );
        expect(publishButton(wrapper).attributes("disabled")).toBeUndefined();
    });

    it("says when every check passed", async () => {
        vi.mocked(fetchChecks).mockResolvedValue([
            { code: "images_respond", level: "passed", count: 3 },
        ]);

        const { wrapper } = await mountTab();

        expect(text(wrapper, ".publish-status-card .readiness")).toBe(
            "Ready, all checks passed",
        );
        expect(wrapper.find(".readiness").classes()).toContain("ready");
    });

    it("can't publish while there are problems", async () => {
        vi.mocked(fetchChecks).mockResolvedValue([
            { code: "no_images", level: "problem" },
            { code: "no_label", level: "problem" },
        ]);

        const { wrapper } = await mountTab(makeService({ image_count: 0 }));

        expect(checkRows(wrapper)).toEqual([
            "Problem: | There are no images. A manifest needs at least one. | Add images",
            "Problem: | The service has no title. | Add a title",
        ]);
        expect(text(wrapper, ".publish-status-card .readiness")).toBe(
            "2 problems to fix first",
        );
        expect(publishButton(wrapper).attributes("disabled")).toBeDefined();
        expect(publishButton(wrapper).element.parentElement?.title).toBe(
            "Fix the problems in the checks before publishing.",
        );
    });

    it("says it is checking until the checks arrive", async () => {
        let answer!: (checks: PublishCheck[]) => void;
        vi.mocked(fetchChecks).mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );

        const { wrapper } = await mountTab();

        expect(text(wrapper, ".publish-status-card .readiness")).toBe(
            "Checking…",
        );
        expect(wrapper.find(".checks-card").attributes("aria-busy")).toBe(
            "true",
        );
        expect(text(wrapper, ".checks-card")).toContain(
            "Checking the images with their image servers.",
        );

        answer(WARNINGS);
        await flushPromises();

        expect(checkRows(wrapper)).toHaveLength(3);
    });

    it("checks again when asked", async () => {
        const { wrapper } = await mountTab();
        vi.mocked(fetchChecks).mockResolvedValue(WARNINGS);

        await wrapper
            .findAll(".checks-card .title-row button")[0]
            .trigger("click");
        await flushPromises();

        expect(vi.mocked(fetchChecks)).toHaveBeenCalledTimes(2);
        expect(checkRows(wrapper)).toHaveLength(3);
    });

    it("says why the checks couldn't run", async () => {
        vi.mocked(fetchChecks).mockRejectedValue(new Error("Timed out"));

        const { wrapper } = await mountTab();

        expect(text(wrapper, ".checks-card .checks-error")).toBe("Timed out");
        expect(checkRows(wrapper)).toEqual([]);
    });

    it("shows the images that don't respond on the Images tab", async () => {
        vi.mocked(fetchChecks).mockResolvedValue(WARNINGS);
        const { wrapper, router } = await mountTab();

        await openFix(wrapper, "Show them");

        expect(router.currentRoute.value.name).toBe("service-images");
        expect(text(wrapper, ".results-bar")).toContain("2 of 3 images");
        expect(text(wrapper, ".results-bar")).toContain("Not responding");
    });

    it.each([
        [
            { code: "images_without_label", level: "warning", count: 1 },
            "Fix on Images tab",
            "Missing: Label",
        ],
        [
            { code: "images_without_rights", level: "warning", count: 1 },
            "Fix on Images tab",
            "Missing: Rights",
        ],
        [
            { code: "images_without_summary", level: "warning", count: 1 },
            "Fix on Images tab",
            "Missing: Summary",
        ],
        [
            { code: "images_not_in_section", level: "warning", count: 3 },
            "Show them",
            "Not in a section",
        ],
    ] as [PublishCheck, string, string][])(
        "fixes %o on the Images tab",
        async (check, label, filterLabel) => {
            vi.mocked(fetchChecks).mockResolvedValue([check]);
            const { wrapper, router } = await mountTab();

            await openFix(wrapper, label);

            expect(router.currentRoute.value.name).toBe("service-images");
            expect(text(wrapper, ".results-bar")).toContain(filterLabel);
        },
    );

    it.each([
        [
            { code: "no_images", level: "problem" },
            "Add images",
            "service-images",
        ],
        [
            { code: "no_label", level: "problem" },
            "Add a title",
            "service-details",
        ],
        [
            { code: "no_sections", level: "warning" },
            "Add sections",
            "service-sections",
        ],
    ] as [PublishCheck, string, string][])(
        "opens the tab that fixes %o",
        async (check, label, routeName) => {
            vi.mocked(fetchChecks).mockResolvedValue([check]);
            const { wrapper, router } = await mountTab();

            await openFix(wrapper, label);

            expect(router.currentRoute.value.name).toBe(routeName);
        },
    );
});

describe("PublishTab changes", () => {
    it("lists the changes waiting since the live version", async () => {
        vi.mocked(fetchVersions).mockResolvedValue([makeVersion(2)]);
        vi.mocked(fetchChanges).mockResolvedValue({
            live_version: 2,
            changes: [
                { code: "service_changed", properties: ["label", "rights"] },
                { code: "images_added", count: 2 },
                { code: "images_reordered" },
            ],
        });

        const { wrapper } = await mountTab(
            makeService({ published_version: 2 }),
        );

        expect(statusParts(wrapper)).toEqual([
            "Published, with changes waiting",
            "Version 2 live",
            "3 changes since version 2. Viewers and linked resources still see version 2.",
        ]);
        expect(wrapper.find(".publish-status-card").classes()).toContain(
            "waiting",
        );
        expect(
            wrapper.findAll(".pending-changes li").map((line) => line.text()),
        ).toEqual([
            "Service changed: title, rights",
            "2 images added",
            "Images reordered",
        ]);
        expect(publishButton(wrapper).attributes("disabled")).toBeUndefined();
    });

    it("says everything is new before the first publish", async () => {
        const { wrapper } = await mountTab();

        expect(text(wrapper, ".pending-changes")).toContain(
            "Everything is new: the first publish makes the whole service visible.",
        );
    });

    it("says when the changes couldn't be loaded", async () => {
        vi.mocked(fetchChanges).mockRejectedValue(new Error("Server down"));

        const { wrapper } = await mountTab(
            makeService({ published_version: 1 }),
        );

        expect(text(wrapper, ".pending-changes")).toContain(
            "What changed couldn't be loaded.",
        );
        expect(statusParts(wrapper)[0]).toBe("Published");
        expect(publishButton(wrapper).attributes("disabled")).toBeUndefined();
    });
});
