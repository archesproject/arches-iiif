import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import { useToast } from "openvue/usetoast";

import { deleteService } from "@/arches_iiif/api.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";

import type { Ref } from "vue";

const TOAST_LIFE_MS = 6000;

// The service the delete dialog asks about.
export interface DeletionTarget {
    serviceId: string;
    title: string;
    imageCount: number;
    // The live version; null for a draft.
    publishedVersion: number | null;
}

export interface ServiceDeletion {
    target: Ref<DeletionTarget | null>;
    isDeleting: Ref<boolean>;
    request: (target: DeletionTarget) => void;
    cancel: () => void;
    confirm: () => Promise<void>;
}

// Asks before deleting a service (DeleteServiceDialog shows the question),
// then deletes it and says how that went. afterDelete runs once it is
// gone, before the rest of the app hears of it.
export function useServiceDeletion(
    afterDelete: (target: DeletionTarget) => Promise<void> | void,
): ServiceDeletion {
    const { $gettext, interpolate } = useGettext();
    const toast = useToast();
    const servicesChanged = useServicesChanged();

    const target = ref<DeletionTarget | null>(null);
    const isDeleting = ref(false);

    function request(next: DeletionTarget): void {
        target.value = next;
    }

    function cancel(): void {
        if (!isDeleting.value) {
            target.value = null;
        }
    }

    // Only the dialog confirms, and it is open only with a target.
    async function confirm(): Promise<void> {
        const deleting = target.value as DeletionTarget;
        const { serviceId, title } = deleting;
        isDeleting.value = true;
        try {
            await deleteService(serviceId);
            toast.add({
                severity: "success",
                summary: interpolate($gettext("Deleted “%{title}”"), { title }),
                life: TOAST_LIFE_MS,
            });
            await afterDelete(deleting);
            servicesChanged.notify();
        } catch (caught) {
            toast.add({
                severity: "error",
                summary: interpolate($gettext("“%{title}” wasn't deleted"), {
                    title,
                }),
                detail:
                    caught instanceof Error ? caught.message : String(caught),
                life: TOAST_LIFE_MS,
            });
        } finally {
            isDeleting.value = false;
            target.value = null;
        }
    }

    return { target, isDeleting, request, cancel, confirm };
}
