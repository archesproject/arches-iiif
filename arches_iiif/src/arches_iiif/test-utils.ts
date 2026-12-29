// Helpers shared by the component tests.
import { mount } from "@vue/test-utils";
import OpenVue from "openvue/config";
import ConfirmationService from "openvue/confirmationservice";
import ToastService from "openvue/toastservice";
import Tooltip from "openvue/tooltip";
import { createMemoryHistory, createRouter } from "vue-router";

import { routes } from "@/arches_iiif/routes.ts";

import type { Component } from "vue";
import type { Router } from "vue-router";

import type { Service } from "@/arches_iiif/types.ts";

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
        },
        attachTo: document.body,
    });
    return { wrapper, router };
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
        viewing_direction: "left-to-right",
        image_server: null,
        thumbnail_image: null,
        start_image: null,
        image_count: 12,
        cover_image_service_url: "http://localhost:8182/iiif/3/ledger-1.jpg",
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-19T10:00:00Z",
        ...overrides,
    };
}
