<script setup lang="ts">
import {
    computed,
    onMounted,
    onUnmounted,
    ref,
    toRef,
    watch,
    watchEffect,
} from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";
import { useToast } from "openvue/usetoast";

import LeaveDialog from "@/arches_iiif/ServicePage/DetailsTab/components/LeaveDialog.vue";
import ManifestPanel from "@/arches_iiif/ServicePage/DetailsTab/components/ManifestPanel.vue";
import OtherFieldsCard from "@/arches_iiif/ServicePage/DetailsTab/components/OtherFieldsCard.vue";
import SectionsLinkCard from "@/arches_iiif/ServicePage/DetailsTab/components/SectionsLinkCard.vue";
import ServiceCard from "@/arches_iiif/ServicePage/DetailsTab/components/ServiceCard.vue";
import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";

import {
    ApiError,
    fetchImageServers,
    updateService,
} from "@/arches_iiif/api.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import { manifestPreview } from "@/arches_iiif/ServicePage/DetailsTab/manifest-preview.ts";
import {
    changesFrom,
    draftOf,
} from "@/arches_iiif/ServicePage/DetailsTab/service-draft.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { languageName, textIn } from "@/arches_iiif/utils/language-map.ts";

import type { RouteLocationNormalized } from "vue-router";

import type { ServiceDraft } from "@/arches_iiif/ServicePage/DetailsTab/service-draft.ts";
import type {
    FieldDefinition,
    ImageServer,
    Service,
    ServiceChanges,
} from "@/arches_iiif/types.ts";

interface PendingLeave {
    destination: string;
    resolve: (canLeave: boolean) => void;
}

const TOAST_LIFE_MS = 4000;
const JSON_INDENT = 2;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, current } = useGettext();
const router = useRouter();
const toast = useToast();
const { service: loadedService, applyService, edits } = useService();
const {
    images,
    sections,
    imageFields,
    sectionFields,
    serviceFields,
    serviceFieldValues,
    isLoading,
    error,
} = useServiceImages(toRef(props, "serviceId"));

// The service page shows a tab only once its service has loaded.
const service = computed((): Service => loadedService.value as Service);

const draft = ref<ServiceDraft>(draftOf(service.value, current));
const allServers = ref<ImageServer[]>([]);
const isSaving = ref(false);
const fieldErrors = ref<Record<string, string>>({});
const formError = ref("");
const pendingLeave = ref<PendingLeave | null>(null);

const changes = computed((): ServiceChanges =>
    changesFrom(draft.value, service.value, current),
);

const titleError = computed((): string =>
    draft.value.title.trim() === ""
        ? $gettext("Give the service a title.")
        : "",
);

const hasChanges = computed(
    (): boolean => Object.keys(changes.value).length > 0,
);

// What the header's Save offers to save: nothing while the title is blank.
const canSave = computed(
    (): boolean => hasChanges.value && titleError.value === "",
);

const errors = computed((): Record<string, string> => ({
    ...fieldErrors.value,
    ...(titleError.value ? { label: titleError.value } : {}),
}));

// The local servers, and the service's own if it is a partner's.
const imageServers = computed((): ImageServer[] =>
    allServers.value.filter(
        (server) =>
            server.kind === "local" || server.id === service.value.image_server,
    ),
);

const serviceTitle = computed(
    (): string =>
        textIn(service.value.label, current) ||
        $gettext("Untitled image service"),
);

const manifestJson = computed((): string => {
    const changed: Service = { ...service.value, ...changes.value };
    const metadata = serviceFields.value.flatMap((field) => {
        const value = serviceFieldValues.value.get(field.id);
        return value ? [{ label: field.label, value }] : [];
    });
    return JSON.stringify(
        manifestPreview(changed, images.value, metadata),
        null,
        JSON_INDENT,
    );
});

const topSectionCount = computed(
    (): number =>
        sections.value.filter((section) => section.parent === null).length,
);

const isPanelHidden = ref(false);

watch(
    () => [service.value.id, service.value.updated_at],
    () => {
        draft.value = draftOf(service.value, current);
        fieldErrors.value = {};
    },
);

watchEffect(async () => {
    try {
        allServers.value = await fetchImageServers();
    } catch {
        // Without the list the field shows the server as not set; saving
        // leaves it as it is.
        allServers.value = [];
    }
});

onBeforeRouteLeave((to) => askToLeave(to));
onBeforeRouteUpdate((to) => askToLeave(to));

onMounted(() => {
    edits.value = { hasChanges: canSave, isSaving, save };
    window.addEventListener("beforeunload", warnBeforeUnload);
});

onUnmounted(() => {
    edits.value = null;
    window.removeEventListener("beforeunload", warnBeforeUnload);
});

function fieldNames(fields: FieldDefinition[]): string[] {
    return fields.map(
        (field) => textIn(field.label, current) || $gettext("Untitled field"),
    );
}

async function save(): Promise<boolean> {
    if (titleError.value) {
        return false;
    }
    isSaving.value = true;
    formError.value = "";
    try {
        const saved = await updateService(props.serviceId, changes.value);
        applyService(saved);
        fieldErrors.value = {};
        toast.add({
            severity: "success",
            summary: $gettext("Saved"),
            life: TOAST_LIFE_MS,
        });
        return true;
    } catch (caught) {
        fieldErrors.value =
            caught instanceof ApiError
                ? Object.fromEntries(
                      Object.entries(caught.fields).map(([name, messages]) => [
                          name,
                          messages.join(" "),
                      ]),
                  )
                : {};
        formError.value =
            caught instanceof Error ? caught.message : String(caught);
        return false;
    } finally {
        isSaving.value = false;
    }
}

function destinationOf(to: RouteLocationNormalized): string {
    if (to.params.serviceId && to.params.serviceId !== props.serviceId) {
        return $gettext("another image service");
    }
    switch (to.name) {
        case routeNames.serviceImages:
            return $gettext("the Images tab");
        case routeNames.serviceViewer:
            return $gettext("the Viewer tab");
        case routeNames.serviceSections:
            return $gettext("the Sections tab");
        case routeNames.library:
            return $gettext("the list of image services");
        default:
            return $gettext("another page");
    }
}

// Resolves to whether to go on: straight away without changes, otherwise
// once the leave dialog has been answered.
function askToLeave(to: RouteLocationNormalized): Promise<boolean> | true {
    if (!hasChanges.value) {
        return true;
    }
    return new Promise((resolve) => {
        pendingLeave.value = { destination: destinationOf(to), resolve };
    });
}

// The dialog can answer twice (Stay, then its own close), so only the
// first answer counts.
function answerLeave(canLeave: boolean): void {
    pendingLeave.value?.resolve(canLeave);
    pendingLeave.value = null;
}

async function saveAndLeave(): Promise<void> {
    if (await save()) {
        answerLeave(true);
    }
}

function warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (hasChanges.value) {
        event.preventDefault();
    }
}

function openSections(): void {
    void router.push({
        name: routeNames.serviceSections,
        params: { serviceId: props.serviceId },
    });
}
</script>

<template>
    <div class="details-tab">
        <div class="details-body">
            <Message
                v-if="formError"
                severity="error"
            >
                {{ formError }}
            </Message>
            <Message
                v-if="error"
                severity="error"
            >
                {{ error }}
            </Message>
            <ServiceCard
                v-model:draft="draft"
                :language-label="languageName(current, current)"
                :image-servers="imageServers"
                :images="images"
                :cover-image-id="service.thumbnail_image"
                :provider="service.provider"
                :errors="errors"
            />
            <Skeleton
                v-if="isLoading && images.length === 0"
                height="12rem"
            />
            <template v-else>
                <OtherFieldsCard
                    :service-fields="fieldNames(serviceFields)"
                    :image-fields="fieldNames(imageFields)"
                    :section-fields="fieldNames(sectionFields)"
                />
                <SectionsLinkCard
                    :top-count="topSectionCount"
                    :count="sections.length"
                    @opened="openSections"
                />
            </template>
        </div>
        <SidePanel
            v-model:hidden="isPanelHidden"
            :label="$gettext('In the manifest')"
            :rail-label="$gettext('Manifest')"
            :rail-marked="false"
            :hide-title="
                $gettext('Hide this panel, to give the fields more room')
            "
            :show-title="$gettext('Show the manifest panel')"
        >
            <ManifestPanel :json="manifestJson" />
        </SidePanel>
        <LeaveDialog
            :visible="pendingLeave !== null"
            :service-title="serviceTitle"
            :destination="pendingLeave?.destination ?? ''"
            :is-saving="isSaving"
            @left="answerLeave(true)"
            @stayed="answerLeave(false)"
            @save-requested="saveAndLeave"
        />
    </div>
</template>

<style scoped>
.details-tab {
    display: flex;
    flex: 1;
    min-inline-size: 0;
}

.details-tab .details-body {
    display: flex;
    flex: 3 1 60rem;
    flex-direction: column;
    gap: 1.4rem;
    min-inline-size: 0;
    padding: 1.8rem 2.4rem;
}
</style>
