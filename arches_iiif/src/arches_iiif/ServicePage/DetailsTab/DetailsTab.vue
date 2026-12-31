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

import DeleteServiceDialog from "@/arches_iiif/components/DeleteServiceDialog.vue";
import DeleteServiceCard from "@/arches_iiif/ServicePage/DetailsTab/components/DeleteServiceCard.vue";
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
import { useServiceDeletion } from "@/arches_iiif/composables/use-service-deletion.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import { useFieldEditing } from "@/arches_iiif/ServicePage/DetailsTab/composables/use-field-editing.ts";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { manifestPreview } from "@/arches_iiif/ServicePage/DetailsTab/manifest-preview.ts";
import {
    changesFrom,
    draftHints,
    draftOf,
    textValuesOf,
} from "@/arches_iiif/ServicePage/DetailsTab/service-draft.ts";
import {
    useHoldsLanguage,
    useService,
} from "@/arches_iiif/ServicePage/service-context.ts";
import { useSourceWording } from "@/arches_iiif/ServicePage/composables/use-source-wording.ts";
import { singleLanguageMap, textIn } from "@/arches_iiif/utils/language-map.ts";

import type { RouteLocationNormalized } from "vue-router";

import type {
    DraftHints,
    ServiceDraft,
} from "@/arches_iiif/ServicePage/DetailsTab/service-draft.ts";
import type {
    ImageServer,
    LanguageMap,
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
const { hostOf } = useSourceWording();
const {
    service: loadedService,
    applyService,
    edits,
    filters,
    isReadOnly,
    editingLanguage,
} = useService();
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
const {
    rows: fieldRows,
    errors: fieldRowErrors,
    hasChanges: fieldsHaveChanges,
    add: addFieldRow,
    remove: removeFieldRow,
    restore: restoreFieldRow,
    save: saveFields,
} = useFieldEditing(
    toRef(props, "serviceId"),
    { service: serviceFields, image: imageFields, section: sectionFields },
    serviceFieldValues,
    editingLanguage,
);
const deletion = useServiceDeletion(goToLibrary);

// The service page shows a tab only once its service has loaded.
const service = computed((): Service => loadedService.value as Service);

const draft = ref<ServiceDraft>(draftOf(service.value, editingLanguage.value));
const allServers = ref<ImageServer[]>([]);
const isSaving = ref(false);
const fieldErrors = ref<Record<string, string>>({});
const formError = ref("");
const pendingLeave = ref<PendingLeave | null>(null);
// Once deleted, leaving loses nothing.
const isDeleted = ref(false);

const changes = computed((): ServiceChanges =>
    changesFrom(draft.value, service.value, editingLanguage.value),
);

const titleError = computed((): string =>
    draft.value.title.trim() === ""
        ? $gettext("Give the service a title.")
        : "",
);

const serviceHasChanges = computed(
    (): boolean => Object.keys(changes.value).length > 0,
);

const hasChanges = computed(
    (): boolean => serviceHasChanges.value || fieldsHaveChanges.value,
);

const languageValues = computed((): LanguageMap[] =>
    textValuesOf(service.value),
);

const hints = computed((): DraftHints =>
    draftHints(service.value, editingLanguage.value, current),
);

// Saving waits for a title and for every field to have a name.
const isComplete = computed(
    (): boolean =>
        titleError.value === "" &&
        Object.keys(fieldRowErrors.value).length === 0,
);

// What the header's Save offers to save.
const canSave = computed((): boolean => hasChanges.value && isComplete.value);

const errors = computed((): Record<string, string> => ({
    ...fieldErrors.value,
    ...(titleError.value ? { label: titleError.value } : {}),
}));

// The partner's server a linked service's images are on. A linked
// service has no image server of its own: nothing is uploaded to it.
const partnerServerId = computed(
    (): string | null =>
        (isReadOnly.value && hostOf(service.value.source_servers)?.id) || null,
);

// The local servers, and the service's own or its images' if it is a
// partner's.
const imageServers = computed((): ImageServer[] =>
    allServers.value.filter(
        (server) =>
            server.kind === "local" ||
            server.id === service.value.image_server ||
            server.id === partnerServerId.value,
    ),
);

const serviceTitle = computed(
    (): string =>
        textIn(service.value.label, current) ||
        $gettext("Untitled image service"),
);

const manifestJson = computed((): string => {
    const changed: Service = { ...service.value, ...changes.value };
    // The service's fields as edited, in the language shown.
    const metadata = fieldRows.value
        .filter((row) => row.level === "service" && !row.isDeleted)
        .map((row) => ({
            label: singleLanguageMap(row.name, editingLanguage.value),
            value: singleLanguageMap(row.value, editingLanguage.value),
        }));
    return JSON.stringify(
        manifestPreview(changed, images.value, metadata),
        null,
        JSON_INDENT,
    );
});

const filledCounts = computed((): Record<string, number> =>
    Object.fromEntries(
        [...imageFields.value, ...sectionFields.value].map((field) => [
            field.id,
            field.filled_count,
        ]),
    ),
);

const topSectionCount = computed(
    (): number =>
        sections.value.filter((section) => section.parent === null).length,
);

const fieldCount = computed(
    (): number =>
        serviceFields.value.length +
        imageFields.value.length +
        sectionFields.value.length,
);

const isPanelHidden = ref(false);

useHoldsLanguage(hasChanges);

watch(
    () => [service.value.id, service.value.updated_at, editingLanguage.value],
    () => {
        draft.value = draftOf(service.value, editingLanguage.value);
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

// Saves the Service card, then the Other fields step by step. A failure
// stops there; what was saved stays saved.
async function save(): Promise<boolean> {
    if (!isComplete.value) {
        return false;
    }
    isSaving.value = true;
    formError.value = "";
    try {
        if (serviceHasChanges.value) {
            const saved = await updateService(props.serviceId, changes.value);
            applyService(saved);
            fieldErrors.value = {};
        }
        const fieldsError = await saveFields();
        if (fieldsError) {
            formError.value = fieldsError;
            return false;
        }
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
    if (!hasChanges.value || isDeleted.value) {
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

function changeFieldRow(
    key: string,
    text: { name?: string; value?: string },
): void {
    fieldRows.value = fieldRows.value.map((row) =>
        row.key === key ? { ...row, ...text } : row,
    );
}

function showMissing(fieldId: string): void {
    Object.assign(filters, noFilters(), { missingKey: `field:${fieldId}` });
    void router.push({
        name: routeNames.serviceImages,
        params: { serviceId: props.serviceId },
    });
}

function requestDelete(): void {
    deletion.request({
        serviceId: props.serviceId,
        title: serviceTitle.value,
        imageCount: service.value.image_count,
        publishedVersion: service.value.published_version,
    });
}

async function goToLibrary(): Promise<void> {
    isDeleted.value = true;
    await router.push({ name: routeNames.library });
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
                :language-values="languageValues"
                :hints="hints"
                :image-servers="imageServers"
                :images="images"
                :cover-image-id="service.thumbnail_image"
                :site-provider="service.site_provider"
                :errors="errors"
                :read-only="isReadOnly"
                :partner-server-id="partnerServerId"
            />
            <Skeleton
                v-if="isLoading && images.length === 0"
                height="12rem"
            />
            <template v-else>
                <OtherFieldsCard
                    :rows="fieldRows"
                    :errors="fieldRowErrors"
                    :filled-counts="filledCounts"
                    :image-count="images.length"
                    :section-count="sections.length"
                    :read-only="isReadOnly"
                    @row-changed="changeFieldRow($event.key, $event)"
                    @row-added="addFieldRow($event.level)"
                    @row-removed="removeFieldRow($event.key)"
                    @row-restored="restoreFieldRow($event.key)"
                    @missing-requested="showMissing($event.fieldId)"
                />
                <SectionsLinkCard
                    :top-count="topSectionCount"
                    :count="sections.length"
                    :read-only="isReadOnly"
                    @opened="openSections"
                />
                <DeleteServiceCard
                    :image-count="service.image_count"
                    :section-count="sections.length"
                    :field-count="fieldCount"
                    :published-version="service.published_version"
                    :annotated-image-count="service.annotations.image_count"
                    :annotated-resource-count="
                        service.annotations.resource_count
                    "
                    @delete-requested="requestDelete"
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
            <ManifestPanel
                :json="manifestJson"
                :read-only="isReadOnly"
            />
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
        <DeleteServiceDialog
            :visible="deletion.target.value !== null"
            :title="serviceTitle"
            :image-count="service.image_count"
            :published-version="service.published_version"
            :is-deleting="deletion.isDeleting.value"
            @confirmed="deletion.confirm"
            @cancelled="deletion.cancel"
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
