<script setup lang="ts">
import { computed, reactive, ref, watch, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";
import IconField from "openvue/iconfield";
import InputIcon from "openvue/inputicon";
import InputText from "openvue/inputtext";
import Select from "openvue/select";

import CheckList from "@/arches_iiif/components/CheckList.vue";
import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { fetchImageServer } from "@/arches_iiif/api.ts";
import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useServerWording } from "@/arches_iiif/ImageServersPage/composables/use-server-wording.ts";
import {
    changesOf,
    draftOf,
} from "@/arches_iiif/ImageServersPage/server-draft.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { CheckItem } from "@/arches_iiif/components/CheckList.vue";
import type { ImageServer, ImageServerChanges } from "@/arches_iiif/types.ts";

interface Tag {
    label: string;
    kind: "primary" | "secondary" | "warn";
}

interface Capability {
    text: string;
    allowed: boolean;
}

interface UsedRow {
    id: string;
    title: string;
    how: string;
    createdAt: string;
}

type UsedOrder = "a-z" | "z-a" | "newest" | "oldest";

interface Option {
    label: string;
    value: string;
}

const TEST_REQUESTED_EVENT = "test-requested" as const;
const SAVE_REQUESTED_EVENT = "save-requested" as const;
const REMOVE_REQUESTED_EVENT = "remove-requested" as const;
const USED_FILTER_ID = "server-used-filter";
const USED_ORDER_ID = "server-used-order";

// One server: its checks, addresses, what Arches can do there and the
// services that use it. Editable by those who may change servers.
const props = defineProps<{
    server: ImageServer;
    isTesting: boolean;
    isSaving: boolean;
    canChange: boolean;
    canDelete: boolean;
    // The site's host, for the CORS check's wording.
    host: string;
    // Why the last save failed, by field.
    fieldErrors: Record<string, string>;
}>();

const emit = defineEmits<{
    (event: typeof TEST_REQUESTED_EVENT): void;
    (event: typeof SAVE_REQUESTED_EVENT, changes: ImageServerChanges): void;
    (event: typeof REMOVE_REQUESTED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();
const { checkText } = useServerWording();

const draft = reactive(draftOf(props.server));
const used = ref<UsedRow[] | null>(null);
const usedFilter = ref("");
const usedOrder = ref<UsedOrder>("a-z");
// Set when a test started here finishes, until another server is shown.
const testMessage = ref("");

const isPartner = computed((): boolean => props.server.kind === "partner");

const changes = computed((): ImageServerChanges =>
    changesOf(draft, props.server),
);
const isDirty = computed((): boolean => Object.keys(changes.value).length > 0);

const tags = computed((): Tag[] => {
    if (isPartner.value) {
        return [
            { label: $gettext("Partner"), kind: "secondary" },
            { label: $gettext("Read only"), kind: "warn" },
        ];
    }
    const local: Tag[] = [
        { label: $gettext("Managed by Arches"), kind: "primary" },
    ];
    if (props.server.is_default) {
        local.push({
            label: $gettext("Default for new services"),
            kind: "secondary",
        });
    }
    return local;
});

const partnerNote = computed((): string => {
    const reads = $gettext(
        "Arches only reads from this server: it never uploads, changes or deletes images here.",
    );
    const parts = [
        props.server.owner
            ? interpolate($gettext("Hosted by %{owner}."), {
                  owner: props.server.owner,
              })
            : "",
        reads,
        props.server.contact
            ? interpolate($gettext("To change an image, contact %{contact}."), {
                  contact: props.server.contact,
              })
            : "",
    ];
    return parts.filter(Boolean).join(" ");
});

const checks = computed((): CheckItem[] => {
    const found = props.server.last_check ?? [];
    const context = {
        url: props.server.internal_url || props.server.base_url,
        host: props.host,
        checks: found,
    };
    return found.map((check) => ({
        key: check.code,
        level: check.level,
        text: checkText(check, context),
    }));
});

const capabilities = computed((): Capability[] => {
    if (isPartner.value) {
        return [
            { text: $gettext("Serve images"), allowed: true },
            { text: $gettext("Upload: not allowed"), allowed: false },
            { text: $gettext("Delete: not allowed"), allowed: false },
        ];
    }
    return [
        { text: $gettext("Serve images"), allowed: true },
        props.server.upload_directory
            ? { text: $gettext("Upload new images"), allowed: true }
            : { text: $gettext("Upload: no image folder set"), allowed: false },
        {
            text: $gettext("Delete: Arches leaves image files in place"),
            allowed: false,
        },
    ];
});

const usedTitle = computed((): string =>
    props.server.service_count === 0
        ? $gettext("Used by no services")
        : interpolate(
              $ngettext(
                  "Used by %{count} service",
                  "Used by %{count} services",
                  props.server.service_count,
              ),
              { count: props.server.service_count },
          ),
);

const orderOptions = computed((): Option[] => [
    { label: $gettext("A to Z"), value: "a-z" },
    { label: $gettext("Z to A"), value: "z-a" },
    { label: $gettext("Newest first"), value: "newest" },
    { label: $gettext("Oldest first"), value: "oldest" },
]);

// The services using the server, as the filter and order ask.
const shownUsed = computed((): UsedRow[] => {
    const text = usedFilter.value.trim().toLocaleLowerCase(current);
    const rows = (used.value ?? []).filter((row) =>
        row.title.toLocaleLowerCase(current).includes(text),
    );
    const byTitle = (first: UsedRow, second: UsedRow): number =>
        first.title.localeCompare(second.title, current);
    const byAge = (first: UsedRow, second: UsedRow): number =>
        first.createdAt.localeCompare(second.createdAt);
    const compare = {
        "a-z": byTitle,
        "z-a": (first: UsedRow, second: UsedRow) => byTitle(second, first),
        newest: (first: UsedRow, second: UsedRow) => byAge(second, first),
        oldest: byAge,
    }[usedOrder.value];
    return [...rows].sort(compare);
});

const isFilteredOut = computed(
    (): boolean =>
        usedFilter.value.trim() !== "" && shownUsed.value.length === 0,
);

const noMatchText = computed((): string =>
    interpolate($gettext("No services match “%{filter}”."), {
        filter: usedFilter.value.trim(),
    }),
);

const apiOptions = computed((): Option[] => [
    { label: $gettext("Image API 3"), value: "3" },
    { label: $gettext("Image API 2"), value: "2" },
]);

const isInUse = computed((): boolean => props.server.service_count > 0);

const removeTitle = computed((): string => {
    if (!props.canDelete) {
        return $gettext("Only administrators can remove image servers.");
    }
    return isInUse.value
        ? $gettext("Move its services to another server first")
        : $gettext("Remove this server");
});

const saveTitle = computed((): string =>
    props.canChange
        ? ""
        : $gettext("Only administrators can change image servers."),
);

// A new server, or the same one saved: start from what it holds now. A
// test's result doesn't undo edits not saved yet.
watch(
    () => props.server,
    (server, previous) => {
        if (server.id !== previous.id || !isDirty.value) {
            Object.assign(draft, draftOf(server));
        }
        if (server.id !== previous.id) {
            testMessage.value = "";
            usedFilter.value = "";
        }
    },
);

watch(
    () => props.isTesting,
    (isTesting, wasTesting) => {
        if (wasTesting && !isTesting) {
            const attention = checks.value.filter(
                (check) => check.level !== "passed",
            ).length;
            testMessage.value =
                attention === 0
                    ? $gettext("All checks passed just now")
                    : interpolate(
                          $ngettext(
                              "%{count} check needs attention",
                              "%{count} checks need attention",
                              attention,
                          ),
                          { count: attention },
                      );
        }
    },
);

watchEffect(async () => {
    const serverId = props.server.id;
    void props.server.service_count;
    used.value = null;
    try {
        const detail = await fetchImageServer(serverId);
        if (serverId === props.server.id) {
            used.value = detail.services.map((service) => ({
                id: service.id,
                createdAt: service.created_at,
                title:
                    textIn(service.label, current) ||
                    $gettext("Untitled image service"),
                how:
                    service.image_count === 0
                        ? $gettext("Set as its server")
                        : interpolate(
                              $ngettext(
                                  "%{count} image here",
                                  "%{count} images here",
                                  service.image_count,
                              ),
                              { count: service.image_count },
                          ),
            }));
        }
    } catch {
        // The count above still says how many; the list is a convenience.
        used.value = [];
    }
});

// Empties the filter and puts the cursor back in it. The button shows only
// beside the input, so the input is there.
function clearUsedFilter(): void {
    usedFilter.value = "";
    (document.getElementById(USED_FILTER_ID) as HTMLInputElement).focus();
}
</script>

<template>
    <section
        class="server-details"
        :aria-label="$gettext('Server details')"
    >
        <div class="summary">
            <div class="title-row">
                <h2>{{ props.server.name }}</h2>
                <span
                    v-for="tag in tags"
                    :key="tag.label"
                    class="server-tag"
                    :class="tag.kind"
                >
                    {{ tag.label }}
                </span>
            </div>
            <div
                v-if="isPartner"
                class="partner-note"
                role="note"
            >
                {{ partnerNote }}
            </div>

            <div class="block">
                <h3>{{ $gettext("Connection") }}</h3>
                <CheckList
                    v-if="checks.length"
                    :checks="checks"
                />
                <span
                    v-else
                    class="muted"
                >
                    {{ $gettext("Not tested yet.") }}
                </span>
            </div>
        </div>

        <div class="fields">
            <label class="field">
                <span>{{
                    isPartner ? $gettext("Name in Arches") : $gettext("Name")
                }}</span>
                <InputText
                    v-model="draft.name"
                    :readonly="!props.canChange"
                    :invalid="!!props.fieldErrors.name"
                />
                <span
                    v-if="props.fieldErrors.name"
                    class="error"
                >
                    {{ props.fieldErrors.name }}
                </span>
                <span
                    v-else-if="isPartner"
                    class="hint"
                >
                    {{ $gettext("Only used inside Arches") }}
                </span>
            </label>
            <label
                v-if="isPartner"
                class="field"
            >
                <span>{{ $gettext("Owner") }}</span>
                <InputText
                    v-model="draft.owner"
                    :readonly="!props.canChange"
                />
            </label>
            <label
                v-else
                class="field"
            >
                <span>{{ $gettext("Internal URL") }}</span>
                <InputText
                    v-model="draft.internal_url"
                    class="mono"
                    :readonly="!props.canChange"
                    :invalid="!!props.fieldErrors.internal_url"
                />
                <span
                    v-if="props.fieldErrors.internal_url"
                    class="error"
                >
                    {{ props.fieldErrors.internal_url }}
                </span>
                <span
                    v-else
                    class="hint"
                >
                    {{
                        $gettext(
                            "How Arches reaches the server, if not at its public URL",
                        )
                    }}
                </span>
            </label>
            <label class="field">
                <span>{{
                    isPartner ? $gettext("Base URL") : $gettext("Public URL")
                }}</span>
                <InputText
                    v-model="draft.base_url"
                    class="mono"
                    :readonly="!props.canChange"
                    :invalid="!!props.fieldErrors.base_url"
                />
                <span
                    v-if="props.fieldErrors.base_url"
                    class="error"
                >
                    {{ props.fieldErrors.base_url }}
                </span>
                <span
                    v-else
                    class="hint"
                >
                    {{
                        isPartner
                            ? $gettext(
                                  "Images are requested straight from here",
                              )
                            : $gettext(
                                  "What viewers and manifests use. Images already added keep their address.",
                              )
                    }}
                </span>
            </label>
            <label
                v-if="isPartner"
                class="field"
            >
                <span>{{ $gettext("Contact") }}</span>
                <InputText
                    v-model="draft.contact"
                    :readonly="!props.canChange"
                />
                <span class="hint">
                    {{ $gettext("Who to ask about changes") }}
                </span>
            </label>
            <label
                v-else
                class="field"
            >
                <span>{{ $gettext("Images are stored in") }}</span>
                <InputText
                    v-model="draft.upload_directory"
                    class="mono"
                    :readonly="!props.canChange"
                    :invalid="!!props.fieldErrors.upload_directory"
                />
                <span
                    v-if="props.fieldErrors.upload_directory"
                    class="error"
                >
                    {{ props.fieldErrors.upload_directory }}
                </span>
                <span
                    v-else
                    class="hint"
                >
                    {{
                        $gettext(
                            "Where new uploads go. Leave it empty if this server doesn’t take uploads.",
                        )
                    }}
                </span>
            </label>
            <label class="field">
                <span>{{ $gettext("Image API version") }}</span>
                <Select
                    v-model="draft.api_version"
                    option-label="label"
                    option-value="value"
                    :options="apiOptions"
                    :disabled="!props.canChange"
                />
                <span class="hint">
                    {{ $gettext("The version manifests ask this server for") }}
                </span>
            </label>
            <div
                v-if="!isPartner"
                class="field default-field"
            >
                <span>{{ $gettext("Default for new services") }}</span>
                <span class="checkbox-row">
                    <Checkbox
                        v-model="draft.is_default"
                        input-id="server-default"
                        :binary="true"
                        :disabled="!props.canChange"
                    />
                    <label for="server-default">
                        {{
                            $gettext("New uploads go here when none is chosen")
                        }}
                    </label>
                </span>
            </div>
            <div
                v-if="isPartner"
                class="field"
            >
                <span>{{ $gettext("Login") }}</span>
                <LaterFeature :message="laterFeatures.partnerLogin">
                    <InputText
                        :model-value="$gettext('None')"
                        :disabled="true"
                        :aria-label="$gettext('Login')"
                    />
                </LaterFeature>
                <span class="hint">
                    {{ $gettext("Or API token, or IIIF Authentication") }}
                </span>
            </div>
            <div
                v-if="isPartner"
                class="field"
            >
                <span>{{ $gettext("Check it every") }}</span>
                <LaterFeature :message="laterFeatures.scheduledChecks">
                    <InputText
                        :model-value="$gettext('Day')"
                        :disabled="true"
                        :aria-label="$gettext('Check it every')"
                    />
                </LaterFeature>
                <span class="hint">
                    {{ $gettext("Warns you if it goes offline") }}
                </span>
            </div>
        </div>

        <div class="block">
            <h3>{{ $gettext("What Arches can do here") }}</h3>
            <ul class="capabilities">
                <li
                    v-for="capability in capabilities"
                    :key="capability.text"
                    :class="{ allowed: capability.allowed }"
                >
                    <span
                        class="capability-icon"
                        aria-hidden="true"
                    >
                        {{ capability.allowed ? "✓" : "–" }}
                    </span>
                    <span>{{ capability.text }}</span>
                </li>
            </ul>
        </div>

        <div class="block">
            <div class="used-header">
                <h3>{{ usedTitle }}</h3>
                <template v-if="props.server.service_count > 1">
                    <IconField class="used-filter">
                        <InputIcon class="pi pi-filter" />
                        <InputText
                            :id="USED_FILTER_ID"
                            v-model="usedFilter"
                            type="search"
                            size="small"
                            :placeholder="$gettext('Filter services')"
                            :aria-label="$gettext('Filter the services')"
                        />
                        <InputIcon
                            v-if="usedFilter !== ''"
                            class="clear-filter"
                        >
                            <button
                                type="button"
                                :title="$gettext('Clear the filter')"
                                :aria-label="$gettext('Clear the filter')"
                                @click="clearUsedFilter"
                            >
                                <i
                                    class="pi pi-times"
                                    aria-hidden="true"
                                />
                            </button>
                        </InputIcon>
                    </IconField>
                    <span class="used-order">
                        <label :for="USED_ORDER_ID">
                            {{ $gettext("Order") }}
                        </label>
                        <Select
                            v-model="usedOrder"
                            class="order-select"
                            option-label="label"
                            option-value="value"
                            size="small"
                            :input-id="USED_ORDER_ID"
                            :options="orderOptions"
                        />
                    </span>
                </template>
            </div>
            <span
                v-if="props.server.service_count === 0"
                class="muted"
            >
                {{ $gettext("No services use this server yet.") }}
            </span>
            <span
                v-else-if="isFilteredOut"
                class="muted no-match"
            >
                {{ noMatchText }}
            </span>
            <ul
                v-else-if="used"
                class="used-list"
            >
                <li
                    v-for="row in shownUsed"
                    :key="row.id"
                >
                    <router-link
                        :to="{
                            name: routeNames.service,
                            params: { serviceId: row.id },
                        }"
                    >
                        {{ row.title }}
                    </router-link>
                    <span class="muted">{{ row.how }}</span>
                </li>
            </ul>
        </div>

        <div class="actions">
            <Button
                variant="outlined"
                :label="$gettext('Test connection')"
                :loading="props.isTesting"
                @click="emit(TEST_REQUESTED_EVENT)"
            />
            <span
                class="test-message"
                role="status"
            >
                {{ props.isTesting ? "" : testMessage }}
            </span>
            <span :title="removeTitle">
                <Button
                    class="remove"
                    variant="outlined"
                    severity="danger"
                    :label="$gettext('Remove')"
                    :disabled="!props.canDelete || isInUse"
                    @click="emit(REMOVE_REQUESTED_EVENT)"
                />
            </span>
            <span :title="saveTitle">
                <Button
                    :label="$gettext('Save')"
                    :loading="props.isSaving"
                    :disabled="!props.canChange || !isDirty"
                    @click="emit(SAVE_REQUESTED_EVENT, changes)"
                />
            </span>
        </div>
    </section>
</template>

<style scoped>
.server-details {
    display: flex;
    flex: 999 1 52rem;
    flex-direction: column;
    gap: 2rem;
    min-inline-size: 0;
    padding: 1.8rem 2.2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

/* The title row sits right over the connection checks. */
.server-details .summary {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}

.server-details .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.server-details h2 {
    flex: 1;
    font-size: 1.7rem;
    overflow-wrap: anywhere;
}

.server-details h3 {
    font-size: 1.3rem;
}

.server-details .server-tag {
    padding: 0.2rem 0.8rem;
    border-radius: 0.2rem;
    font-size: 1.2rem;
    font-weight: 600;
}

.server-details .server-tag.primary {
    background: var(--iiif-tag-primary-background);
    color: var(--iiif-tag-primary-color);
}

.server-details .server-tag.secondary {
    background: var(--iiif-tag-secondary-background);
    color: var(--iiif-tag-secondary-color);
}

.server-details .server-tag.warn {
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
}

.server-details .partner-note {
    padding: 1rem 1.4rem;
    border-radius: 0.4rem;
    background: var(--p-highlight-background);
    font-size: 1.3rem;
}

.server-details .block {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.server-details .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.server-details .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.4rem;
}

.server-details .field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    font-size: 1.2rem;
    font-weight: 600;
}

.server-details .field .hint {
    color: var(--p-text-muted-color);
    font-weight: 400;
}

.server-details .field .error {
    color: var(--p-message-error-color);
    font-weight: 400;
}

.server-details .field :deep(.later-feature),
.server-details .field :deep(.later-feature .p-inputtext) {
    inline-size: 100%;
}

.server-details .mono {
    font-family: ui-monospace, Menlo, monospace;
}

.server-details .checkbox-row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    min-block-size: var(--iiif-control-height);
}

.server-details .checkbox-row label {
    font-weight: 400;
}

.server-details .capabilities {
    display: flex;
    flex-wrap: wrap;
    gap: 1.8rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.server-details .capabilities li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-size: 1.3rem;
}

.server-details .capability-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 1.8rem;
    block-size: 1.8rem;
    border-radius: 50%;
    background: var(--iiif-tag-secondary-background);
    color: var(--iiif-tag-secondary-color);
    font-size: 1.1rem;
    font-weight: 700;
}

.server-details .allowed .capability-icon {
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
}

.server-details .used-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem 1.2rem;
}

.server-details .used-header h3 {
    flex: 1 1 auto;
}

.server-details .used-filter {
    flex: 0 1 24rem;
}

.server-details .used-filter :deep(input) {
    inline-size: 100%;
}

/* The clear button below replaces the browser's own. */
.server-details .used-filter :deep(input::-webkit-search-cancel-button) {
    appearance: none;
}

.server-details .used-filter .clear-filter button {
    display: flex;
    padding: 0.2rem;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--p-text-muted-color);
    cursor: pointer;
}

.server-details .used-filter .clear-filter button:hover {
    background: var(--p-content-hover-background);
    color: var(--p-text-color);
}

.server-details .used-order .order-select {
    padding: 0.2rem;
}

.server-details .used-order {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
}

.server-details .used-order label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.server-details .used-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
}

.server-details .used-list li {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.6rem 0;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    font-size: 1.3rem;
}

.server-details .used-list a {
    flex: 1;
    font-weight: 600;
    text-decoration: none;
}

.server-details .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    padding-block-start: 1.4rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.server-details .test-message {
    flex: 1;
    color: var(--iiif-live-color);
    font-size: 1.2rem;
}
</style>
