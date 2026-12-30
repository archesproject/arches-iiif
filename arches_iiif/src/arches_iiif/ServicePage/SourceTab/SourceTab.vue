<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Checkbox from "openvue/checkbox";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import LinkedResourcesCard from "@/arches_iiif/ServicePage/components/LinkedResourcesCard.vue";
import MakeCopyCard from "@/arches_iiif/ServicePage/SourceTab/components/MakeCopyCard.vue";
import PartnerManifestCard from "@/arches_iiif/ServicePage/SourceTab/components/PartnerManifestCard.vue";
import UpToDateCard from "@/arches_iiif/ServicePage/SourceTab/components/UpToDateCard.vue";

import { checkServiceSource, copyServiceSource } from "@/arches_iiif/api.ts";
import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useRightsOptions } from "@/arches_iiif/composables/use-rights-options.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { useSourceWording } from "@/arches_iiif/ServicePage/composables/use-source-wording.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { Service, SourceCheckResult } from "@/arches_iiif/types.ts";

const EXPORT_CHECKBOX_ID = "source-package-export";
const TOAST_LIFE_MS = 6000;

// In place of Publish for a service linked to a partner's manifest: where
// it comes from, Check now, and making an editable copy.
defineProps<{
    serviceId: string;
}>();

const router = useRouter();
const confirm = useConfirm();
const toast = useToast();
const { $gettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();
const rightsOptions = useRightsOptions();
const { service: loadedService, reload, applyService } = useService();
const { hostOf, hostName, checkedText } = useSourceWording();

const isChecking = ref(false);
const checkResult = ref<SourceCheckResult | null>(null);
const checkError = ref<string | null>(null);
const isCopying = ref(false);

// The page shows this tab only once the service has loaded.
const service = computed((): Service => loadedService.value as Service);

const host = computed(() => hostOf(service.value.source_servers));

const title = computed(
    (): string =>
        textIn(service.value.label, current) ||
        $gettext("Untitled image service"),
);

const rightsLabel = computed((): string => {
    const rights = service.value.rights;
    return rights
        ? rightsOptions(rights).find((option) => option.value === rights)!.label
        : "";
});

function messageOf(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

async function checkNow(): Promise<void> {
    isChecking.value = true;
    checkError.value = null;
    checkResult.value = null;
    try {
        checkResult.value = await checkServiceSource(service.value.id);
        reload();
    } catch (caught) {
        checkError.value = messageOf(caught);
    } finally {
        isChecking.value = false;
    }
}

function requestCopy(): void {
    confirm.require({
        header: $gettext("Make an editable copy?"),
        message: interpolate(
            $gettext(
                "“%{title}” will stop following the partner’s changes, and can’t be linked to them again. Its images stay on their server.",
            ),
            { title: title.value },
        ),
        icon: "pi pi-copy",
        rejectProps: {
            label: $gettext("Cancel"),
            severity: "secondary",
            variant: "outlined",
        },
        acceptProps: { label: $gettext("Make an editable copy") },
        accept: () => makeCopy(),
    });
}

async function makeCopy(): Promise<void> {
    isCopying.value = true;
    try {
        const copied = await copyServiceSource(service.value.id);
        toast.add({
            severity: "success",
            summary: interpolate(
                $gettext("“%{title}” is now an editable copy"),
                { title: title.value },
            ),
            life: TOAST_LIFE_MS,
        });
        await router.push({
            name: routeNames.serviceDetails,
            params: { serviceId: copied.id },
        });
        applyService(copied);
    } catch (caught) {
        toast.add({
            severity: "error",
            summary: $gettext("No copy was made"),
            detail: messageOf(caught),
            life: TOAST_LIFE_MS,
        });
    } finally {
        isCopying.value = false;
    }
}
</script>

<template>
    <div class="source-tab">
        <PartnerManifestCard
            :source-url="service.source_url"
            :host-name="host ? hostName(host) : null"
            :host-server-id="host?.id ?? null"
            :version="service.source_version"
            :rights-label="rightsLabel"
        />
        <UpToDateCard
            :checked-text="
                checkedText(
                    service.source_checked_at,
                    service.source_updated_at,
                )
            "
            :is-checking="isChecking"
            :result="checkResult"
            :error="checkError"
            @check-requested="checkNow"
        />
        <LinkedResourcesCard>
            <LaterFeature :message="laterFeatures.packageExport">
                <span class="export-option">
                    <Checkbox
                        :input-id="EXPORT_CHECKBOX_ID"
                        :model-value="true"
                        :binary="true"
                        :disabled="true"
                    />
                    <label :for="EXPORT_CHECKBOX_ID">{{
                        $gettext(
                            "Include a link to it in package exports (no images)",
                        )
                    }}</label>
                </span>
            </LaterFeature>
        </LinkedResourcesCard>
        <MakeCopyCard
            :is-copying="isCopying"
            @copy-requested="requestCopy"
        />
    </div>
</template>

<style scoped>
.source-tab {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.4rem;
    align-items: start;
    padding: 1.8rem 2.4rem;
}

.source-tab .export-option {
    display: inline-flex;
    align-items: center;
    gap: 0.8rem;
    margin-block-start: 0.6rem;
    font-size: 1.3rem;
    opacity: 0.6;
}
</style>
