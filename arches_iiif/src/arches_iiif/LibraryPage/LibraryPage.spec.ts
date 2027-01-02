import { DOMWrapper, enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Select from "openvue/select";

import IiifApp from "@/arches_iiif/IiifApp.vue";
import LibraryPage from "@/arches_iiif/LibraryPage/LibraryPage.vue";
import DeleteServiceDialog from "@/arches_iiif/components/DeleteServiceDialog.vue";
import {
    ApiError,
    deleteService,
    fetchImageServerSetup,
    fetchImageServers,
    fetchServices,
} from "@/arches_iiif/api.ts";
import {
    makeImageServer,
    makeServerSetup,
    makeService,
    mountPage,
} from "@/arches_iiif/test-utils.ts";
import { libraryLocation } from "@/arches_iiif/utils/library-query.ts";

import type { VueWrapper } from "@vue/test-utils";

import type {
    ImageServer,
    Page,
    Service,
    ServiceFilters,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServices: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchImageServerSetup: vi.fn(),
    deleteService: vi.fn(),
}));

const fetchServicesMock = vi.mocked(fetchServices);
const fetchImageServersMock = vi.mocked(fetchImageServers);
const fetchSetupMock = vi.mocked(fetchImageServerSetup);
const deleteServiceMock = vi.mocked(deleteService);

const TODAY = new Date().toISOString();

function page(services: Service[], count = services.length): Page<Service> {
    return { count, next: null, previous: null, results: services };
}

function localServer(overrides: Partial<ImageServer> = {}): ImageServer {
    return makeImageServer({
        id: "local",
        name: "Local Cantaloupe",
        is_default: true,
        ...overrides,
    });
}

// What the library asks for: everything unless the test changes it.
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

async function mountLibrary(path?: string) {
    const mounted = await mountPage(LibraryPage, { path });
    await flushPromises();
    return mounted;
}

// The Status, Source, Server and Edited filters are in the Filters panel.
async function openFilters(wrapper: VueWrapper): Promise<void> {
    await wrapper.find(".filters-button").trigger("click");
    await flushPromises();
}

function select(wrapper: VueWrapper, inputId: string) {
    return wrapper
        .findAllComponents(Select)
        .find((candidate) => candidate.props("inputId") === inputId)!;
}

function optionLabels(wrapper: VueWrapper, inputId: string): string[] {
    return (
        select(wrapper, inputId).props("options") as { label: string }[]
    ).map((option) => option.label);
}

// The whole app, for the menu, confirm dialog and toasts it hosts.
async function mountApp() {
    const mounted = await mountPage(IiifApp);
    await flushPromises();
    return mounted;
}

function bodyElement(selector: string): HTMLElement {
    const element = document.body.querySelector<HTMLElement>(selector);
    if (!element) {
        throw new Error(`Nothing matches ${selector}`);
    }
    return element;
}

async function chooseLayout(
    wrapper: Awaited<ReturnType<typeof mountLibrary>>["wrapper"],
    label: string,
): Promise<void> {
    const option = wrapper
        .findAll(".layout .p-togglebutton")
        .find((element) => element.text() === label);
    await option!.trigger("click");
    await flushPromises();
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    fetchServicesMock.mockReset();
    fetchImageServersMock.mockReset();
    deleteServiceMock.mockReset();
    fetchImageServersMock.mockResolvedValue([localServer()]);
    fetchSetupMock.mockReset();
    fetchSetupMock.mockResolvedValue(makeServerSetup());
});

afterEach(() => {
    vi.useRealTimers();
});

// A status line's words, without its button.
function statusLine(within: {
    find: (selector: string) => DOMWrapper<Element>;
}): string {
    return within
        .find(".publish-status-line .state")
        .text()
        .replace(/\s+/g, " ");
}

describe("LibraryPage", () => {
    it("shows a card for each service", async () => {
        fetchServicesMock.mockResolvedValue(
            page([makeService({ updated_at: TODAY })]),
        );

        const { wrapper } = await mountLibrary();

        const card = wrapper.find(".service-card");
        const title = card.find("a.title");
        expect(title.text()).toBe("Ledger");
        expect(title.attributes("href")).toBe(
            "/plugins/arches-iiif/services/service-1",
        );
        expect(card.find(".summary").text()).toBe("Accounts, 1921–1924");
        expect(card.find(".image-count").text()).toBe("12 images");
        expect(statusLine(card)).toBe("Draft · not published yet");
        expect(card.find(".source").text()).toBe("Hosted · Today");
        expect(card.find("img").attributes("src")).toBe(
            "http://localhost:8182/iiif/3/ledger-1.jpg/full/!400,400/0/default.jpg",
        );
        expect(
            card
                .find(".footer .delete-service-button button")
                .attributes("aria-label"),
        ).toBe("Delete “Ledger”");
        expect(card.find(".footer").text()).not.toContain("Linked resources");
        expect(wrapper.text()).toContain("Showing 1–1 of 1 image services");
        expect(fetchServicesMock).toHaveBeenCalledWith(
            { limit: 24, offset: 0 },
            filtersOf(),
        );
    });

    it("names untitled services and shows a placeholder without a cover", async () => {
        fetchServicesMock.mockResolvedValue(
            page([
                makeService({
                    label: {},
                    summary: {},
                    image_count: 1,
                    cover_image_service_url: null,
                }),
            ]),
        );

        const { wrapper } = await mountLibrary();

        const card = wrapper.find(".service-card");
        expect(card.find("a.title").text()).toBe("Untitled image service");
        expect(card.find(".summary").exists()).toBe(false);
        expect(card.find(".image-count").text()).toBe("1 image");
        expect(card.find(".cover-placeholder").exists()).toBe(true);
    });

    it("has every filter working", async () => {
        fetchServicesMock.mockResolvedValue(page([makeService()]));

        const { wrapper } = await mountLibrary();

        // The "Not linked to any resource" filter isn't planned.
        expect(wrapper.find("#library-unlinked").exists()).toBe(false);
        expect(wrapper.findAll(".filter .p-select.p-disabled")).toHaveLength(0);
    });

    it("shows each service's live version and when it was published", async () => {
        fetchServicesMock.mockResolvedValue(
            page([makeService({ published_version: 2, published_at: TODAY })]),
        );
        const { wrapper } = await mountLibrary();

        const card = wrapper.find(".service-card");
        expect(statusLine(card)).toBe("Version 2 · published today");
        expect(card.find(".publish-status-line").classes()).toContain(
            "current",
        );
        expect(card.find(".publish-changes").exists()).toBe(false);

        await chooseLayout(wrapper, "List");

        expect(statusLine(wrapper.find(".service-table tbody"))).toBe(
            "Version 2 · published today",
        );
    });

    it("says a published version without a date as published", async () => {
        fetchServicesMock.mockResolvedValue(
            page([makeService({ published_version: 1 })]),
        );
        const { wrapper } = await mountLibrary();

        expect(statusLine(wrapper.find(".service-card"))).toBe(
            "Version 1 · published",
        );
    });

    it("says a linked service follows the partner's manifest", async () => {
        fetchServicesMock.mockResolvedValue(
            page([makeService({ is_linked: true, published_version: 3 })]),
        );
        const { wrapper } = await mountLibrary();

        expect(statusLine(wrapper.find(".service-card"))).toBe(
            "Follows the partner’s manifest",
        );
    });

    it("offers Publish changes where edits wait to be published", async () => {
        fetchServicesMock.mockResolvedValue(
            page([
                makeService({
                    id: "edited",
                    published_version: 5,
                    has_unpublished_changes: true,
                }),
                makeService({ id: "current", published_version: 1 }),
                makeService({ id: "draft", has_unpublished_changes: true }),
            ]),
        );
        const { wrapper } = await mountLibrary();

        const cards = wrapper.findAll(".service-card");
        expect(statusLine(cards[0])).toBe("Version 5 · edits waiting");
        expect(cards[0].find(".publish-status-line").classes()).toEqual(
            expect.arrayContaining(["waiting", "stacked"]),
        );
        const button = cards[0].find(".publish-changes");
        expect(button.text()).toBe("Publish changes");
        expect(button.attributes("href")).toBe(
            "/plugins/arches-iiif/services/edited/publish",
        );
        expect(cards[1].find(".publish-changes").exists()).toBe(false);
        expect(cards[2].find(".publish-changes").exists()).toBe(false);

        await chooseLayout(wrapper, "List");

        const buttons = wrapper.findAll(
            ".service-table tbody .publish-changes",
        );
        expect(buttons.map((link) => link.attributes("href"))).toEqual([
            "/plugins/arches-iiif/services/edited/publish",
        ]);
        expect(
            wrapper.find(".service-table tbody .publish-status-line").classes(),
        ).not.toContain("stacked");
    });

    it("shows loading placeholders until the first page arrives", async () => {
        fetchServicesMock.mockReturnValue(new Promise(() => {}));

        const { wrapper } = await mountPage(LibraryPage);

        expect(wrapper.find("[aria-busy='true']").exists()).toBe(true);
    });

    it("shows where each service comes from", async () => {
        fetchServicesMock.mockResolvedValue(
            page([
                makeService({ id: "a", updated_at: TODAY }),
                makeService({
                    id: "b",
                    updated_at: TODAY,
                    source_url: "https://museum.example/manifest",
                    is_linked: true,
                }),
                makeService({
                    id: "c",
                    updated_at: TODAY,
                    source_url: "https://museum.example/plates",
                }),
            ]),
        );
        const { wrapper } = await mountLibrary();

        expect(
            wrapper.findAll(".service-card .source").map((s) => s.text()),
        ).toEqual(["Hosted · Today", "Linked · Today", "Partner copy · Today"]);

        await chooseLayout(wrapper, "List");
        const sources = wrapper
            .findAll(".service-table tbody tr")
            .map((row) => row.findAll("td")[4].text());
        expect(sources).toEqual([
            "Hosted here",
            "Linked to a partner",
            "Partner copy",
        ]);
    });

    it("filters by source, from the first page", async () => {
        fetchServicesMock.mockResolvedValue(page([makeService()], 30));
        const { wrapper } = await mountLibrary();
        await wrapper.find(".p-paginator-next").trigger("click");
        await flushPromises();
        fetchServicesMock.mockResolvedValue(page([]));
        await openFilters(wrapper);

        const sourceSelect = wrapper
            .findAllComponents(Select)
            .find((select) => select.props("inputId") === "library-source")!;
        expect(sourceSelect.props("modelValue")).toBe("any");

        sourceSelect.vm.$emit("update:modelValue", "remote");
        await flushPromises();

        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 0 },
            filtersOf({ source: "remote" }),
        );
        // Nothing from partners isn't a first visit.
        expect(wrapper.find(".get-started").exists()).toBe(false);
        expect(wrapper.find(".no-match").text()).toBe(
            "No image services come from there.",
        );

        sourceSelect.vm.$emit("update:modelValue", "any");
        await flushPromises();
        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 0 },
            filtersOf(),
        );
    });

    it("filters by status, from the first page", async () => {
        fetchServicesMock.mockResolvedValue(page([makeService()], 30));
        const { wrapper } = await mountLibrary();
        await wrapper.find(".p-paginator-next").trigger("click");
        await flushPromises();
        fetchServicesMock.mockResolvedValue(page([]));
        await openFilters(wrapper);

        const statusSelect = wrapper
            .findAllComponents(Select)
            .find((select) => select.props("inputId") === "library-status")!;
        expect(statusSelect.props("modelValue")).toBe("any");
        expect(
            (statusSelect.props("options") as { label: string }[]).map(
                (option) => option.label,
            ),
        ).toEqual([
            "Any status",
            "Draft",
            "Published, edits waiting",
            "Published, up to date",
            "Follows a partner",
        ]);

        statusSelect.vm.$emit("update:modelValue", "waiting");
        await flushPromises();

        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 0 },
            filtersOf({ status: "waiting" }),
        );
        // Nothing waiting isn't a first visit.
        expect(wrapper.find(".get-started").exists()).toBe(false);
        expect(wrapper.find(".no-match").text()).toBe(
            "No image services match these filters.",
        );

        statusSelect.vm.$emit("update:modelValue", "any");
        await flushPromises();
        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 0 },
            filtersOf(),
        );
    });

    it("leaves adding a partner's service to the New image service page", async () => {
        fetchServicesMock.mockResolvedValue(page([makeService()]));
        const { wrapper } = await mountLibrary();

        expect(wrapper.find(".page-intro button").exists()).toBe(false);
    });

    describe("before there are any services", () => {
        it("offers to add a partner's service", async () => {
            fetchServicesMock.mockResolvedValue(page([]));
            const { wrapper } = await mountLibrary();

            const partner = wrapper
                .findAll(".get-started a")
                .find((link) => link.text() === "Add a partner's service")!;
            // The New image service page, opened on its import tab.
            expect(partner.attributes("href")).toBe(
                "/plugins/arches-iiif/new?import",
            );
        });

        it("offers to create one with the local image server", async () => {
            fetchServicesMock.mockResolvedValue(page([]));

            const { wrapper } = await mountLibrary();

            const getStarted = wrapper.find(".get-started");
            expect(getStarted.find("h2").text()).toBe("No image services yet");
            expect(getStarted.find(".live").text()).toBe(
                "Local Cantaloupe ready",
            );
            expect(
                getStarted.find("a[href='/plugins/arches-iiif/new']").classes(),
            ).not.toContain("p-button-outlined");
            expect(wrapper.find(".library-filters").exists()).toBe(false);
        });

        it("prefers the default local server and ignores partners", async () => {
            fetchServicesMock.mockResolvedValue(page([]));
            fetchImageServersMock.mockResolvedValue([
                localServer({
                    id: "partner",
                    name: "Partner",
                    kind: "partner",
                }),
                localServer({ id: "a", name: "First", is_default: false }),
            ]);

            const { wrapper } = await mountLibrary();

            expect(wrapper.find(".get-started .live").text()).toBe(
                "First ready",
            );
        });

        it("says when no image server is set up", async () => {
            fetchServicesMock.mockResolvedValue(page([]));
            fetchImageServersMock.mockResolvedValue([]);

            const { wrapper } = await mountLibrary();

            const getStarted = wrapper.find(".get-started");
            expect(getStarted.text()).toContain("Needs an image server");
            const setUp = getStarted.find(".set-up");
            expect(setUp.text()).toBe("Set up an image server");
            expect(setUp.attributes("href")).toBe(
                "/plugins/arches-iiif/servers",
            );
            expect(getStarted.text()).toContain(
                "Step 1 of 2. Then create the service.",
            );
            expect(
                getStarted.find("a[href='/plugins/arches-iiif/new']").exists(),
            ).toBe(false);
            expect(getStarted.find(".admin-needed").exists()).toBe(false);
        });

        it("tells an editor that an administrator sets one up", async () => {
            fetchServicesMock.mockResolvedValue(page([]));
            fetchImageServersMock.mockResolvedValue([]);
            fetchSetupMock.mockResolvedValue(
                makeServerSetup({
                    can_add: false,
                    can_change: false,
                    can_delete: false,
                }),
            );

            const { wrapper } = await mountLibrary();

            const getStarted = wrapper.find(".get-started");
            expect(getStarted.find(".set-up").exists()).toBe(false);
            const note = getStarted.find(".admin-needed");
            expect(note.text()).toContain(
                "An administrator needs to set up an image server before anyone can upload images.",
            );
            expect(note.find("button").attributes("disabled")).toBeDefined();
            expect(note.find(".later-feature").text()).toContain(
                "Asking an administrator from here is coming in a later release.",
            );
        });

        it("treats setup it can't load as no permission", async () => {
            fetchServicesMock.mockResolvedValue(page([]));
            fetchImageServersMock.mockResolvedValue([]);
            fetchSetupMock.mockRejectedValue(new Error("offline"));

            const { wrapper } = await mountLibrary();

            expect(wrapper.find(".get-started .admin-needed").exists()).toBe(
                true,
            );
        });

        it("treats a failed server list as no server", async () => {
            fetchServicesMock.mockResolvedValue(page([]));
            fetchImageServersMock.mockRejectedValue(new Error("offline"));

            const { wrapper } = await mountLibrary();

            expect(wrapper.find(".get-started").text()).toContain(
                "Needs an image server",
            );
        });
    });

    it("searches after the user stops typing, from the first page", async () => {
        vi.useFakeTimers();
        fetchServicesMock.mockResolvedValue(page([makeService()], 30));
        const { wrapper } = await mountLibrary();
        await wrapper.find(".p-paginator-next").trigger("click");
        await flushPromises();
        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 24 },
            filtersOf(),
        );

        fetchServicesMock.mockResolvedValue(page([]));
        await wrapper.find("input[type='search']").setValue("ledg");
        await wrapper.find("input[type='search']").setValue("ledger ");
        vi.advanceTimersByTime(300);
        await flushPromises();

        expect(fetchServicesMock).toHaveBeenCalledTimes(3);
        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 0 },
            filtersOf({ search: "ledger" }),
        );
        expect(wrapper.find(".no-match").text()).toBe(
            "No image services match “ledger”.",
        );
        expect(wrapper.find(".get-started").exists()).toBe(false);
    });

    it("clears the search with its button", async () => {
        vi.useFakeTimers();
        fetchServicesMock.mockResolvedValue(page([makeService()]));
        const { wrapper } = await mountLibrary();
        const input = wrapper.find<HTMLInputElement>("input[type='search']");
        const focus = vi.spyOn(input.element, "focus");
        expect(wrapper.find(".clear-search").exists()).toBe(false);

        await input.setValue("ledger");
        vi.advanceTimersByTime(300);
        await flushPromises();
        await wrapper.find(".clear-search button").trigger("click");
        vi.advanceTimersByTime(300);
        await flushPromises();

        expect(input.element.value).toBe("");
        expect(focus).toHaveBeenCalled();
        expect(wrapper.find(".clear-search").exists()).toBe(false);
        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 24, offset: 0 },
            filtersOf(),
        );
    });

    it("pages through more services than fit on one page", async () => {
        fetchServicesMock.mockResolvedValue(page([makeService()], 30));

        const { wrapper } = await mountLibrary();
        await wrapper.find(".p-paginator-next").trigger("click");
        await flushPromises();

        expect(wrapper.text()).toContain("Showing 25–30 of 30 image services");
    });

    it("shows an error with a way to try again", async () => {
        fetchServicesMock.mockRejectedValueOnce(new Error("Server error"));
        fetchServicesMock.mockResolvedValueOnce(page([makeService()]));

        const { wrapper } = await mountLibrary();
        expect(wrapper.text()).toContain(
            "Image services could not be loaded: Server error",
        );
        expect(wrapper.find(".get-started").exists()).toBe(false);

        await wrapper.find(".error button").trigger("click");
        await flushPromises();

        expect(wrapper.find(".service-card").exists()).toBe(true);
    });

    it("switches to a list and remembers the choice", async () => {
        fetchServicesMock.mockResolvedValue(
            page([makeService({ updated_at: TODAY })]),
        );
        const { wrapper } = await mountLibrary();

        await chooseLayout(wrapper, "List");

        expect(wrapper.find(".service-card").exists()).toBe(false);
        const row = wrapper.find(".service-table tbody tr");
        expect(row.find("a").attributes("href")).toBe(
            "/plugins/arches-iiif/services/service-1",
        );
        expect(row.find(".summary").text()).toBe("Accounts, 1921–1924");
        expect(statusLine(row)).toBe("Draft · not published yet");
        expect(row.text()).toContain("Hosted here");
        expect(row.text()).toContain("Today");
        expect(localStorage.getItem("arches-iiif.library-layout")).toBe("list");

        const { wrapper: again } = await mountLibrary();
        expect(again.find(".service-table").exists()).toBe(true);

        await chooseLayout(again, "Gallery");
        expect(localStorage.getItem("arches-iiif.library-layout")).toBe(
            "gallery",
        );
    });

    it("shows a formatted summary as plain text", async () => {
        fetchServicesMock.mockResolvedValue(
            page([
                makeService({
                    summary: {
                        en: [
                            '<p>Accounts, <b>1921</b> <a href="https://e.org">and more</a></p>',
                        ],
                    },
                }),
            ]),
        );

        const { wrapper } = await mountLibrary();

        expect(wrapper.find(".summary").text()).toBe("Accounts, 1921 and more");
    });

    it("leaves out the summary and cover in the list when there are none", async () => {
        localStorage.setItem("arches-iiif.library-layout", "list");
        fetchServicesMock.mockResolvedValue(
            page([makeService({ summary: {}, cover_image_service_url: null })]),
        );

        const { wrapper } = await mountLibrary();

        expect(wrapper.find(".service-table .summary").exists()).toBe(false);
        expect(wrapper.find(".service-table img").exists()).toBe(false);
    });

    describe("deleting", () => {
        async function clickDelete(
            wrapper: Awaited<ReturnType<typeof mountApp>>["wrapper"],
            where: string,
        ): Promise<void> {
            await wrapper
                .find(`${where} .delete-service-button button`)
                .trigger("click");
            await flushPromises();
        }

        it("deletes a service after asking, then reloads", async () => {
            fetchServicesMock.mockResolvedValue(
                page([makeService({ published_version: 4 })]),
            );
            deleteServiceMock.mockResolvedValue();
            const { wrapper } = await mountApp();
            const callsBefore = fetchServicesMock.mock.calls.length;

            await clickDelete(wrapper, ".service-card");
            const dialog = bodyElement(".delete-service-dialog");
            expect(dialog.textContent).toContain("Delete “Ledger”?");
            expect(dialog.textContent).toContain(
                "Its 12 images, sections and other fields are deleted.",
            );
            expect(dialog.textContent).toContain("Version 4 is live");
            expect(dialog.textContent).toContain("This can't be undone.");
            bodyElement(".delete-service-dialog .confirm").click();
            await flushPromises();

            expect(deleteServiceMock).toHaveBeenCalledWith("service-1");
            expect(bodyElement(".p-toast").textContent).toContain(
                "Deleted “Ledger”",
            );
            // The list and the app bar's count both load again.
            expect(fetchServicesMock.mock.calls.length).toBe(callsBefore + 2);
            expect(
                wrapper.findComponent(DeleteServiceDialog).props("visible"),
            ).toBe(false);
        });

        it("says nothing is live for a draft", async () => {
            fetchServicesMock.mockResolvedValue(
                page([makeService({ image_count: 1 })]),
            );
            const { wrapper } = await mountApp();

            await clickDelete(wrapper, ".service-card");

            const text = bodyElement(".delete-service-dialog").textContent;
            expect(text).toContain("Its 1 image, sections");
            expect(text).not.toContain("is live");
        });

        it("does nothing when the deletion is cancelled", async () => {
            fetchServicesMock.mockResolvedValue(page([makeService()]));
            const { wrapper } = await mountApp();

            await clickDelete(wrapper, ".service-card");
            bodyElement(".delete-service-dialog .cancel").click();
            await flushPromises();
            await clickDelete(wrapper, ".service-card");
            bodyElement(
                ".delete-service-dialog .p-dialog-close-button",
            ).click();
            await flushPromises();

            expect(deleteServiceMock).not.toHaveBeenCalled();
            expect(
                wrapper.findComponent(DeleteServiceDialog).props("visible"),
            ).toBe(false);
        });

        it("can't delete a service whose images have annotations", async () => {
            fetchServicesMock.mockResolvedValue(
                page([
                    makeService({
                        annotations: { image_count: 2, resource_count: 1 },
                    }),
                ]),
            );
            const { wrapper } = await mountApp();

            expect(
                wrapper
                    .find(".service-card .delete-service-button button")
                    .attributes("disabled"),
            ).toBeDefined();
        });

        it("says why a service wasn't deleted", async () => {
            localStorage.setItem("arches-iiif.library-layout", "list");
            fetchServicesMock.mockResolvedValue(page([makeService()]));
            deleteServiceMock.mockRejectedValueOnce(
                new ApiError(409, "Its images have annotations."),
            );
            deleteServiceMock.mockRejectedValueOnce("offline");
            const { wrapper } = await mountApp();

            for (const reason of ["Its images have annotations.", "offline"]) {
                await clickDelete(wrapper, ".service-table");
                bodyElement(".delete-service-dialog .confirm").click();
                await flushPromises();

                const toast = bodyElement(".p-toast").textContent;
                expect(toast).toContain("“Ledger” wasn't deleted");
                expect(toast).toContain(reason);
            }
        });
    });

    describe("large libraries", () => {
        it("starts from what the address asks for", async () => {
            fetchServicesMock.mockResolvedValue(page([makeService()], 60));

            const { wrapper } = await mountLibrary(
                "/plugins/arches-iiif?search=ledger&status=draft&server=local&edited=week&order=title&page=2&view=list",
            );

            expect(fetchServicesMock).toHaveBeenLastCalledWith(
                { limit: 24, offset: 24 },
                filtersOf({
                    search: "ledger",
                    status: "draft",
                    server: "local",
                    editedSince: expect.any(String),
                    order: "title",
                }),
            );
            expect(
                wrapper.find<HTMLInputElement>("input[type='search']").element
                    .value,
            ).toBe("ledger");
            expect(select(wrapper, "library-order").props("modelValue")).toBe(
                "title",
            );
            expect(wrapper.find(".service-table").exists()).toBe(true);
        });

        it("keeps what it shows in the address, for links back to it", async () => {
            fetchServicesMock.mockResolvedValue(page([makeService()], 60));
            const { wrapper, router } = await mountLibrary();
            expect(router.currentRoute.value.query).toEqual({});

            select(wrapper, "library-order").vm.$emit(
                "update:modelValue",
                "title-desc",
            );
            await flushPromises();
            await wrapper.find(".p-paginator-next").trigger("click");
            await flushPromises();

            const query = { order: "title-desc", page: "2" };
            expect(router.currentRoute.value.query).toEqual(query);
            expect(libraryLocation()).toEqual({ name: "library", query });
        });

        it("sorts from the first page", async () => {
            fetchServicesMock.mockResolvedValue(page([makeService()], 60));
            const { wrapper } = await mountLibrary(
                "/plugins/arches-iiif?page=2",
            );
            expect(optionLabels(wrapper, "library-order")).toEqual([
                "Recently edited",
                "Title A to Z",
                "Title Z to A",
                "Newest first",
                "Oldest first",
                "Most images",
            ]);

            select(wrapper, "library-order").vm.$emit(
                "update:modelValue",
                "images",
            );
            await flushPromises();

            expect(fetchServicesMock).toHaveBeenLastCalledWith(
                { limit: 24, offset: 0 },
                filtersOf({ order: "images" }),
            );
        });

        it("filters by image server and by when they were edited", async () => {
            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(new Date(2027, 0, 15, 14, 30));
            fetchServicesMock.mockResolvedValue(page([makeService()]));
            const { wrapper } = await mountLibrary();
            await openFilters(wrapper);
            expect(optionLabels(wrapper, "library-server")).toEqual([
                "Any server",
                "Local Cantaloupe",
            ]);
            expect(optionLabels(wrapper, "library-edited")).toEqual([
                "Any time",
                "Today",
                "Past 7 days",
                "Past 30 days",
                "Past 12 months",
            ]);

            select(wrapper, "library-server").vm.$emit(
                "update:modelValue",
                "local",
            );
            select(wrapper, "library-edited").vm.$emit(
                "update:modelValue",
                "day",
            );
            await flushPromises();

            expect(fetchServicesMock).toHaveBeenLastCalledWith(
                { limit: 24, offset: 0 },
                filtersOf({
                    server: "local",
                    editedSince: new Date(2027, 0, 15).toISOString(),
                }),
            );

            select(wrapper, "library-server").vm.$emit(
                "update:modelValue",
                "any",
            );
            select(wrapper, "library-edited").vm.$emit(
                "update:modelValue",
                "any",
            );
            await flushPromises();
            expect(fetchServicesMock).toHaveBeenLastCalledWith(
                { limit: 24, offset: 0 },
                filtersOf(),
            );
        });

        it("offers only any server when the servers can't be loaded", async () => {
            fetchImageServersMock.mockRejectedValue(new Error("offline"));
            fetchServicesMock.mockResolvedValue(page([makeService()]));

            const { wrapper } = await mountLibrary();
            await openFilters(wrapper);

            expect(optionLabels(wrapper, "library-server")).toEqual([
                "Any server",
            ]);
        });

        it("clears every filter, keeping the order", async () => {
            vi.useFakeTimers();
            fetchServicesMock.mockResolvedValue(page([]));
            const { wrapper } = await mountLibrary(
                "/plugins/arches-iiif?search=ledger&source=remote&status=draft&server=local&edited=year&order=title",
            );

            await wrapper.find(".clear-filters").trigger("click");
            vi.advanceTimersByTime(300);
            await flushPromises();

            expect(fetchServicesMock).toHaveBeenLastCalledWith(
                { limit: 24, offset: 0 },
                filtersOf({ order: "title" }),
            );
            expect(wrapper.find(".clear-filters").exists()).toBe(false);
        });

        it("says nothing matches the filters, beyond the source", async () => {
            fetchServicesMock.mockResolvedValue(page([]));

            const { wrapper } = await mountLibrary(
                "/plugins/arches-iiif?edited=day",
            );

            expect(wrapper.find(".no-match").text()).toBe(
                "No image services match these filters.",
            );
        });

        it("shows the last page for a page past the end", async () => {
            fetchServicesMock.mockResolvedValue(page([makeService()], 30));

            const { router } = await mountLibrary(
                "/plugins/arches-iiif?page=9",
            );

            expect(fetchServicesMock).toHaveBeenLastCalledWith(
                { limit: 24, offset: 24 },
                filtersOf(),
            );
            expect(router.currentRoute.value.query).toEqual({ page: "2" });
        });
    });
});
