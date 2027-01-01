<script setup lang="ts">
import { computed, ref, toRef, watch } from "vue";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";

import ChecksCard from "@/arches_iiif/ServicePage/PublishTab/components/ChecksCard.vue";
import PendingChanges from "@/arches_iiif/ServicePage/PublishTab/components/PendingChanges.vue";
import AccessCard from "@/arches_iiif/ServicePage/PublishTab/components/AccessCard.vue";
import LinkedResourcesCard from "@/arches_iiif/ServicePage/components/LinkedResourcesCard.vue";
import ManifestAddressCard from "@/arches_iiif/ServicePage/PublishTab/components/ManifestAddressCard.vue";
import PackageExportCard from "@/arches_iiif/ServicePage/PublishTab/components/PackageExportCard.vue";
import PublishStatusCard from "@/arches_iiif/ServicePage/PublishTab/components/PublishStatusCard.vue";
import RestoreVersionDialog from "@/arches_iiif/ServicePage/PublishTab/components/RestoreVersionDialog.vue";
import VersionDialog from "@/arches_iiif/ServicePage/PublishTab/components/VersionDialog.vue";
import VersionsPanel from "@/arches_iiif/ServicePage/PublishTab/components/VersionsPanel.vue";
import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";

import { routeNames } from "@/arches_iiif/route-names.ts";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { usePublishing } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publishing.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";

import type { VersionEvent } from "@/arches_iiif/ServicePage/PublishTab/components/VersionsPanel.vue";
import type { CheckFix } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publish-wording.ts";
import type { Service } from "@/arches_iiif/types.ts";

const FIX_ROUTES = {
    images: routeNames.serviceImages,
    sections: routeNames.serviceSections,
    details: routeNames.serviceDetails,
} as const;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, interpolate } = useGettext();
const router = useRouter();
const { service: loadedService, reload, applyService, filters } = useService();
const {
    versions,
    isLoading,
    error,
    checks,
    isChecking,
    checksError,
    changes,
    isLoadingChanges,
    isPublishing,
    recheck,
    publish,
    restore,
} = usePublishing(toRef(props, "serviceId"));

const isPanelHidden = ref(false);
const publishedMessage = ref("");
const viewedNumber = ref<number | null>(null);
const isViewOpen = ref(false);
const restoreNumber = ref<number | null>(null);
const isRestoreOpen = ref(false);

// The service page shows a tab only once its service has loaded.
const service = computed((): Service => loadedService.value as Service);

// The versions list knows about a publish before the service reloads.
const liveVersion = computed(
    (): number | null =>
        versions.value[0]?.number ?? service.value.published_version,
);

const problemCount = computed(
    (): number =>
        checks.value.filter((check) => check.level === "problem").length,
);
const warningCount = computed(
    (): number =>
        checks.value.filter((check) => check.level === "warning").length,
);

// Null while loading, if loading failed, or before the first publish.
const changeCount = computed(
    (): number | null => changes.value?.changes?.length ?? null,
);

// The comparison is exact; the mark edits set is an estimate (an edit put
// back, or a restored version that matches). The server corrects it too.
watch(changeCount, (count) => {
    const hasChanges = count !== null && count > 0;
    if (
        count !== null &&
        service.value.has_unpublished_changes !== hasChanges
    ) {
        applyService({ ...service.value, has_unpublished_changes: hasChanges });
    }
});

async function publishNow(): Promise<void> {
    publishedMessage.value = "";
    const version = await publish();
    if (version) {
        publishedMessage.value = interpolate(
            $gettext(
                "Published version %{number}. Viewers and linked resources now see it.",
            ),
            { number: version.number },
        );
        // The header shows the new version.
        reload();
    }
}

function openVersion(event: VersionEvent): void {
    viewedNumber.value = event.number;
    isViewOpen.value = true;
}

function askRestore(event: VersionEvent): void {
    restoreNumber.value = event.number;
    isRestoreOpen.value = true;
}

async function restoreNow(): Promise<void> {
    const number = restoreNumber.value as number;
    publishedMessage.value = "";
    const version = await restore(number);
    if (version) {
        publishedMessage.value = interpolate(
            $gettext(
                "Restored version %{old} as version %{number}. Viewers and linked resources now see it.",
            ),
            { old: number, number: version.number },
        );
        reload();
    }
}

// Opens the tab that fixes a check, with the Images tab's filter set to the
// images it is about.
function openFix(fix: CheckFix): void {
    if (fix.tab === "images") {
        Object.assign(filters, noFilters(), fix.filters ?? {});
    }
    void router.push({
        name: FIX_ROUTES[fix.tab],
        params: { serviceId: props.serviceId },
        query: fix.query ?? {},
    });
}
</script>

<template>
    <div class="publish-tab">
        <div class="publish-body">
            <Message
                v-if="error"
                severity="error"
            >
                {{ error }}
            </Message>
            <PublishStatusCard
                :published-version="liveVersion"
                :change-count="changeCount"
                :problem-count="problemCount"
                :warning-count="warningCount"
                :is-checking="isChecking"
                :is-publishing="isPublishing"
                @publish-requested="publishNow"
            />
            <div
                v-if="publishedMessage"
                class="published-message"
                role="status"
            >
                {{ publishedMessage }}
            </div>
            <ChecksCard
                :checks="checks"
                :is-checking="isChecking"
                :error="checksError"
                @fix-requested="openFix"
                @recheck-requested="recheck"
            />
            <div class="publish-cards">
                <ManifestAddressCard
                    :manifest-url="service.manifest_url"
                    :manifest-v2-url="service.manifest_v2_url"
                    :is-published="liveVersion !== null"
                />
                <AccessCard />
                <LinkedResourcesCard />
                <PackageExportCard />
            </div>
        </div>
        <SidePanel
            v-model:hidden="isPanelHidden"
            :label="$gettext('Versions')"
            :rail-label="$gettext('Versions')"
            :rail-marked="false"
            :hide-title="
                $gettext('Hide this panel, to give the cards more room')
            "
            :show-title="$gettext('Show the versions panel')"
        >
            <div class="publish-panel">
                <PendingChanges
                    :changes="changes"
                    :is-loading="isLoadingChanges"
                />
                <VersionsPanel
                    :versions="versions"
                    :is-loading="isLoading"
                    :is-publishing="isPublishing"
                    @view-requested="openVersion"
                    @restore-requested="askRestore"
                />
            </div>
        </SidePanel>
        <VersionDialog
            v-if="viewedNumber !== null"
            v-model:visible="isViewOpen"
            :service-id="props.serviceId"
            :number="viewedNumber"
            :is-publishing="isPublishing"
            @restore-requested="askRestore"
        />
        <RestoreVersionDialog
            v-if="restoreNumber !== null && liveVersion !== null"
            v-model:visible="isRestoreOpen"
            :number="restoreNumber"
            :next-number="liveVersion + 1"
            @confirmed="restoreNow"
        />
    </div>
</template>

<style scoped>
.publish-tab {
    display: flex;
    flex: 1;
    min-inline-size: 0;
}

.publish-tab .publish-body {
    display: flex;
    flex: 3 1 60rem;
    flex-direction: column;
    gap: 1.4rem;
    min-inline-size: 0;
    padding: 1.8rem 2.4rem;
}

.publish-tab .publish-panel {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
}

.publish-tab .published-message {
    padding: 1rem 1.4rem;
    border-radius: 0.4rem;
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
    font-weight: 600;
}

.publish-tab .publish-cards {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.4rem;
    align-items: start;
}
</style>
