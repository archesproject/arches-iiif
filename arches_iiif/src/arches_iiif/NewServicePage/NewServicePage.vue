<script setup lang="ts">
import { computed, ref, watch, watchEffect } from "vue";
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

import {
    ApiError,
    createService,
    fetchImageServers,
} from "@/arches_iiif/api.ts";
import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { singleLanguageMap } from "@/arches_iiif/utils/language-map.ts";

import type { ImageServer } from "@/arches_iiif/types.ts";

const TITLE_INPUT_ID = "new-service-title";
const SUMMARY_INPUT_ID = "new-service-summary";
const SERVER_INPUT_ID = "new-service-server";
const RESOURCE_INPUT_ID = "new-service-resource";
const UPLOAD_TAB = "upload";
const IMPORT_TAB = "import";

const router = useRouter();
const { $gettext, current } = useGettext();
const laterFeatures = useLaterFeatures();
const servicesChanged = useServicesChanged();

const title = ref("");
const summary = ref("");
const imageServerId = ref<string | null>(null);
const localServers = ref<ImageServer[]>([]);
const isSaving = ref(false);
const titleMissing = ref(false);
const fieldErrors = ref<Record<string, string[]>>({});
const formError = ref<string | null>(null);

const titleError = computed((): string | null => {
    if (titleMissing.value) {
        return $gettext("Give the service a title.");
    }
    return fieldErrors.value.label?.[0] ?? null;
});

watch(title, () => {
    titleMissing.value = false;
});

watchEffect(async () => {
    try {
        const servers = await fetchImageServers();
        localServers.value = servers.filter(
            (server) => server.kind === "local",
        );
        const preferred =
            localServers.value.find((server) => server.is_default) ??
            localServers.value[0];
        imageServerId.value = preferred?.id ?? null;
    } catch {
        // The server choice is optional: without the list, the service is
        // created with no server and one can be picked later.
        localServers.value = [];
    }
});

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
            image_server: imageServerId.value,
        });
        servicesChanged.notify();
        await router.push({
            name: routeNames.service,
            params: { serviceId: service.id },
        });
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
            class="source-tabs"
            :value="UPLOAD_TAB"
        >
            <TabList>
                <Tab :value="UPLOAD_TAB">{{ $gettext("Upload images") }}</Tab>
                <Tab
                    v-tooltip.bottom="laterFeatures.partnerServices"
                    :value="IMPORT_TAB"
                    :disabled="true"
                >
                    {{ $gettext("Import a manifest by URL") }}
                </Tab>
            </TabList>
        </Tabs>

        <div class="columns">
            <section
                class="images"
                :aria-label="$gettext('Images')"
            >
                <div class="drop-area">
                    <i
                        class="pi pi-cloud-upload drop-area-icon"
                        aria-hidden="true"
                    />
                    <p class="drop-area-title">
                        {{ $gettext("Drop images here") }}
                    </p>
                    <p class="drop-area-help">
                        {{
                            $gettext(
                                "JPEG, PNG, TIFF or JPEG 2000, up to 500 MB each. Large images are tiled for deep zoom.",
                            )
                        }}
                    </p>
                    <LaterFeature :message="laterFeatures.upload">
                        <Button
                            variant="outlined"
                            :label="$gettext('Choose files')"
                            :disabled="true"
                        />
                    </LaterFeature>
                </div>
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

                <div class="field">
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
                    />
                </div>
            </form>
        </div>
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

.new-service-page .details .actions :deep(a.p-button) {
    text-decoration: none;
}
</style>
