import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import { useToast } from "openvue/usetoast";

import { updateService } from "@/arches_iiif/api.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";

import type { Ref } from "vue";

import type { ServiceChanges } from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 6000;

export interface ServiceChoices {
    isSaving: Ref<boolean>;
    // Saves the change to the service, and shows the service it returns.
    // True when it was saved; a failure is shown as a toast.
    choose: (changes: ServiceChanges) => Promise<boolean>;
}

// Choices the Viewer makes for the whole service from the image on screen:
// its cover image and the image it opens at.
export function useServiceChoices(serviceId: Ref<string>): ServiceChoices {
    const { $gettext } = useGettext();
    const toast = useToast();
    const { applyService } = useService();

    const isSaving = ref(false);

    async function choose(changes: ServiceChanges): Promise<boolean> {
        isSaving.value = true;
        try {
            applyService(await updateService(serviceId.value, changes));
            return true;
        } catch (caught) {
            toast.add({
                severity: "error",
                summary: $gettext("The service wasn't changed"),
                detail:
                    caught instanceof Error ? caught.message : String(caught),
                life: TOAST_LIFE_MS,
            });
            return false;
        } finally {
            isSaving.value = false;
        }
    }

    return { isSaving, choose };
}
