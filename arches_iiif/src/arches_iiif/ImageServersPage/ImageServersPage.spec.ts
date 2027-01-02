import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Select from "openvue/select";

import IiifApp from "@/arches_iiif/IiifApp.vue";
import AddServerDialog from "@/arches_iiif/ImageServersPage/components/AddServerDialog.vue";
import {
    ApiError,
    checkImageServer,
    createImageServer,
    deleteImageServer,
    fetchImageServerSetup,
    fetchImageServers,
    fetchServerServices,
    fetchServices,
    testImageServer,
    updateImageServer,
} from "@/arches_iiif/api.ts";
import {
    makeImageServer,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type {
    ImageServer,
    ImageServerService,
    Page,
    ImageServerSetup,
    ServerCheck,
    ServerCheckResult,
    SuggestedServer,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServices: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchImageServerSetup: vi.fn(),
    fetchServerServices: vi.fn(),
    testImageServer: vi.fn(),
    checkImageServer: vi.fn(),
    createImageServer: vi.fn(),
    updateImageServer: vi.fn(),
    deleteImageServer: vi.fn(),
}));

const fetchServicesMock = vi.mocked(fetchServices);
const fetchServersMock = vi.mocked(fetchImageServers);
const fetchSetupMock = vi.mocked(fetchImageServerSetup);
const fetchUsedMock = vi.mocked(fetchServerServices);
const testMock = vi.mocked(testImageServer);
const checkMock = vi.mocked(checkImageServer);
const createMock = vi.mocked(createImageServer);
const updateMock = vi.mocked(updateImageServer);
const deleteMock = vi.mocked(deleteImageServer);

const PAGE = "/plugins/arches-iiif/servers";

const PASSED: ServerCheck[] = [
    { code: "reachable", level: "passed", ms: 21 },
    { code: "image_api", level: "passed", version: "3", compliance: "2" },
    { code: "no_login", level: "passed" },
    { code: "folder_writable", level: "passed" },
];

const ADMIN: ImageServerSetup = {
    can_add: true,
    can_change: true,
    can_delete: true,
    suggested: null,
};

const SUGGESTED: SuggestedServer = {
    name: "Local Cantaloupe",
    kind: "local",
    base_url: "http://localhost:3000/iiifserver/iiif/3/",
    internal_url: "http://localhost:8182/iiif/3/",
    upload_directory: "/srv/uploadedfiles",
    api_version: "3",
    is_arches_default: true,
};

const EDITOR: ImageServerSetup = {
    can_add: false,
    can_change: false,
    can_delete: false,
    suggested: null,
};

function localServer(overrides: Partial<ImageServer> = {}): ImageServer {
    return makeImageServer({
        id: "local",
        name: "Local Cantaloupe",
        upload_directory: "/srv/images",
        is_default: true,
        service_count: 1,
        image_count: 30,
        ...overrides,
    });
}

function partnerServer(overrides: Partial<ImageServer> = {}): ImageServer {
    return makeImageServer({
        id: "partner",
        name: "Museum images",
        kind: "partner",
        base_url: "https://images.museum.example/iiif/3/",
        owner: "The Museum",
        contact: "images@museum.example",
        ...overrides,
    });
}

// What a test of the server finds: it passes, unless checks are given.
function tested(server: ImageServer, checks = PASSED): ImageServer {
    return {
        ...server,
        last_check: checks,
        last_checked_at: "2026-12-30T10:00:00Z",
        status: checks.some((check) => check.level === "problem")
            ? "offline"
            : "online",
    };
}

function checked(
    overrides: Partial<ServerCheckResult> = {},
): ServerCheckResult {
    return {
        base_url: "https://images.partner.example/iiif/3/",
        sample_image: "https://images.partner.example/iiif/3/ship.jpg",
        api_version: "3",
        checks: [
            { code: "reachable", level: "passed", ms: 8 },
            { code: "cors_allowed", level: "passed" },
        ],
        can_add: true,
        ...overrides,
    };
}

let current: ImageServer[] = [];

function serveServers(servers: ImageServer[]): void {
    current = servers;
    fetchServersMock.mockImplementation(async () => current);
    testMock.mockImplementation(async (serverId) =>
        tested(current.find((server) => server.id === serverId)!),
    );
}

async function mountServers(path = PAGE) {
    const mounted = await mountPage(IiifApp, { path });
    await flushPromises();
    return mounted;
}

function cardTexts(wrapper: VueWrapper): string[] {
    return wrapper.findAll(".server-card").map((card) => card.text());
}

function details(wrapper: VueWrapper) {
    return wrapper.find(".server-details");
}

function fieldInput(wrapper: VueWrapper, label: string) {
    return details(wrapper)
        .findAll(".field")
        .find((field) => field.find("span").text() === label)!
        .find("input");
}

function detailsButton(wrapper: VueWrapper, label: string) {
    return details(wrapper)
        .findAll("button")
        .find((button) => button.text() === label)!;
}

function toastText(): string {
    return [...document.body.querySelectorAll(".p-toast-message")]
        .map((toast) => toast.textContent ?? "")
        .join(" | ");
}

function dialog(): Element {
    return [...document.body.querySelectorAll(".p-dialog")].at(-1)!;
}

function dialogButton(label: string): HTMLButtonElement {
    return [...dialog().querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent?.trim() === label,
    )!;
}

function dialogField(label: string): HTMLInputElement {
    const field = [...dialog().querySelectorAll(".field")].find(
        (candidate) =>
            candidate.querySelector("span")?.textContent?.trim() === label,
    )!;
    return field.querySelector("input")!;
}

async function type(input: HTMLInputElement, value: string): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event("input"));
    await flushPromises();
}

async function openAdd(wrapper: VueWrapper): Promise<void> {
    await wrapper
        .findAll(".page-intro button")
        .find((button) => button.text() === "Add image server")!
        .trigger("click");
    await flushPromises();
}

async function checkAddress(url: string): Promise<void> {
    await type(
        dialog().querySelector<HTMLInputElement>(".url-row input")!,
        url,
    );
    dialogButton("Check").click();
    await flushPromises();
}

// The services using the shown server, as the API filters, orders and
// pages them: untitled last when ordered by title.
let usedRows: ImageServerService[] = [];

function serveUsed(rows: ImageServerService[]): void {
    usedRows = rows;
}

function usedRow(
    id: string,
    title: string,
    imageCount: number,
    createdAt: string,
): ImageServerService {
    return {
        id,
        label: title ? { en: [title] } : {},
        image_count: imageCount,
        created_at: createdAt,
    };
}

function usedPage(
    page: { limit?: number; offset?: number } = {},
    search = "",
    order = "title",
): Page<ImageServerService> {
    const titleOf = (row: ImageServerService): string =>
        (row.label.en ?? [""])[0].toLowerCase();
    const byTitle = (first: ImageServerService, second: ImageServerService) =>
        Number(titleOf(first) === "") - Number(titleOf(second) === "") ||
        (order === "title-desc" ? -1 : 1) *
            titleOf(first).localeCompare(titleOf(second));
    const byAge = (first: ImageServerService, second: ImageServerService) =>
        (order === "newest" ? -1 : 1) *
        first.created_at.localeCompare(second.created_at);
    const matching = usedRows
        .filter((row) => titleOf(row).includes(search.toLowerCase()))
        .sort(order.startsWith("title") ? byTitle : byAge);
    const offset = page.offset ?? 0;
    return {
        count: matching.length,
        next: null,
        previous: null,
        results: matching.slice(offset, offset + (page.limit ?? 25)),
    };
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
    fetchServicesMock.mockResolvedValue(pageOf([]));
    fetchSetupMock.mockResolvedValue(ADMIN);
    serveUsed([]);
    fetchUsedMock.mockImplementation(async (_serverId, page, search, order) =>
        usedPage(page, search, order),
    );
    serveServers([localServer(), partnerServer()]);
});

describe("ImageServersPage", () => {
    describe("the list", () => {
        it("groups the servers and tests each one on a visit", async () => {
            const { wrapper } = await mountServers();

            expect(testMock).toHaveBeenCalledWith("local");
            expect(testMock).toHaveBeenCalledWith("partner");
            expect(
                wrapper.findAll(".server-group h2").map((h) => h.text()),
            ).toEqual(["Managed by this Arches", "Partners · read only"]);
            expect(cardTexts(wrapper)).toEqual([
                "Local Cantaloupe●Onlinehttp://localhost:8182/iiif/3/Image API 3·1 serviceDefault",
                "Museum images●Onlinehttps://images.museum.example/iiif/3/Image API 3·0 services",
            ]);
            // The app bar counts again once the tests are in.
            expect(wrapper.find(".app-bar .pill .warn").exists()).toBe(false);
            expect(fetchServersMock.mock.calls.length).toBeGreaterThan(2);
        });

        it("shows a server as checking while it is tested", async () => {
            let finish: (server: ImageServer) => void = () => {};
            serveServers([localServer({ status: "unknown" })]);
            testMock.mockImplementation(
                () =>
                    new Promise((resolve) => {
                        finish = resolve;
                    }),
            );

            const { wrapper } = await mountServers();

            expect(wrapper.find(".server-card .status").text()).toBe(
                "●Checking…",
            );
            expect(wrapper.find(".server-card .status").classes()).toContain(
                "checking",
            );
            finish(
                tested(localServer(), [
                    {
                        code: "unreachable",
                        level: "problem",
                        reason: "no_answer",
                    },
                ]),
            );
            await flushPromises();
            expect(wrapper.find(".server-card .status").text()).toBe(
                "●Not reachable",
            );
        });

        it("keeps a server's status when its test can't run", async () => {
            serveServers([localServer({ status: "unknown" })]);
            testMock.mockRejectedValue(new Error("offline"));

            const { wrapper } = await mountServers();

            expect(wrapper.find(".server-card .status").text()).toBe(
                "●Not tested",
            );
            expect(details(wrapper).text()).toContain("Not tested yet.");
        });

        it("says when a group is empty", async () => {
            serveServers([partnerServer()]);

            const { wrapper } = await mountServers();

            expect(wrapper.find(".server-group .muted").text()).toBe(
                "No servers yet. Uploading images needs one.",
            );
        });

        it("offers to try again when the servers can't be loaded", async () => {
            fetchServersMock.mockRejectedValue("offline");

            const { wrapper } = await mountServers();

            const error = wrapper.find(".image-servers-page .error");
            expect(error.text()).toContain(
                "Image servers could not be loaded: offline",
            );
            serveServers(current);
            await error.find("button").trigger("click");
            await flushPromises();
            expect(cardTexts(wrapper)).toHaveLength(2);
        });

        it("shows the server the address names, else the first", async () => {
            const { wrapper, router } = await mountServers(`${PAGE}/partner`);

            expect(details(wrapper).find("h2").text()).toBe("Museum images");
            const cards = wrapper.findAll(".server-card");
            expect(cards[1].classes()).toContain("selected");
            expect(cards[1].attributes("aria-current")).toBe("true");
            expect(cards[0].attributes("aria-current")).toBeUndefined();

            await router.push(`${PAGE}/missing`);
            await flushPromises();
            expect(details(wrapper).find("h2").text()).toBe("Local Cantaloupe");
        });
    });

    describe("a server Arches manages", () => {
        it("shows its checks, tags, capabilities and services", async () => {
            serveUsed([
                usedRow("s1", "Landscapes", 30, "2026-10-01T10:00:00Z"),
                usedRow("s2", "", 0, "2026-12-01T10:00:00Z"),
                usedRow("s3", "Ships", 1, "2026-11-01T10:00:00Z"),
            ]);
            serveServers([localServer({ service_count: 3 })]);

            const { wrapper } = await mountServers();

            const card = details(wrapper);
            expect(
                card.findAll(".server-tag").map((tag) => tag.text()),
            ).toEqual(["Managed by Arches", "Default for new services"]);
            expect(card.find(".partner-note").exists()).toBe(false);
            expect(
                card.findAll(".check-text").map((check) => check.text()),
            ).toEqual([
                "Reachable · info.json in 21 ms",
                "Image API 3, compliance level 2",
                "No login needed",
                "Arches can write to its image folder",
            ]);
            expect(
                card.findAll(".capabilities li").map((item) => item.text()),
            ).toEqual([
                "✓Serve images",
                "✓Upload new images",
                "–Delete: Arches leaves image files in place",
            ]);
            expect(card.text()).toContain("Used by 3 services");
            expect(
                card.findAll(".used-list li").map((item) => item.text()),
            ).toEqual([
                "Landscapes30 images here",
                "Ships1 image here",
                "Untitled image serviceSet as its server",
            ]);
            expect(card.find(".used-list a").attributes("href")).toBe(
                "/plugins/arches-iiif/services/s1",
            );
            expect(fieldInput(wrapper, "Public URL").element.value).toBe(
                "http://localhost:8182/iiif/3/",
            );
        });

        describe("its services list", () => {
            function usedNames(wrapper: VueWrapper): string[] {
                return details(wrapper)
                    .findAll(".used-list a")
                    .map((link) => link.text());
            }

            async function mountWithServices() {
                serveUsed([
                    usedRow("s1", "Landscapes", 3, "2026-10-01T10:00:00Z"),
                    usedRow("s2", "Harbour", 2, "2026-12-01T10:00:00Z"),
                    usedRow("s3", "Ships", 1, "2026-11-01T10:00:00Z"),
                ]);
                serveServers([
                    localServer({ service_count: 3 }),
                    partnerServer(),
                ]);
                return mountServers(`${PAGE}/local`);
            }

            function orderSelect(wrapper: VueWrapper) {
                return wrapper
                    .findAllComponents(Select)
                    .find(
                        (select) =>
                            select.props("inputId") === "server-used-order",
                    )!;
            }

            it("orders them A to Z, Z to A, newest or oldest first", async () => {
                const { wrapper } = await mountWithServices();
                expect(usedNames(wrapper)).toEqual([
                    "Harbour",
                    "Landscapes",
                    "Ships",
                ]);
                expect(
                    (
                        orderSelect(wrapper).props("options") as {
                            label: string;
                        }[]
                    ).map((option) => option.label),
                ).toEqual(["A to Z", "Z to A", "Newest first", "Oldest first"]);

                const orders: [string, string[]][] = [
                    ["title-desc", ["Ships", "Landscapes", "Harbour"]],
                    ["newest", ["Harbour", "Ships", "Landscapes"]],
                    ["oldest", ["Landscapes", "Ships", "Harbour"]],
                ];
                for (const [order, names] of orders) {
                    orderSelect(wrapper).vm.$emit("update:modelValue", order);
                    await flushPromises();
                    expect(usedNames(wrapper)).toEqual(names);
                }
            });

            it("filters them by name once typing pauses", async () => {
                const { wrapper } = await mountWithServices();
                vi.useFakeTimers();
                const filter = wrapper.find("#server-used-filter");

                await filter.setValue("  SH ");
                expect(usedNames(wrapper)).toHaveLength(3);
                await vi.advanceTimersByTimeAsync(300);
                expect(fetchUsedMock).toHaveBeenLastCalledWith(
                    "local",
                    { limit: 25, offset: 0 },
                    "SH",
                    "title",
                );
                expect(usedNames(wrapper)).toEqual(["Ships"]);

                await filter.setValue("nothing");
                await vi.advanceTimersByTimeAsync(300);
                expect(details(wrapper).find(".no-match").text()).toBe(
                    "No services match “nothing”.",
                );
                expect(details(wrapper).find(".used-list").exists()).toBe(
                    false,
                );
            });

            it("clears the filter with its button, back in the input", async () => {
                const { wrapper } = await mountWithServices();
                const filter = wrapper.find<HTMLInputElement>(
                    "#server-used-filter",
                );
                expect(wrapper.find(".clear-filter").exists()).toBe(false);

                vi.useFakeTimers();
                await filter.setValue("ships");
                await vi.advanceTimersByTimeAsync(300);
                expect(usedNames(wrapper)).toEqual(["Ships"]);
                await wrapper.find(".clear-filter button").trigger("click");
                await flushPromises();

                expect(filter.element.value).toBe("");
                expect(document.activeElement).toBe(filter.element);
                expect(wrapper.find(".clear-filter").exists()).toBe(false);
                expect(usedNames(wrapper)).toHaveLength(3);
            });

            it("starts the filter again for another server", async () => {
                const { wrapper, router } = await mountWithServices();
                await wrapper.find("#server-used-filter").setValue("ships");

                await router.push(`${PAGE}/partner`);
                await flushPromises();
                await router.push(`${PAGE}/local`);
                await flushPromises();

                expect(
                    wrapper.find<HTMLInputElement>("#server-used-filter")
                        .element.value,
                ).toBe("");
            });

            it("shows more of them, 25 at a time", async () => {
                serveUsed(
                    Array.from({ length: 30 }, (_, index) =>
                        usedRow(
                            `s${index}`,
                            `Service ${String(index).padStart(2, "0")}`,
                            1,
                            "2026-10-01T10:00:00Z",
                        ),
                    ),
                );
                serveServers([localServer({ service_count: 30 })]);
                const { wrapper } = await mountServers();
                expect(usedNames(wrapper)).toHaveLength(25);
                expect(details(wrapper).find(".used-more").text()).toContain(
                    "Showing 25 of 30",
                );

                await details(wrapper)
                    .find(".used-more button")
                    .trigger("click");
                await flushPromises();

                expect(fetchUsedMock).toHaveBeenLastCalledWith(
                    "local",
                    { limit: 25, offset: 25 },
                    "",
                    "title",
                );
                expect(usedNames(wrapper)).toHaveLength(30);
                expect(usedNames(wrapper)[29]).toBe("Service 29");
                expect(details(wrapper).find(".used-more").exists()).toBe(
                    false,
                );
            });

            it("keeps what it has when more can't be loaded", async () => {
                serveUsed(
                    Array.from({ length: 30 }, (_, index) =>
                        usedRow(
                            `s${index}`,
                            `S${index}`,
                            1,
                            "2026-10-01T10:00:00Z",
                        ),
                    ),
                );
                serveServers([localServer({ service_count: 30 })]);
                const { wrapper } = await mountServers();
                fetchUsedMock.mockRejectedValueOnce(new Error("offline"));

                await details(wrapper)
                    .find(".used-more button")
                    .trigger("click");
                await flushPromises();

                expect(usedNames(wrapper)).toHaveLength(25);
                expect(details(wrapper).find(".used-more").exists()).toBe(true);
            });

            it("has no filter or order for a single service", async () => {
                serveUsed([
                    usedRow("s1", "Landscapes", 3, "2026-10-01T10:00:00Z"),
                ]);
                serveServers([localServer({ service_count: 1 })]);

                const { wrapper } = await mountServers();

                expect(wrapper.find("#server-used-filter").exists()).toBe(
                    false,
                );
                expect(usedNames(wrapper)).toEqual(["Landscapes"]);
            });
        });

        it("says when it takes no uploads or no service uses it", async () => {
            serveServers([
                localServer({
                    upload_directory: "",
                    is_default: false,
                    service_count: 0,
                }),
            ]);

            const { wrapper } = await mountServers();

            const card = details(wrapper);
            expect(card.findAll(".server-tag")).toHaveLength(1);
            expect(card.text()).toContain("Upload: no image folder set");
            expect(card.text()).toContain("Used by no services");
            expect(card.text()).toContain("No services use this server yet.");
            expect(
                detailsButton(wrapper, "Remove").attributes("disabled"),
            ).toBeUndefined();
        });

        it("lists no services when they can't be loaded", async () => {
            fetchUsedMock.mockRejectedValue(new Error("offline"));

            const { wrapper } = await mountServers();

            expect(details(wrapper).find(".used-list").exists()).toBe(true);
            expect(details(wrapper).findAll(".used-list li")).toHaveLength(0);
        });

        it("ignores the services of a server no longer shown", async () => {
            let finishLocal: (
                page: Page<ImageServerService>,
            ) => void = () => {};
            fetchUsedMock.mockImplementation((serverId) =>
                serverId === "local"
                    ? new Promise((resolve) => {
                          finishLocal = resolve;
                      })
                    : Promise.resolve(usedPage()),
            );
            const { wrapper, router } = await mountServers(`${PAGE}/local`);

            await router.push(`${PAGE}/partner`);
            await flushPromises();
            finishLocal({
                count: 1,
                next: null,
                previous: null,
                results: [
                    usedRow("s1", "Landscapes", 3, "2026-10-01T10:00:00Z"),
                ],
            });
            await flushPromises();

            expect(details(wrapper).text()).not.toContain("Landscapes");
        });

        it("checks the internal URL when it has one", async () => {
            serveServers([
                localServer({ internal_url: "http://cantaloupe:8182/iiif/3/" }),
            ]);
            testMock.mockResolvedValue(
                tested(
                    localServer({
                        internal_url: "http://cantaloupe:8182/iiif/3/",
                    }),
                    [
                        {
                            code: "unreachable",
                            level: "problem",
                            reason: "no_answer",
                        },
                    ],
                ),
            );

            const { wrapper } = await mountServers();

            expect(details(wrapper).find(".check-text").text()).toBe(
                "No answer from http://cantaloupe:8182/iiif/3/",
            );
        });
    });

    describe("a partner's server", () => {
        it("is read only, with later features shown disabled", async () => {
            const { wrapper } = await mountServers(`${PAGE}/partner`);

            const card = details(wrapper);
            expect(
                card.findAll(".server-tag").map((tag) => tag.text()),
            ).toEqual(["Partner", "Read only"]);
            expect(card.find(".partner-note").text()).toBe(
                "Hosted by The Museum. Arches only reads from this server: it never uploads, changes or deletes images here. To change an image, contact images@museum.example.",
            );
            expect(
                card.findAll(".capabilities li").map((item) => item.text()),
            ).toEqual([
                "✓Serve images",
                "–Upload: not allowed",
                "–Delete: not allowed",
            ]);
            expect(fieldInput(wrapper, "Name in Arches").element.value).toBe(
                "Museum images",
            );
            expect(fieldInput(wrapper, "Owner").element.value).toBe(
                "The Museum",
            );
            expect(fieldInput(wrapper, "Contact").element.value).toBe(
                "images@museum.example",
            );
            expect(fieldInput(wrapper, "Base URL").element.value).toBe(
                "https://images.museum.example/iiif/3/",
            );
            const later = card.findAll(".later-feature");
            expect(later.map((feature) => feature.text())).toEqual([
                "Signing in to a partner's server is coming in a later release.",
                "Checking servers on a schedule is coming in a later release. Until then, use Test connection.",
            ]);
            for (const feature of later) {
                expect(
                    feature.find("input").attributes("disabled"),
                ).toBeDefined();
            }
        });

        it("leaves out an owner and contact it doesn't have", async () => {
            serveServers([partnerServer({ owner: "", contact: "" })]);

            const { wrapper } = await mountServers();

            expect(details(wrapper).find(".partner-note").text()).toBe(
                "Arches only reads from this server: it never uploads, changes or deletes images here.",
            );
        });
    });

    describe("testing a connection", () => {
        it("says when every check passed", async () => {
            const { wrapper } = await mountServers();
            const calls = testMock.mock.calls.length;

            await detailsButton(wrapper, "Test connection").trigger("click");
            await flushPromises();

            expect(testMock).toHaveBeenCalledTimes(calls + 1);
            expect(details(wrapper).find(".test-message").text()).toBe(
                "All checks passed just now",
            );
        });

        it("counts the checks that need attention", async () => {
            const { wrapper } = await mountServers();
            testMock.mockResolvedValueOnce(
                tested(localServer(), [
                    { code: "reachable", level: "passed", ms: 4 },
                    { code: "login_needed", level: "warning" },
                ]),
            );

            await detailsButton(wrapper, "Test connection").trigger("click");
            await flushPromises();
            expect(details(wrapper).find(".test-message").text()).toBe(
                "1 check needs attention",
            );

            testMock.mockResolvedValueOnce(
                tested(localServer(), [
                    { code: "login_needed", level: "warning" },
                    { code: "folder_missing", level: "problem" },
                ]),
            );
            await detailsButton(wrapper, "Test connection").trigger("click");
            await flushPromises();
            expect(details(wrapper).find(".test-message").text()).toBe(
                "2 checks need attention",
            );
        });

        it("keeps edits not saved yet and forgets the message on another server", async () => {
            const { wrapper, router } = await mountServers();
            await fieldInput(wrapper, "Name").setValue("Renamed");

            await detailsButton(wrapper, "Test connection").trigger("click");
            await flushPromises();
            expect(fieldInput(wrapper, "Name").element.value).toBe("Renamed");

            await router.push(`${PAGE}/partner`);
            await flushPromises();
            expect(details(wrapper).find(".test-message").text()).toBe("");
            expect(fieldInput(wrapper, "Name in Arches").element.value).toBe(
                "Museum images",
            );
        });
    });

    describe("saving", () => {
        it("sends only what changed", async () => {
            const { wrapper } = await mountServers();
            const save = detailsButton(wrapper, "Save");
            expect(save.attributes("disabled")).toBeDefined();
            updateMock.mockImplementation(async (serverId, changes) => {
                current = current.map((server) =>
                    server.id === serverId ? { ...server, ...changes } : server,
                );
                return current[0];
            });

            await fieldInput(wrapper, "Name").setValue(" Renamed ");
            await fieldInput(wrapper, "Internal URL").setValue(
                "http://cantaloupe:8182/iiif/3/",
            );
            await fieldInput(wrapper, "Public URL").setValue(
                "https://images.example.org/iiif/3/",
            );
            await fieldInput(wrapper, "Images are stored in").setValue(
                "/srv/new",
            );
            details(wrapper)
                .findComponent(Select)
                .vm.$emit("update:modelValue", "2");
            await flushPromises();
            await detailsButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("local", {
                name: "Renamed",
                internal_url: "http://cantaloupe:8182/iiif/3/",
                base_url: "https://images.example.org/iiif/3/",
                upload_directory: "/srv/new",
                api_version: "2",
            });
            expect(toastText()).toContain("Saved “Renamed”");
            expect(details(wrapper).find("h2").text()).toBe("Renamed");
            expect(
                detailsButton(wrapper, "Save").attributes("disabled"),
            ).toBeDefined();
        });

        it("names the server when the name didn't change", async () => {
            const { wrapper } = await mountServers();
            updateMock.mockResolvedValue(localServer());

            await wrapper
                .find(".server-details #server-default")
                .setValue(false);
            await detailsButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("local", {
                is_default: false,
            });
            expect(toastText()).toContain("Saved “Local Cantaloupe”");
        });

        it("shows the API's messages next to the fields", async () => {
            const { wrapper } = await mountServers();
            updateMock.mockRejectedValue(
                new ApiError(400, "Invalid", {
                    name: ["Enter a name."],
                    base_url: ["Enter a URL.", "Use https."],
                    internal_url: ["Enter a URL."],
                    upload_directory: ["No such folder."],
                }),
            );

            await fieldInput(wrapper, "Name").setValue("x");
            await detailsButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(
                details(wrapper)
                    .findAll(".field .error")
                    .map((error) => error.text()),
            ).toEqual([
                "Enter a name.",
                "Enter a URL.",
                "Enter a URL. Use https.",
                "No such folder.",
            ]);
            expect(toastText()).toBe("");
        });

        it("says when a save fails", async () => {
            const { wrapper } = await mountServers();
            updateMock.mockRejectedValue(new Error("Conflict"));

            await fieldInput(wrapper, "Name").setValue("x");
            await detailsButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(toastText()).toContain("“Local Cantaloupe” wasn't saved");
            expect(toastText()).toContain("Conflict");
        });

        it("saves a partner's owner and contact", async () => {
            const { wrapper } = await mountServers(`${PAGE}/partner`);
            updateMock.mockResolvedValue(partnerServer());

            await fieldInput(wrapper, "Owner").setValue("Another museum");
            await fieldInput(wrapper, "Contact").setValue("");
            await detailsButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("partner", {
                owner: "Another museum",
                contact: "",
            });
        });
    });

    describe("removing", () => {
        it("asks first, then removes the server", async () => {
            serveServers([localServer({ service_count: 0 }), partnerServer()]);
            deleteMock.mockResolvedValue();
            const { wrapper, router } = await mountServers(`${PAGE}/local`);

            await detailsButton(wrapper, "Remove").trigger("click");
            await flushPromises();
            expect(
                document.body.querySelector(".p-confirmdialog")!.textContent,
            ).toContain(
                "“Local Cantaloupe” will be removed from Arches. Its images stay on the server.",
            );
            document.body
                .querySelector<HTMLButtonElement>(
                    ".p-confirmdialog-accept-button",
                )!
                .click();
            await flushPromises();

            expect(deleteMock).toHaveBeenCalledWith("local");
            expect(toastText()).toContain("Removed “Local Cantaloupe”");
            expect(router.currentRoute.value.path).toBe(PAGE);
            expect(cardTexts(wrapper)).toHaveLength(1);
        });

        it("says when a server can't be removed", async () => {
            const { wrapper } = await mountServers(`${PAGE}/partner`);
            deleteMock.mockRejectedValue(
                new Error(
                    "Move its services to another server before removing it.",
                ),
            );

            await detailsButton(wrapper, "Remove").trigger("click");
            await flushPromises();
            document.body
                .querySelector<HTMLButtonElement>(
                    ".p-confirmdialog-accept-button",
                )!
                .click();
            await flushPromises();

            expect(toastText()).toContain("“Museum images” wasn't removed");
            expect(cardTexts(wrapper)).toHaveLength(2);
        });

        it("isn't offered while services use the server", async () => {
            const { wrapper } = await mountServers();

            const remove = detailsButton(wrapper, "Remove");
            expect(remove.attributes("disabled")).toBeDefined();
            expect(remove.element.parentElement!.getAttribute("title")).toBe(
                "Move its services to another server first",
            );
        });

        it("explains the button when it is offered", async () => {
            const { wrapper } = await mountServers(`${PAGE}/partner`);

            expect(
                detailsButton(
                    wrapper,
                    "Remove",
                ).element.parentElement!.getAttribute("title"),
            ).toBe("Remove this server");
        });
    });

    describe("for those who can't manage servers", () => {
        it("says so and shows the servers read only", async () => {
            fetchSetupMock.mockResolvedValue(EDITOR);

            const { wrapper } = await mountServers(`${PAGE}/partner`);

            expect(
                wrapper.find(".image-servers-page .p-message").text(),
            ).toContain("Only administrators can add image servers.");
            const add = wrapper
                .findAll(".page-intro button")
                .find((button) => button.text() === "Add image server")!;
            expect(add.attributes("disabled")).toBeDefined();
            expect(add.element.parentElement!.getAttribute("title")).toBe(
                "Only administrators can add image servers.",
            );
            expect(
                fieldInput(wrapper, "Owner").attributes("readonly"),
            ).toBeDefined();
            const remove = detailsButton(wrapper, "Remove");
            expect(remove.attributes("disabled")).toBeDefined();
            expect(remove.element.parentElement!.getAttribute("title")).toBe(
                "Only administrators can remove image servers.",
            );
            const save = detailsButton(wrapper, "Save");
            expect(save.attributes("disabled")).toBeDefined();
            expect(save.element.parentElement!.getAttribute("title")).toBe(
                "Only administrators can change image servers.",
            );
        });
    });

    describe("adding a server", () => {
        it("checks a partner's address and adds it", async () => {
            checkMock.mockResolvedValue(checked());
            const added = partnerServer({
                id: "added",
                name: "images.partner.example",
            });
            createMock.mockImplementation(async () => {
                current = [...current, added];
                return added;
            });
            const { wrapper, router } = await mountServers();

            await openAdd(wrapper);
            const kinds = [...dialog().querySelectorAll(".kind")];
            expect(kinds[1].getAttribute("aria-checked")).toBe("true");
            expect(dialog().textContent).toContain(
                "This adds a source of images.",
            );
            expect(dialogButton("Check").disabled).toBe(true);
            await checkAddress(
                " https://images.partner.example/iiif/3/ship.jpg/info.json ",
            );

            expect(checkMock).toHaveBeenCalledWith({
                kind: "partner",
                url: "https://images.partner.example/iiif/3/ship.jpg/info.json",
            });
            expect(
                [...dialog().querySelectorAll(".check-text")].map(
                    (check) => check.textContent,
                ),
            ).toEqual([
                "Reachable · answered in 8 ms",
                `Allows browsers on ${window.location.host} to load its images (CORS)`,
            ]);
            expect(dialogField("Name in Arches").value).toBe(
                "images.partner.example",
            );
            expect(
                dialog().querySelector(".later-feature")!.textContent,
            ).toContain("Routing a partner's images through Arches");
            await type(dialogField("Owner"), " Partner ");
            await type(dialogField("Contact"), " ask@partner.example ");
            dialogButton("Add server").click();
            await flushPromises();

            expect(createMock).toHaveBeenCalledWith({
                kind: "partner",
                name: "images.partner.example",
                base_url: "https://images.partner.example/iiif/3/",
                api_version: "3",
                sample_image: "https://images.partner.example/iiif/3/ship.jpg",
                owner: "Partner",
                contact: "ask@partner.example",
            });
            expect(testMock).toHaveBeenCalledWith("added");
            expect(router.currentRoute.value.path).toBe(`${PAGE}/added`);
            // Only the first server Arches manages gets the banner.
            expect(wrapper.find(".added").exists()).toBe(false);
            expect(
                wrapper.findComponent(AddServerDialog).props("visible"),
            ).toBe(false);
        });

        it("adds a server Arches manages, with its public URL", async () => {
            serveServers([partnerServer()]);
            checkMock.mockResolvedValue(
                checked({
                    base_url: "http://cantaloupe:8182/iiif/2/",
                    sample_image: "",
                    api_version: null,
                    checks: [{ code: "image_api_unknown", level: "warning" }],
                }),
            );
            createMock.mockResolvedValue(localServer({ id: "new" }));
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            expect(
                dialog()
                    .querySelectorAll(".kind")[0]
                    .getAttribute("aria-checked"),
            ).toBe("true");
            expect(dialog().textContent).toContain(
                "Arches will upload new images to this server.",
            );
            await checkAddress("http://cantaloupe:8182/iiif/2/");
            expect(dialogField("Name").value).toBe("cantaloupe:8182");
            expect(dialogField("Public URL").value).toBe(
                "http://cantaloupe:8182/iiif/2/",
            );
            const isDefault = dialog().querySelector<HTMLInputElement>(
                "#new-server-default",
            )!;
            expect(isDefault.checked).toBe(true);

            await type(dialogField("Public URL"), " ");
            expect(dialogButton("Add server").disabled).toBe(true);
            await type(
                dialogField("Public URL"),
                "https://images.example.org/iiif/2/",
            );
            await type(dialogField("Images are stored in"), " /srv/images ");
            dialogButton("Add server").click();
            await flushPromises();

            expect(createMock).toHaveBeenCalledWith({
                kind: "local",
                name: "cantaloupe:8182",
                base_url: "https://images.example.org/iiif/2/",
                internal_url: "http://cantaloupe:8182/iiif/2/",
                api_version: "3",
                sample_image: "",
                upload_directory: "/srv/images",
                is_default: true,
            });
        });

        it("leaves the internal URL empty when the public one is the same", async () => {
            serveServers([]);
            checkMock.mockResolvedValue(
                checked({ base_url: "not a url", api_version: "2" }),
            );
            createMock.mockResolvedValue(localServer({ id: "new" }));
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            await checkAddress("not a url");
            expect(dialogField("Name").value).toBe("not a url");
            dialogButton("Add server").click();
            await flushPromises();

            expect(createMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    base_url: "not a url",
                    internal_url: "",
                    api_version: "2",
                }),
            );
        });

        it("doesn't make a new server the default when there is one", async () => {
            checkMock.mockResolvedValue(checked());
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            (
                dialog().querySelectorAll(".kind")[0] as HTMLButtonElement
            ).click();
            await flushPromises();
            await checkAddress("https://images.example.org/iiif/3/");

            expect(
                dialog().querySelector<HTMLInputElement>("#new-server-default")!
                    .checked,
            ).toBe(false);
            createMock.mockResolvedValue(localServer({ id: "new" }));
            dialog()
                .querySelector<HTMLInputElement>("#new-server-default")!
                .click();
            await flushPromises();
            dialogButton("Add server").click();
            await flushPromises();
            expect(createMock).toHaveBeenCalledWith(
                expect.objectContaining({ is_default: true }),
            );
        });

        it("can't add a server whose checks failed", async () => {
            checkMock.mockResolvedValue(
                checked({
                    can_add: false,
                    checks: [
                        {
                            code: "unreachable",
                            level: "problem",
                            reason: "timeout",
                            seconds: 10,
                        },
                    ],
                }),
            );
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            await checkAddress("https://down.example/iiif/3/");

            expect(dialog().querySelector(".check-text")!.textContent).toBe(
                "No answer from https://down.example/iiif/3/ (timed out after 10 s)",
            );
            expect(dialog().querySelector(".fields")).toBeNull();
            expect(dialogButton("Add server").disabled).toBe(true);
        });

        it("needs a name", async () => {
            checkMock.mockResolvedValue(checked());
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            await checkAddress("https://images.partner.example/iiif/3/");
            await type(dialogField("Name in Arches"), "  ");

            expect(dialogButton("Add server").disabled).toBe(true);
        });

        it("checks again after the kind or address changes", async () => {
            checkMock.mockResolvedValue(checked());
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            await checkAddress("https://images.partner.example/iiif/3/");
            expect(dialog().querySelector(".results")).not.toBeNull();
            (
                dialog().querySelectorAll(".kind")[0] as HTMLButtonElement
            ).click();
            await flushPromises();

            expect(dialog().querySelector(".results")).toBeNull();
            expect(dialogButton("Add server").disabled).toBe(true);
        });

        it("says when the check couldn't run", async () => {
            checkMock.mockRejectedValueOnce(new Error("Enter a URL."));
            checkMock.mockRejectedValueOnce("refused");
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            await checkAddress("x");
            expect(dialog().querySelector(".p-message")!.textContent).toContain(
                "Enter a URL.",
            );
            dialogButton("Check").click();
            await flushPromises();
            expect(dialog().querySelector(".p-message")!.textContent).toContain(
                "refused",
            );
        });

        it("says when adding fails, and starts afresh when opened again", async () => {
            checkMock.mockResolvedValue(checked());
            createMock.mockRejectedValue("Already added.");
            const { wrapper } = await mountServers();

            await openAdd(wrapper);
            await checkAddress("https://images.partner.example/iiif/3/");
            dialogButton("Add server").click();
            await flushPromises();
            expect(dialog().textContent).toContain("Already added.");

            dialogButton("Cancel").click();
            await flushPromises();
            expect(
                wrapper.findComponent(AddServerDialog).props("visible"),
            ).toBe(false);
            await openAdd(wrapper);
            dialog()
                .querySelector<HTMLButtonElement>(".p-dialog-close-button")!
                .click();
            await flushPromises();
            expect(
                wrapper.findComponent(AddServerDialog).props("visible"),
            ).toBe(false);
            await openAdd(wrapper);
            expect(dialog().textContent).not.toContain("Already added.");
            expect(
                dialog().querySelector<HTMLInputElement>(".url-row input")!
                    .value,
            ).toBe("");
            expect(dialog().querySelector(".results")).toBeNull();
        });
    });

    describe("on first run", () => {
        function suggestedCard() {
            return document.body.querySelector(".suggested-server")!;
        }

        function cardButton(label: string): HTMLButtonElement {
            return [
                ...suggestedCard().querySelectorAll<HTMLButtonElement>(
                    "button",
                ),
            ].find((button) => button.textContent?.trim() === label)!;
        }

        beforeEach(() => {
            serveServers([]);
            fetchSetupMock.mockResolvedValue({
                ...ADMIN,
                suggested: SUGGESTED,
            });
        });

        it("offers the server in Arches' settings", async () => {
            const { wrapper } = await mountServers();

            expect(wrapper.find(".servers").exists()).toBe(false);
            const card = wrapper.find(".suggested-server");
            expect(card.find("h2").text()).toBe(
                "Found in your Arches settings",
            );
            expect(card.find(".p-tag").text()).toBe("Arches’ default value");
            expect(card.findAll("dd").map((dd) => dd.text())).toEqual([
                "http://localhost:8182/iiif/3/from CANTALOUPE_HTTP_ENDPOINT",
                "/srv/uploadedfilesfrom CANTALOUPE_DIR",
                "http://localhost:3000/iiifserver/iiif/3/through the Arches proxy",
            ]);
            expect(card.find(".note").text()).toContain(
                "it may point at a server that was never installed",
            );
            expect(wrapper.find(".add-yourself h2").text()).toBe(
                "Or add a server yourself",
            );
        });

        it("tests the server, adds it and says it is the default", async () => {
            checkMock.mockResolvedValue(
                checked({
                    base_url: SUGGESTED.base_url,
                    sample_image: "",
                    api_version: null,
                    checks: [
                        { code: "reachable", level: "passed", ms: 30 },
                        { code: "folder_writable", level: "passed" },
                    ],
                }),
            );
            const added = localServer({
                id: "cantaloupe",
                name: "Local Cantaloupe",
            });
            createMock.mockImplementation(async () => {
                current = [added];
                return added;
            });
            const { wrapper, router } = await mountServers();

            cardButton("Test and add").click();
            await flushPromises();

            expect(checkMock).toHaveBeenCalledWith({
                kind: "local",
                url: SUGGESTED.base_url,
                internal_url: SUGGESTED.internal_url,
                upload_directory: SUGGESTED.upload_directory,
            });
            expect(createMock).toHaveBeenCalledWith({
                kind: "local",
                name: "Local Cantaloupe",
                base_url: SUGGESTED.base_url,
                internal_url: SUGGESTED.internal_url,
                upload_directory: SUGGESTED.upload_directory,
                api_version: "3",
                sample_image: "",
                is_default: true,
            });
            expect(router.currentRoute.value.path).toBe(`${PAGE}/cantaloupe`);
            const banner = wrapper.find(".added");
            expect(banner.attributes("role")).toBe("status");
            expect(banner.text()).toContain(
                "Local Cantaloupe added and set as the default for new image services.",
            );
            expect(banner.find("a").attributes("href")).toBe(
                "/plugins/arches-iiif/new",
            );
            expect(cardTexts(wrapper)).toHaveLength(1);
        });

        it("doesn't add a server that doesn't answer", async () => {
            checkMock.mockResolvedValue(
                checked({
                    can_add: false,
                    checks: [
                        {
                            code: "unreachable",
                            level: "problem",
                            reason: "no_answer",
                        },
                    ],
                }),
            );
            const { wrapper } = await mountServers();

            cardButton("Test and add").click();
            await flushPromises();

            expect(createMock).not.toHaveBeenCalled();
            expect(
                wrapper
                    .findAll(".suggested-server .check-text")
                    .map((check) => check.text()),
            ).toEqual([
                "No answer from http://localhost:8182/iiif/3/",
                "Arches can’t add a server it can’t reach. Start or install the server, or use a different one.",
            ]);
            cardButton("Try again").click();
            await flushPromises();
            expect(wrapper.find(".suggested-server .check-list").exists()).toBe(
                false,
            );
            expect(cardButton("Try again")).toBeUndefined();
        });

        it("says when the test or adding fails", async () => {
            checkMock.mockRejectedValueOnce(new Error("Not allowed."));
            checkMock.mockRejectedValueOnce("refused");
            const { wrapper } = await mountServers();

            cardButton("Test and add").click();
            await flushPromises();
            expect(wrapper.find(".suggested-server .p-message").text()).toBe(
                "Not allowed.",
            );
            cardButton("Test and add").click();
            await flushPromises();
            expect(wrapper.find(".suggested-server .p-message").text()).toBe(
                "refused",
            );

            checkMock.mockResolvedValue(
                checked({ base_url: SUGGESTED.base_url }),
            );
            createMock.mockRejectedValue(new Error("Already added."));
            cardButton("Test and add").click();
            await flushPromises();
            expect(wrapper.find(".suggested-server .p-message").text()).toBe(
                "Already added.",
            );
        });

        it("opens the Add dialog on the kind asked for", async () => {
            const { wrapper } = await mountServers();

            cardButton("Use a different server").click();
            await flushPromises();
            expect(
                wrapper.findComponent(AddServerDialog).props("initialKind"),
            ).toBe("local");
            dialogButton("Cancel").click();
            await flushPromises();

            await wrapper
                .find(
                    ".add-yourself button[aria-label='Add a partner’s image server']",
                )
                .trigger("click");
            await flushPromises();
            expect(
                dialog()
                    .querySelectorAll(".kind")[1]
                    .getAttribute("aria-checked"),
            ).toBe("true");
            dialogButton("Cancel").click();
            await flushPromises();

            await wrapper
                .find(
                    ".add-yourself button[aria-label='Add a server Arches manages']",
                )
                .trigger("click");
            await flushPromises();
            expect(
                dialog()
                    .querySelectorAll(".kind")[0]
                    .getAttribute("aria-checked"),
            ).toBe("true");
        });

        it("words a setting that isn't Arches' default", async () => {
            fetchSetupMock.mockResolvedValue({
                ...ADMIN,
                suggested: {
                    ...SUGGESTED,
                    upload_directory: "",
                    is_arches_default: false,
                },
            });

            const { wrapper } = await mountServers();

            const card = wrapper.find(".suggested-server");
            expect(card.find(".p-tag").exists()).toBe(false);
            expect(card.findAll("dt").map((dt) => dt.text())).toEqual([
                "Server address",
                "Public address",
            ]);
            expect(card.find(".note").text()).toBe(
                "Adding it runs a test first.",
            );
        });

        it("offers only the ways to add a server without a suggestion", async () => {
            fetchSetupMock.mockResolvedValue(ADMIN);

            const { wrapper } = await mountServers();

            expect(wrapper.find(".suggested-server").exists()).toBe(false);
            expect(wrapper.find(".add-yourself h2").text()).toBe(
                "Add a server",
            );
            expect(
                wrapper
                    .findAll(".add-yourself .kind strong")
                    .map((title) => title.text()),
            ).toEqual(["A server Arches manages", "A partner’s image server"]);
        });

        it("shows an editor what an administrator would add", async () => {
            fetchSetupMock.mockResolvedValue({
                ...EDITOR,
                suggested: SUGGESTED,
            });

            const { wrapper } = await mountServers();

            expect(wrapper.find(".suggested-server").exists()).toBe(true);
            expect(wrapper.find(".suggested-server .actions").exists()).toBe(
                false,
            );
            expect(wrapper.find(".add-yourself button").exists()).toBe(false);
        });
    });
});
