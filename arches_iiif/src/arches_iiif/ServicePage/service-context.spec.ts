import { defineComponent, h } from "vue";
import { describe, expect, it } from "vitest";

import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { mountPage } from "@/arches_iiif/test-utils.ts";

import type { ServiceContext } from "@/arches_iiif/ServicePage/service-context.ts";

describe("useService", () => {
    it("gives a tab outside a service page no service, and a harmless reload", async () => {
        let context: ServiceContext | null = null;
        const Probe = defineComponent({
            setup() {
                context = useService();
                return () => h("span");
            },
        });

        const { wrapper } = await mountPage(Probe);

        expect(context!.service.value).toBeNull();
        expect(() => context!.reload()).not.toThrow();
        wrapper.unmount();
    });
});
