<script setup lang="ts">
import { computed, ref, toRef } from "vue";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";

import AccessCard from "@/arches_iiif/ServicePage/PublishTab/components/AccessCard.vue";
import LinkedResourcesCard from "@/arches_iiif/ServicePage/PublishTab/components/LinkedResourcesCard.vue";
import ManifestAddressCard from "@/arches_iiif/ServicePage/PublishTab/components/ManifestAddressCard.vue";
import PackageExportCard from "@/arches_iiif/ServicePage/PublishTab/components/PackageExportCard.vue";
import PublishStatusCard from "@/arches_iiif/ServicePage/PublishTab/components/PublishStatusCard.vue";
import VersionsPanel from "@/arches_iiif/ServicePage/PublishTab/components/VersionsPanel.vue";
import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";

import { usePublishing } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publishing.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";

import type { Service } from "@/arches_iiif/types.ts";

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, interpolate } = useGettext();
const { service: loadedService, reload } = useService();
const { versions, isLoading, error, isPublishing, publish } = usePublishing(
    toRef(props, "serviceId"),
);

const isPanelHidden = ref(false);
const publishedMessage = ref("");

// The service page shows a tab only once its service has loaded.
const service = computed((): Service => loadedService.value as Service);

// The versions list knows about a publish before the service reloads.
const liveVersion = computed(
    (): number | null =>
        versions.value[0]?.number ?? service.value.published_version,
);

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
                :image-count="service.image_count"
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
            <VersionsPanel
                :versions="versions"
                :is-loading="isLoading"
            />
        </SidePanel>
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
