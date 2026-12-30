import { defineComponent, h } from "vue";
import { describe, expect, it } from "vitest";

import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { makeService, mountPage } from "@/arches_iiif/test-utils.ts";

import type { ServiceContext } from "@/arches_iiif/ServicePage/service-context.ts";

describe("useService", () => {
    it("gives a tab outside a service page no service, no filter, and harmless updates", async () => {
        let context: ServiceContext | null = null;
        const Probe = defineComponent({
            setup() {
                context = useService();
                return () => h("span");
            },
        });

        const { wrapper } = await mountPage(Probe);

        expect(context!.service.value).toBeNull();
        expect(context!.filters).toEqual(noFilters());
        expect(() => context!.reload()).not.toThrow();
        context!.applyService(makeService());
        expect(context!.service.value).toBeNull();
        wrapper.unmount();
    });
});
