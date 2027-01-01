<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";
import Message from "openvue/message";
import Select from "openvue/select";
import Tab from "openvue/tab";
import TabList from "openvue/tablist";
import Tabs from "openvue/tabs";
import Textarea from "openvue/textarea";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import PartnerServiceDialog from "@/arches_iiif/components/PartnerServiceDialog.vue";

import { ApiError, createService } from "@/arches_iiif/api.ts";
import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { usePendingUploads } from "@/arches_iiif/composables/use-pending-uploads.ts";
import { useServerSetup } from "@/arches_iiif/composables/use-server-setup.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { ADD_IMAGES_QUERY, routeNames } from "@/arches_iiif/route-names.ts";
import {
    ACCEPTED_FILES,
    droppedFiles,
} from "@/arches_iiif/ServicePage/ImagesTab/image-uploads.ts";
import { singleLanguageMap } from "@/arches_iiif/utils/language-map.ts";

const TITLE_INPUT_ID = "new-service-title";
const SUMMARY_INPUT_ID = "new-service-summary";
const SERVER_INPUT_ID = "new-service-server";
const RESOURCE_INPUT_ID = "new-service-resource";
const UPLOAD_TAB = "upload";
const IMPORT_TAB = "import";

const router = useRouter();
const { $gettext, $ngettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();
const servicesChanged = useServicesChanged();
const pendingUploads = usePendingUploads();
const { localServers, needsServer, setup, canAdd } = useServerSetup();

const title = ref("");
const summary = ref("");
const imageServerId = ref<string | null>(null);
const isSaving = ref(false);
const tab = ref<string>(UPLOAD_TAB);
const isAddingPartner = ref(false);
const titleMissing = ref(false);
const fieldErrors = ref<Record<string, string[]>>({});
const formError = ref<string | null>(null);
// Files dropped or chosen: the new service's Add images opens with them.
const files = shallowRef<File[]>([]);
const isDropTarget = ref(false);
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");

// What the administrator's button leads to.
const setUpText = computed((): string =>
    setup.value?.suggested
        ? $gettext(
              "Arches found one in your settings; it takes a minute to test and add.",
          )
        : $gettext("Add one on the Image servers page."),
);

const dropHelp = computed((): string =>
    needsServer.value
        ? $gettext("Available once an image server is set up.")
        : $gettext(
              "JPEG, PNG, TIFF or JPEG 2000, up to 500 MB each. Large images are tiled for deep zoom.",
          ),
);

const filesText = computed((): string =>
    interpolate(
        $ngettext(
            "%{count} image ready. Once the service is created, it opens in Add images to upload.",
            "%{count} images ready. Once the service is created, they open in Add images to upload.",
            files.value.length,
        ),
        { count: files.value.length },
    ),
);

const titleError = computed((): string | null => {
    if (titleMissing.value) {
        return $gettext("Give the service a title.");
    }
    return fieldErrors.value.label?.[0] ?? null;
});

watch(title, () => {
    titleMissing.value = false;
});

// The default server first. Without the list, the service is created with
// no server and one can be picked later.
watch(localServers, (servers) => {
    imageServerId.value = servers[0]?.id ?? null;
});

// The default server is saved as none: the service then follows the
// default, if another server becomes the default later.
function chosenServerId(): string | null {
    const chosen = localServers.value.find(
        (server) => server.id === imageServerId.value,
    );
    return chosen?.is_default ? null : imageServerId.value;
}

async function save(): Promise<void> {
    titleMissing.value = title.value.trim() === "";
    if (titleMissing.value) {
        return;
    }
    isSaving.value = true;
    fieldErrors.value = {};
    formError.value = null;
    try {
        const service = await createService({
            label: singleLanguageMap(title.value, current),
            summary: singleLanguageMap(summary.value, current),
            image_server: chosenServerId(),
        });
        servicesChanged.notify();
        if (files.value.length > 0) {
            pendingUploads.hold(files.value);
            await router.push({
                name: routeNames.serviceImages,
                params: { serviceId: service.id },
                query: { [ADD_IMAGES_QUERY]: "1" },
            });
        } else {
            await router.push({
                name: routeNames.service,
                params: { serviceId: service.id },
            });
        }
    } catch (caught) {
        if (
            caught instanceof ApiError &&
            Object.keys(caught.fields).length > 0
        ) {
            fieldErrors.value = caught.fields;
        }
        formError.value =
            caught instanceof Error ? caught.message : String(caught);
    } finally {
        isSaving.value = false;
    }
}

function addFiles(chosen: File[]): void {
    if (chosen.length > 0 && !needsServer.value) {
        files.value = [...files.value, ...chosen];
    }
}

function openFilePicker(): void {
    (fileInput.value as HTMLInputElement).click();
}

function choose(event: Event): void {
    const input = event.target as HTMLInputElement;
    addFiles(Array.from(input.files as FileList));
    // So choosing the same file again still counts as a change.
    input.value = "";
}

function drop(event: DragEvent): void {
    isDropTarget.value = false;
    addFiles(droppedFiles(event));
}
</script>

<template>
    <main class="new-service-page">
        <div class="page-intro">
            <nav
                class="crumbs"
                :aria-label="$gettext('Breadcrumb')"
            >
                <router-link :to="{ name: routeNames.library }">
                    {{ $gettext("Image services") }}
                </router-link>
                <span
                    class="separator"
                    aria-hidden="true"
                    >/</span
                >
                <span>{{ $gettext("New") }}</span>
            </nav>
            <h1 class="title">{{ $gettext("New image service") }}</h1>
        </div>

        <Tabs
            v-model:value="tab"
            class="source-tabs"
        >
            <TabList>
                <Tab :value="UPLOAD_TAB">{{ $gettext("Upload images") }}</Tab>
                <Tab :value="IMPORT_TAB">
                    {{ $gettext("Import a manifest by URL") }}
                </Tab>
            </TabList>
        </Tabs>

        <section
            v-if="tab === IMPORT_TAB"
            class="partner-option"
            :aria-label="$gettext('Import a manifest by URL')"
        >
            <strong class="partner-option-title">{{
                $gettext("Add a partner’s IIIF service")
            }}</strong>
            <span class="partner-option-text">{{
                $gettext(
                    "Paste the address of another organization’s IIIF manifest, or a IIIF link copied from a viewer. Link to it, read only, or make an editable copy. Its images stay on their image server, so you don’t need one of your own.",
                )
            }}</span>
            <div class="partner-option-actions">
                <Button
                    as="router-link"
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    :to="{ name: routeNames.library }"
                />
                <Button
                    :label="$gettext('Add a partner’s service')"
                    @click="isAddingPartner = true"
                />
            </div>
        </section>

        <div
            v-else
            class="columns"
        >
            <section
                class="images"
                :aria-label="$gettext('Images')"
            >
                <div
                    class="drop-area"
                    :class="{
                        waiting: needsServer,
                        'drop-target': isDropTarget,
                    }"
                    @dragover.prevent="isDropTarget = !needsServer"
                    @dragleave="isDropTarget = false"
                    @drop.prevent="drop"
                >
                    <input
                        ref="fileInput"
                        class="file-input"
                        type="file"
                        multiple
                        :accept="ACCEPTED_FILES"
                        :aria-label="$gettext('Choose image files')"
                        @change="choose"
                    />
                    <i
                        class="pi pi-cloud-upload drop-area-icon"
                        aria-hidden="true"
                    />
                    <p class="drop-area-title">
                        {{ $gettext("Drop images here") }}
                    </p>
                    <p class="drop-area-help">{{ dropHelp }}</p>
                    <Button
                        variant="outlined"
                        :label="$gettext('Choose files')"
                        :disabled="needsServer || isSaving"
                        @click="openFilePicker"
                    />
                    <div
                        v-if="files.length > 0"
                        class="chosen-files"
                        role="status"
                    >
                        <span>{{ filesText }}</span>
                        <ul>
                            <li
                                v-for="(file, index) in files"
                                :key="index"
                            >
                                {{ file.name }}
                            </li>
                        </ul>
                        <button
                            class="clear-files"
                            type="button"
                            @click="files = []"
                        >
                            {{ $gettext("Clear") }}
                        </button>
                    </div>
                </div>
                <aside
                    v-if="needsServer"
                    class="partner-option"
                >
                    <strong class="partner-option-title">{{
                        $gettext("Linking a partner’s manifest instead?")
                    }}</strong>
                    <span class="partner-option-text">{{
                        $gettext(
                            "That doesn’t need an image server: the partner’s manifest already points at their own.",
                        )
                    }}</span>
                    <Button
                        variant="outlined"
                        size="small"
                        :label="$gettext('Add a partner’s service')"
                        @click="isAddingPartner = true"
                    />
                </aside>
            </section>

            <form
                class="details"
                novalidate
                :aria-label="$gettext('Service details')"
                @submit.prevent="save"
            >
                <h2 class="details-title">
                    {{ $gettext("Service details") }}
                </h2>

                <Message
                    v-if="formError"
                    severity="error"
                >
                    {{ formError }}
                </Message>

                <div class="field">
                    <label :for="TITLE_INPUT_ID">{{ $gettext("Title") }}</label>
                    <InputText
                        :id="TITLE_INPUT_ID"
                        v-model="title"
                        required
                        :invalid="titleError !== null"
                        :aria-describedby="
                            titleError ? `${TITLE_INPUT_ID}-error` : undefined
                        "
                    />
                    <Message
                        v-if="titleError"
                        :id="`${TITLE_INPUT_ID}-error`"
                        severity="error"
                        variant="simple"
                        size="small"
                    >
                        {{ titleError }}
                    </Message>
                </div>

                <div class="field">
                    <label :for="SUMMARY_INPUT_ID">{{
                        $gettext("Summary")
                    }}</label>
                    <Textarea
                        :id="SUMMARY_INPUT_ID"
                        v-model="summary"
                        rows="3"
                        auto-resize
                        :placeholder="$gettext('What do these images show?')"
                    />
                </div>

                <div
                    v-if="needsServer"
                    class="field"
                >
                    <span class="field-label">{{
                        $gettext("Image server")
                    }}</span>
                    <div
                        class="needs-server"
                        role="alert"
                    >
                        <strong>{{
                            $gettext(
                                "Uploading images needs an image server, and none is set up yet.",
                            )
                        }}</strong>
                        <span
                            v-if="canAdd"
                            class="needs-server-row"
                        >
                            <Button
                                as="router-link"
                                class="set-up"
                                size="small"
                                :label="$gettext('Set up an image server')"
                                :to="{ name: routeNames.imageServers }"
                            />
                            <span class="needs-server-text">{{
                                setUpText
                            }}</span>
                        </span>
                        <span
                            v-else
                            class="needs-server-row"
                        >
                            <LaterFeature
                                :message="laterFeatures.askAdministrator"
                            >
                                <Button
                                    size="small"
                                    variant="outlined"
                                    :label="$gettext('Ask an administrator')"
                                    :disabled="true"
                                />
                            </LaterFeature>
                            <span class="needs-server-text">{{
                                $gettext("Only administrators can add one.")
                            }}</span>
                        </span>
                    </div>
                </div>
                <div
                    v-else
                    class="field"
                >
                    <label :for="SERVER_INPUT_ID">{{
                        $gettext("Image server")
                    }}</label>
                    <Select
                        v-model="imageServerId"
                        option-label="name"
                        option-value="id"
                        :input-id="SERVER_INPUT_ID"
                        :options="localServers"
                        :disabled="localServers.length === 0"
                        :placeholder="$gettext('No image server is set up yet')"
                    />
                    <router-link
                        class="manage-servers"
                        :to="{ name: routeNames.imageServers }"
                    >
                        {{ $gettext("Manage image servers") }}
                    </router-link>
                </div>

                <div class="field">
                    <label :for="RESOURCE_INPUT_ID">{{
                        $gettext("Link to a resource (optional)")
                    }}</label>
                    <LaterFeature
                        class="resource-link"
                        :message="laterFeatures.resourceLinks"
                    >
                        <InputText
                            :id="RESOURCE_INPUT_ID"
                            :placeholder="$gettext('Search resources…')"
                            :disabled="true"
                        />
                    </LaterFeature>
                </div>

                <p class="note">
                    {{
                        $gettext(
                            "You can add languages, rights and metadata after the service is created.",
                        )
                    }}
                </p>

                <div class="actions">
                    <Button
                        as="router-link"
                        variant="outlined"
                        :label="$gettext('Cancel')"
                        :to="{ name: routeNames.library }"
                    />
                    <Button
                        type="submit"
                        :label="$gettext('Create image service')"
                        :loading="isSaving"
                        :disabled="needsServer"
                    />
                    <span
                        v-if="needsServer"
                        class="create-note"
                    >
                        {{ $gettext("Needs an image server") }}
                    </span>
                </div>
            </form>
        </div>

        <PartnerServiceDialog v-model:visible="isAddingPartner" />
    </main>
</template>

<style scoped>
.new-service-page {
    display: flex;
    flex-direction: column;
    gap: 2rem;
    inline-size: 100%;
    max-inline-size: 120rem;
    margin-inline: auto;
    padding: 2.4rem 2.8rem 4rem;
}

.new-service-page .page-intro {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.new-service-page .page-intro .crumbs {
    display: flex;
    gap: 0.4rem;
}

.new-service-page .page-intro .crumbs a {
    text-decoration: none;
}

.new-service-page .page-intro .crumbs .separator {
    color: var(--p-text-muted-color);
}

.new-service-page .page-intro .title {
    font-size: 2.2rem;
}

.new-service-page .source-tabs :deep(.p-tablist-tab-list) {
    gap: 2.4rem;
    background: transparent;
}

.new-service-page .source-tabs :deep(.p-tab) {
    color: var(--p-text-muted-color);
}

.new-service-page .source-tabs :deep(.p-tab-active) {
    color: var(--p-highlight-color);
    font-weight: 600;
}

.new-service-page .columns {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 2rem;
}

.new-service-page .images {
    display: flex;
    flex: 999 1 52rem;
    flex-direction: column;
    gap: 1.4rem;
    min-inline-size: 0;
}

.new-service-page .images .drop-area {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    padding: 3.6rem 2.4rem;
    border: 0.2rem dashed var(--p-primary-300);
    border-radius: var(--p-content-border-radius);
    background: var(--p-primary-50);
    text-align: center;
}

.new-service-page .images .drop-area .drop-area-icon {
    color: var(--p-primary-color);
    font-size: 2.8rem;
}

.new-service-page .images .drop-area .drop-area-title {
    font-size: 1.4rem;
    font-weight: 600;
}

.new-service-page .images .drop-area .drop-area-help,
.new-service-page .details .note,
.new-service-page .details .manage-servers {
    color: var(--p-text-muted-color);
}

.new-service-page .details {
    display: flex;
    flex: 1 1 34rem;
    flex-direction: column;
    gap: 1.6rem;
    padding: 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
}

.new-service-page .details .details-title {
    font-size: 1.6rem;
}

.new-service-page .details .field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.new-service-page .details .field label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.new-service-page .details .field .manage-servers,
.new-service-page .details .note {
    font-size: 1.2rem;
}

.new-service-page .details .field .resource-link,
.new-service-page .details .field .resource-link :deep(input) {
    inline-size: 100%;
}

.new-service-page .details .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 1rem;
    padding-block-start: 1.6rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.new-service-page .details .actions .create-note {
    flex-basis: 100%;
    text-align: end;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.new-service-page .details .field .field-label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.new-service-page .details .needs-server {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1.2rem 1.4rem;
    border-radius: var(--p-content-border-radius);
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
}

.new-service-page .details .needs-server .needs-server-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.new-service-page .details .needs-server .needs-server-text {
    color: var(--p-text-color);
}

.new-service-page .details .needs-server :deep(a.p-button) {
    text-decoration: none;
}

.new-service-page .partner-option {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.8rem;
    padding: 1.6rem 1.8rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.new-service-page .partner-option .partner-option-title {
    font-size: 1.4rem;
}

.new-service-page .partner-option .partner-option-text {
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
}

.new-service-page .partner-option .partner-option-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
}

.new-service-page .partner-option .partner-option-actions :deep(a.p-button) {
    text-decoration: none;
}

.new-service-page .images .drop-area.drop-target {
    border-color: var(--p-primary-color);
    background: var(--p-primary-100);
}

.new-service-page .images .drop-area .file-input {
    display: none;
}

.new-service-page .images .chosen-files {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    font-size: 1.3rem;
}

.new-service-page .images .chosen-files ul {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4rem 1rem;
    margin: 0;
    padding: 0;
    color: var(--p-text-muted-color);
    list-style: none;
}

.new-service-page .images .clear-files {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.new-service-page .images .clear-files:hover {
    text-decoration: underline;
}

.new-service-page .images .drop-area.waiting {
    opacity: 0.45;
}

.new-service-page .details .actions :deep(a.p-button) {
    text-decoration: none;
}
</style>
