// Helpers shared by the component tests.
import { mount } from "@vue/test-utils";
import OpenVue from "openvue/config";
import ConfirmationService from "openvue/confirmationservice";
import ToastService from "openvue/toastservice";
import Tooltip from "openvue/tooltip";
import { defineComponent, h } from "vue";
import { RouterView, createMemoryHistory, createRouter } from "vue-router";

import { routes } from "@/arches_iiif/routes.ts";

import type { Component } from "vue";
import type { Router } from "vue-router";

import type {
    ImageServer,
    ImageServerSetup,
    Page,
    PartnerPreview,
    PartnerPreviewServer,
    Section,
    Service,
    ServiceImage,
} from "@/arches_iiif/types.ts";

export function makeRouter(): Router {
    return createRouter({ history: createMemoryHistory(), routes });
}

// Mounts a component with OpenVue (unstyled), the services and directive
// createVueApplication installs, and a router on the given path.
export async function mountPage(
    component: Component,
    {
        path = "/plugins/arches-iiif",
        props = {},
    }: { path?: string; props?: Record<string, unknown> } = {},
) {
    const router = makeRouter();
    await router.push(path);
    await router.isReady();
    const wrapper = mount(component, {
        props,
        global: {
            plugins: [
                router,
                [OpenVue, { theme: "none" }],
                ConfirmationService,
                ToastService,
            ],
            directives: { tooltip: Tooltip },
            // Run transitions, so overlays emit their show and hide events.
            stubs: { transition: false },
        },
        attachTo: document.body,
    });
    return { wrapper, router };
}

// Renders whatever page the router is on, as the app's root does. Pages with
// tabs need it: mounted on their own, their tab outlet would render the page
// again.
export const RouterViewHost = defineComponent({
    name: "RouterViewHost",
    render: () => h(RouterView),
});

export function makeImageServer(
    overrides: Partial<ImageServer> = {},
): ImageServer {
    return {
        id: "server",
        name: "Server",
        kind: "local",
        base_url: "http://localhost:8182/iiif/3/",
        internal_url: "",
        api_version: "3",
        upload_directory: "",
        is_default: false,
        sample_image: "",
        owner: "",
        contact: "",
        last_check: null,
        last_checked_at: null,
        status: "unknown",
        service_count: 0,
        image_count: 0,
        ...overrides,
    };
}

// What an administrator may do with servers, and nothing suggested.
export function makeServerSetup(
    overrides: Partial<ImageServerSetup> = {},
): ImageServerSetup {
    return {
        can_add: true,
        can_change: true,
        can_delete: true,
        suggested: null,
        ...overrides,
    };
}

export function makeService(overrides: Partial<Service> = {}): Service {
    return {
        id: "service-1",
        label: { en: ["Ledger"] },
        summary: { en: ["Accounts, 1921–1924"] },
        rights: "",
        required_statement: null,
        nav_date: null,
        behavior: [],
        provider: null,
        site_provider: null,
        max_zoom: 4,
        annotations: { image_count: 0, resource_count: 0 },
        viewing_direction: "left-to-right",
        image_server: null,
        thumbnail_image: null,
        start_image: null,
        image_count: 12,
        section_count: 0,
        cover_image_service_url: "http://localhost:8182/iiif/3/ledger-1.jpg",
        published_version: null,
        published_at: null,
        has_unpublished_changes: false,
        manifest_url:
            "http://localhost:8005/en/iiif/services/service-1/manifest",
        manifest_v2_url:
            "http://localhost:8005/en/iiif/services/service-1/manifest/v2",
        source_url: "",
        is_linked: false,
        source_version: "",
        source_servers: [],
        source_checked_at: null,
        source_updated_at: null,
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-19T10:00:00Z",
        ...overrides,
    };
}

export function makeImage(
    position: number,
    overrides: Partial<ServiceImage> = {},
): ServiceImage {
    return {
        id: `image-${position}`,
        position,
        label: { en: [`Page ${position}`] },
        summary: { en: ["A page"] },
        rights: "http://creativecommons.org/licenses/by/4.0/",
        required_statement: null,
        nav_date: "1921-01-01T00:00:00Z",
        behavior: [],
        canvas_id: `canvas-${position}`,
        image_service_url: `http://localhost:8182/iiif/3/page-${position}.jpg`,
        image_server: null,
        file_name: `page-${position}.jpg`,
        width: 2000,
        height: 1500,
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-01T10:00:00Z",
        ...overrides,
    };
}

export function makeImages(count: number): ServiceImage[] {
    return Array.from({ length: count }, (_, index) => makeImage(index + 1));
}

export function makeSection(
    id: string,
    firstPosition: number,
    lastPosition: number,
    overrides: Partial<Section> = {},
): Section {
    return {
        id,
        parent: null,
        first_image: `image-${firstPosition}`,
        last_image: `image-${lastPosition}`,
        first_position: firstPosition,
        last_position: lastPosition,
        range_id: `range-${id}`,
        linked_resource: null,
        extra_properties: {},
        label: { en: [id] },
        summary: {},
        rights: "",
        required_statement: null,
        nav_date: null,
        behavior: [],
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-01T10:00:00Z",
        ...overrides,
    };
}

export function pageOf<Item>(
    results: Item[],
    count = results.length,
): Page<Item> {
    return { count, next: null, previous: null, results };
}

export function makePartnerServer(
    overrides: Partial<PartnerPreviewServer> = {},
): PartnerPreviewServer {
    return {
        base_url: "https://images.museum.example/iiif/3/",
        api_version: "3",
        image_count: 3,
        server_id: null,
        kind: "partner",
        answers: true,
        cors_allowed: true,
        ...overrides,
    };
}

// What checking a partner's three-page ledger finds.
export function makePartnerPreview(
    overrides: Partial<PartnerPreview> = {},
): PartnerPreview {
    return {
        manifest_url: "https://museum.example/iiif/ledger/manifest",
        presentation_version: "3",
        provider: "The Museum",
        label: { en: ["Accession ledger"] },
        summary: {},
        rights: "",
        required_statement: null,
        image_count: 3,
        section_count: 0,
        images: [1, 2, 3, 4].map((number) => ({
            image_service_url: `https://images.museum.example/iiif/3/page-${number}`,
            label: { en: [`Page ${number}`] },
            width: 2000,
            height: 3000,
        })),
        servers: [makePartnerServer()],
        warnings: [],
        existing: [],
        ...overrides,
    };
}
