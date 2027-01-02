import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Checkbox from "openvue/checkbox";

import IiifApp from "@/arches_iiif/IiifApp.vue";
import LibraryPage from "@/arches_iiif/LibraryPage/LibraryPage.vue";
import BulkConfirmDialog from "@/arches_iiif/LibraryPage/components/BulkConfirmDialog.vue";
import {
    checkBulkSelection,
    fetchImageServerSetup,
    fetchImageServers,
    fetchServices,
    runBulkAction,
} from "@/arches_iiif/api.ts";
import {
    makeImageServer,
    makeServerSetup,
    makeService,
    mountPage,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type {
    BulkBatchResult,
    BulkSummary,
    Page,
    Service,
    ServiceFilters,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServices: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchImageServerSetup: vi.fn(),
    checkBulkSelection: vi.fn(),
    runBulkAction: vi.fn(),
}));

const fetchServicesMock = vi.mocked(fetchServices);
const fetchImageServersMock = vi.mocked(fetchImageServers);
const fetchSetupMock = vi.mocked(fetchImageServerSetup);
const checkMock = vi.mocked(checkBulkSelection);
const runMock = vi.mocked(runBulkAction);

const SUMMARY_DELAY_MS = 300;

const SERVICES = [
    makeService({ id: "a", label: { en: ["Atlas"] } }),
    makeService({ id: "b", label: { en: ["Book"] }, published_version: 1 }),
    makeService({ id: "c", label: { en: ["Chart"] }, is_linked: true }),
];

function page(services: Service[], count = services.length): Page<Service> {
    return { count, next: null, previous: null, results: services };
}

function summary(overrides: Partial<BulkSummary> = {}): BulkSummary {
    return {
        count: 3,
        publish: { ids: ["a", "b"], skipped: { linked: 1 } },
        delete: {
            ids: ["a", "b", "c"],
            drafts: 1,
            published: 1,
            linked: 1,
            skipped: { annotated: 0 },
        },
        ...overrides,
    };
}

function filtersOf(overrides: Partial<ServiceFilters> = {}): ServiceFilters {
    return {
        search: "",
        source: null,
        status: null,
        server: null,
        editedSince: null,
        order: "edited",
        ...overrides,
    };
}

// A batch that finishes when the test says.
function deferredBatch() {
    let finish: (result: BulkBatchResult) => void = () => {};
    let fail: (error: unknown) => void = () => {};
    runMock.mockImplementationOnce(
        () =>
            new Promise((resolve, reject) => {
                finish = resolve;
                fail = reject;
            }),
    );
    return {
        finish: (result: BulkBatchResult) => finish(result),
        fail: (error: unknown) => fail(error),
    };
}

async function mountLibrary(path?: string) {
    const mounted = await mountPage(LibraryPage, { path });
    await flushPromises();
    return mounted;
}

// The whole app, for the toasts it hosts.
async function mountApp() {
    const mounted = await mountPage(IiifApp);
    await flushPromises();
    return mounted;
}

// The summary is asked for shortly after the selection stops changing.
async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, SUMMARY_DELAY_MS));
    await flushPromises();
}

async function tickCard(wrapper: VueWrapper, index: number, on = true) {
    await wrapper
        .findAll(".service-card .select-box input")
        [index].setValue(on);
    await settle();
}

function bodyElement(selector: string): HTMLElement {
    const element = document.body.querySelector<HTMLElement>(selector);
    if (!element) {
        throw new Error(`Nothing matches ${selector}`);
    }
    return element;
}

// An element's text with a space between its children, as it reads.
function spaced(element: Element): string {
    return Array.from(element.childNodes)
        .map((node) => (node.textContent ?? "").trim())
        .filter(Boolean)
        .join(" ");
}

// The selected count, and the line on how far the selection reaches.
function barText(wrapper: VueWrapper): string {
    const scope = wrapper.find(".bar-scope");
    return [
        wrapper.find(".selected-count").text(),
        scope.exists() ? spaced(scope.element) : "",
    ].join(" | ");
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    fetchServicesMock.mockReset();
    fetchServicesMock.mockResolvedValue(page(SERVICES, 30));
    fetchImageServersMock.mockReset();
    fetchImageServersMock.mockResolvedValue([
        makeImageServer({ id: "local", name: "Local Cantaloupe" }),
    ]);
    fetchSetupMock.mockReset();
    fetchSetupMock.mockResolvedValue(makeServerSetup());
    checkMock.mockReset();
    checkMock.mockResolvedValue(summary());
    runMock.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("the Filters panel", () => {
    it("shows a chip for each filter that is on, each removable", async () => {
        const { wrapper } = await mountLibrary(
            "/plugins/arches-iiif?status=draft&source=remote&server=local&edited=week",
        );

        expect(
            wrapper.findAll(".filter-chip").map((chip) => spaced(chip.element)),
        ).toEqual([
            "Status: Draft",
            "Source: Remote (imported)",
            "Server: Local Cantaloupe",
            "Edited: Past 7 days",
        ]);
        expect(wrapper.find(".filter-count").text()).toBe("4");
        expect(wrapper.find(".filter-count").attributes("aria-label")).toBe(
            "4 filters on",
        );

        // Each chip's × turns its filter off; the others stay.
        for (const expected of [
            { status: null, source: "remote", server: "local" },
            { source: null, server: "local" },
            { server: null },
        ]) {
            await wrapper.findAll(".remove-chip")[0].trigger("click");
            await flushPromises();
            expect(fetchServicesMock).toHaveBeenLastCalledWith(
                { limit: 24, offset: 0 },
                expect.objectContaining(expected),
            );
        }
        await wrapper.find(".remove-chip").trigger("click");
        await flushPromises();
        expect(wrapper.find(".chip-row").exists()).toBe(false);
        expect(wrapper.find(".filter-count").exists()).toBe(false);
    });

    it("names a server it doesn't know by its id", async () => {
        fetchImageServersMock.mockRejectedValue(new Error("offline"));

        const { wrapper } = await mountLibrary(
            "/plugins/arches-iiif?server=elsewhere",
        );

        expect(wrapper.find(".filter-chip").text()).toContain("elsewhere");
    });

    it("clears the filters from the panel, and closes with Done", async () => {
        const { wrapper } = await mountLibrary(
            "/plugins/arches-iiif?status=draft",
        );
        const button = wrapper.find(".filters-button");

        await button.trigger("click");
        await flushPromises();
        expect(button.attributes("aria-expanded")).toBe("true");
        bodyElement(".clear-in-panel").click();
        await flushPromises();
        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 0 },
            filtersOf(),
        );
        expect(document.body.querySelector(".clear-in-panel")).toBeNull();

        bodyElement(".library-filters-panel .done").click();
        await flushPromises();
        expect(button.attributes("aria-expanded")).toBe("false");
    });
});

describe("selecting services", () => {
    it("selects services from their cards and says what can be done", async () => {
        const { wrapper } = await mountLibrary(
            "/plugins/arches-iiif?status=draft",
        );

        await tickCard(wrapper, 0);
        await tickCard(wrapper, 2);

        expect(wrapper.find(".search-row").exists()).toBe(false);
        expect(barText(wrapper)).toContain("2 selected");
        expect(checkMock).toHaveBeenLastCalledWith({ ids: ["a", "c"] });
        expect(wrapper.find(".publish-selected").text()).toBe(
            "Publish changes",
        );
        expect(
            wrapper
                .findAll(".service-card.is-selected")
                .map((card) => card.find(".title").text()),
        ).toEqual(["Atlas", "Chart"]);
        // The chips stay, locked: they say what's selected from.
        expect(wrapper.find(".filter-chip.is-locked").exists()).toBe(true);
        expect(wrapper.find(".remove-chip").exists()).toBe(false);
        expect(wrapper.find(".locked-note").exists()).toBe(true);
        // Only part of the page: the box shows a dash.
        const pageBox = wrapper
            .findAllComponents(Checkbox)
            .find((box) => box.props("inputId") === "library-select-page")!;
        expect(pageBox.props("indeterminate")).toBe(true);
        expect(wrapper.find("label[for='library-select-page']").text()).toBe(
            "Select all",
        );

        await tickCard(wrapper, 2, false);
        expect(barText(wrapper)).toContain("1 selected");
        await wrapper.find(".bar-clear").trigger("click");
        await flushPromises();
        expect(wrapper.find(".search-row").exists()).toBe(true);
        expect(wrapper.find(".selection-bar").exists()).toBe(false);
    });

    it("says when an action leaves some services out, and why", async () => {
        checkMock.mockResolvedValue(
            summary({
                publish: {
                    ids: ["a"],
                    skipped: {
                        linked: 1,
                        up_to_date: 1,
                        no_images: 2,
                        no_title: 1,
                    },
                },
                delete: {
                    ids: ["a", "b"],
                    drafts: 1,
                    published: 1,
                    linked: 0,
                    skipped: { annotated: 1 },
                },
            }),
        );
        const { wrapper } = await mountLibrary();

        await wrapper.find(".service-card .select-box input").setValue(true);
        await wrapper.find("#library-select-page").setValue(true);
        await settle();

        expect(wrapper.find(".publish-selected").text()).toBe(
            "Publish changes (1 of 3)",
        );
        expect(wrapper.find(".delete-selected").text()).toBe(
            "Delete… (2 of 3)",
        );
        const tooltips = wrapper.findAll(".bar-action").map(
            (action) =>
                (
                    action.element as HTMLElement & {
                        $_ptooltipValue?: string;
                    }
                ).$_ptooltipValue,
        );
        expect(tooltips).toEqual([
            "1 of 3 can be published. Skipped: 1 follows a partner’s manifest, 1 is already up to date, 2 have no images, and 1 has no title.",
            "1 can't be deleted: its images are annotated in Arches.",
        ]);
    });

    it("says all are selected when the page holds every match", async () => {
        fetchServicesMock.mockResolvedValue(page(SERVICES));
        const { wrapper } = await mountLibrary();

        await tickCard(wrapper, 0);
        expect(barText(wrapper)).toBe("1 selected | ");
        await wrapper.find("#library-select-page").setValue(true);
        await settle();

        // Nothing lies beyond the page, so there's no wider selection to offer.
        expect(barText(wrapper)).toBe(`All ${SERVICES.length} selected | `);
        expect(checkMock).toHaveBeenLastCalledWith({
            ids: SERVICES.map((service) => service.id),
        });
    });

    it("selects the page, then all that match, then just the page", async () => {
        const { wrapper } = await mountLibrary();

        await tickCard(wrapper, 0);
        await wrapper.find("#library-select-page").setValue(true);
        await settle();
        expect(barText(wrapper)).toContain(
            "All 3 on this page are selected. Select all 30 that match",
        );

        await wrapper.find(".bar-scope-link").trigger("click");
        await settle();
        expect(barText(wrapper)).toContain("All 30 selected");
        expect(barText(wrapper)).toContain(
            "All 30 image services that match are selected, on every page. Select just this page",
        );
        expect(checkMock).toHaveBeenLastCalledWith({
            filters: {},
            exclude: [],
        });

        await tickCard(wrapper, 1, false);
        expect(barText(wrapper)).toContain("All 29 selected");
        expect(checkMock).toHaveBeenLastCalledWith({
            filters: {},
            exclude: ["b"],
        });

        await wrapper.find(".bar-scope-link").trigger("click");
        await settle();
        expect(barText(wrapper)).toContain("3 selected");

        await wrapper.find("#library-select-page").setValue(false);
        await settle();
        expect(wrapper.find(".selection-bar").exists()).toBe(false);
    });

    it("selects rows and the page from the list", async () => {
        localStorage.setItem("arches-iiif.library-layout", "list");
        const { wrapper } = await mountLibrary();

        const rowBoxes = wrapper.findAll(".service-table tbody input");
        await rowBoxes[1].setValue(true);
        await settle();
        expect(barText(wrapper)).toContain("1 selected");
        expect(
            wrapper.findAll(".service-table tbody tr.is-selected"),
        ).toHaveLength(1);

        await wrapper.find(".service-table thead input").setValue(true);
        await settle();
        expect(barText(wrapper)).toContain("3 selected");
    });

    it("says when the selection can't be checked", async () => {
        checkMock.mockRejectedValue(new Error("offline"));
        const { wrapper } = await mountLibrary();

        await tickCard(wrapper, 0);

        expect(wrapper.find(".bar-check-error").text()).toBe(
            "The selection couldn't be checked: offline",
        );
        expect(
            wrapper.find(".publish-selected").attributes("disabled"),
        ).toBeDefined();
    });
});

describe("acting on the selection", () => {
    it("publishes after asking, showing progress, then says so", async () => {
        const { wrapper } = await mountApp();
        await tickCard(wrapper, 0);
        await tickCard(wrapper, 1);
        await tickCard(wrapper, 2);

        await wrapper.find(".publish-selected").trigger("click");
        await flushPromises();
        const dialog = bodyElement(".bulk-confirm-dialog").textContent;
        expect(dialog).toContain("Publish 2 image services?");
        expect(dialog).toContain(
            "1 of those selected is left out: 1 follows a partner’s manifest.",
        );

        const batch = deferredBatch();
        bodyElement(".bulk-confirm-dialog .confirm").click();
        await flushPromises();
        expect(runMock).toHaveBeenCalledWith("publish", ["a", "b"]);
        expect(wrapper.find(".bulk-progress-line").text()).toContain(
            "Publishing 2 image services… 0 done",
        );
        expect(
            wrapper
                .findAll(".service-card .bulk-state")
                .map((state) => state.text()),
        ).toEqual(["Publishing…", "Publishing…"]);
        expect(wrapper.find(".service-card .select-box").exists()).toBe(false);
        const callsBefore = fetchServicesMock.mock.calls.length;

        batch.finish({ done: ["a", "b"], failed: [] });
        await flushPromises();

        expect(bodyElement(".p-toast").textContent).toContain(
            "Published 2 image services",
        );
        expect(wrapper.find(".bulk-progress-line").exists()).toBe(false);
        expect(wrapper.find(".selection-bar").exists()).toBe(false);
        expect(wrapper.find(".bulk-result-panel").exists()).toBe(false);
        // The list and the app bar's count both load again.
        expect(fetchServicesMock.mock.calls.length).toBe(callsBefore + 2);
    });

    it("deletes once the user acknowledges published manifests", async () => {
        checkMock.mockResolvedValue(
            summary({
                delete: {
                    ids: ["a", "b", "c"],
                    drafts: 1,
                    published: 1,
                    linked: 1,
                    skipped: { annotated: 2 },
                },
            }),
        );
        runMock.mockResolvedValue({ done: ["a", "b", "c"], failed: [] });
        const { wrapper } = await mountApp();
        await tickCard(wrapper, 0);

        await wrapper.find(".delete-selected").trigger("click");
        await flushPromises();
        const text = bodyElement(".bulk-confirm-dialog").textContent;
        expect(text).toContain("Delete 3 image services?");
        expect(text).toContain("1 draft: never published");
        expect(text).toContain("1 published: its manifest link stops working");
        expect(text).toContain("1 linked to a partner: only the link goes");
        expect(text).toContain("2 skipped: their images are annotated");
        const confirm = bodyElement(".bulk-confirm-dialog .confirm");
        expect(confirm.hasAttribute("disabled")).toBe(true);

        bodyElement(".bulk-confirm-dialog .cancel").click();
        await flushPromises();
        expect(
            wrapper.findComponent(BulkConfirmDialog).props("action"),
        ).toBeNull();

        await wrapper.find(".delete-selected").trigger("click");
        await flushPromises();
        bodyElement("#bulk-delete-acknowledge").click();
        await flushPromises();
        bodyElement(".bulk-confirm-dialog .confirm").click();
        await flushPromises();

        expect(runMock).toHaveBeenCalledWith("delete", ["a", "b", "c"]);
        expect(bodyElement(".p-toast").textContent).toContain(
            "Deleted 3 image services",
        );
    });

    it("asks nothing more for a delete of drafts only, and closes on ×", async () => {
        checkMock.mockResolvedValue(
            summary({
                count: 1,
                publish: { ids: ["a"], skipped: {} },
                delete: {
                    ids: ["a"],
                    drafts: 1,
                    published: 0,
                    linked: 0,
                    skipped: { annotated: 0 },
                },
            }),
        );
        const { wrapper } = await mountApp();
        await tickCard(wrapper, 0);

        await wrapper.find(".delete-selected").trigger("click");
        await flushPromises();
        expect(bodyElement(".bulk-confirm-dialog").textContent).toContain(
            "Delete 1 image service?",
        );
        expect(document.body.querySelector("#bulk-delete-acknowledge")).toBe(
            null,
        );
        expect(
            bodyElement(".bulk-confirm-dialog .confirm").hasAttribute(
                "disabled",
            ),
        ).toBe(false);
        bodyElement(".bulk-confirm-dialog .p-dialog-close-button").click();
        await flushPromises();
        expect(
            wrapper.findComponent(BulkConfirmDialog).props("action"),
        ).toBeNull();

        await wrapper.find(".publish-selected").trigger("click");
        await flushPromises();
        const text = bodyElement(".bulk-confirm-dialog").textContent;
        expect(text).toContain("Publish 1 image service?");
        expect(text).not.toContain("left out");
    });

    it("lists those it couldn't act on, to select or try again", async () => {
        runMock.mockResolvedValueOnce({
            done: ["a"],
            failed: [
                { id: "b", label: { en: ["Book"] }, reason: "No images." },
                { id: "gone", label: {}, reason: "It was already deleted." },
                { id: "c", label: { en: [""] }, reason: "No title." },
            ],
        });
        const { wrapper } = await mountLibrary();
        await tickCard(wrapper, 0);
        await wrapper.find(".publish-selected").trigger("click");
        await flushPromises();
        bodyElement(".bulk-confirm-dialog .confirm").click();
        await flushPromises();

        const panel = wrapper.find(".bulk-result-panel");
        expect(panel.text()).toContain("Published 1 of 2 image services.");
        expect(panel.text()).toContain("3 couldn't be published.");
        expect(
            panel.findAll(".failures li").map((item) => spaced(item.element)),
        ).toEqual([
            "Book No images.",
            "A deleted image service It was already deleted.",
            "Untitled image service No title.",
        ]);
        expect(panel.find(".select-failed").text()).toBe("Select the 2");

        runMock.mockResolvedValueOnce({ done: ["b", "c"], failed: [] });
        await panel.find(".retry").trigger("click");
        await flushPromises();
        expect(runMock).toHaveBeenLastCalledWith("publish", ["b", "c"]);
        expect(wrapper.find(".bulk-result-panel").exists()).toBe(false);
    });

    it("selects those that failed, and dismisses", async () => {
        runMock.mockResolvedValue({
            done: ["a"],
            failed: [{ id: "b", label: { en: ["Book"] }, reason: "Busy." }],
        });
        const { wrapper } = await mountLibrary();
        await tickCard(wrapper, 0);
        await wrapper.find(".delete-selected").trigger("click");
        await flushPromises();
        bodyElement("#bulk-delete-acknowledge").click();
        await flushPromises();
        bodyElement(".bulk-confirm-dialog .confirm").click();
        await flushPromises();
        expect(wrapper.find(".bulk-result-panel").text()).toContain(
            "1 couldn't be deleted.",
        );

        await wrapper.find(".select-failed").trigger("click");
        await settle();
        expect(barText(wrapper)).toContain("1 selected");
        expect(checkMock).toHaveBeenLastCalledWith({ ids: ["b"] });
        expect(wrapper.find(".bulk-result-panel").exists()).toBe(false);

        await wrapper.find(".delete-selected").trigger("click");
        await flushPromises();
        bodyElement("#bulk-delete-acknowledge").click();
        await flushPromises();
        bodyElement(".bulk-confirm-dialog .confirm").click();
        await flushPromises();
        await wrapper.find(".result-dismiss").trigger("click");
        expect(wrapper.find(".bulk-result-panel").exists()).toBe(false);
    });

    it("stops after the batch under way, offering to carry on", async () => {
        const ids = Array.from({ length: 30 }, (_, index) => `s${index}`);
        checkMock.mockResolvedValue(
            summary({
                count: 30,
                publish: { ids, skipped: {} },
            }),
        );
        localStorage.setItem("arches-iiif.library-layout", "list");
        const { wrapper } = await mountLibrary();
        await wrapper.find(".service-table tbody input").setValue(true);
        await settle();
        await wrapper.find(".publish-selected").trigger("click");
        await flushPromises();
        const batch = deferredBatch();
        bodyElement(".bulk-confirm-dialog .confirm").click();
        await flushPromises();
        expect(wrapper.find(".service-table thead input").exists()).toBe(false);

        await wrapper.find(".run-stop").trigger("click");
        expect(wrapper.find(".run-stop").text()).toBe(
            "Stopping after this batch…",
        );
        batch.finish({ done: ids.slice(0, 25), failed: [] });
        await flushPromises();

        const panel = wrapper.find(".bulk-result-panel");
        expect(panel.text()).toContain("Published 25 of 30 image services.");
        expect(panel.text()).toContain("Stopped with 5 left.");
        expect(panel.find(".retry").text()).toBe("Try the 5 again");
    });

    it("shows each row's part in a run in the list", async () => {
        localStorage.setItem("arches-iiif.library-layout", "list");
        checkMock.mockResolvedValue(
            summary({
                delete: {
                    ids: ["a", "b"],
                    drafts: 2,
                    published: 0,
                    linked: 0,
                    skipped: { annotated: 0 },
                },
            }),
        );
        const { wrapper } = await mountLibrary();
        await wrapper.find(".service-table tbody input").setValue(true);
        await settle();
        await wrapper.find(".delete-selected").trigger("click");
        await flushPromises();
        const batch = deferredBatch();
        bodyElement(".bulk-confirm-dialog .confirm").click();
        await flushPromises();

        expect(wrapper.find(".bulk-progress-line").text()).toContain(
            "Deleting 2 image services… 0 done",
        );
        expect(
            wrapper
                .findAll(".service-table .bulk-state")
                .map((state) => state.text()),
        ).toEqual(["Deleting…", "Deleting…", ""]);

        batch.fail(new Error("offline"));
        await flushPromises();
        expect(wrapper.find(".bulk-result-panel").text()).toContain(
            "It stopped with 2 left: offline",
        );
    });
});
