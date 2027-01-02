<script setup lang="ts">
import { computed, ref, useTemplateRef, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import IconField from "openvue/iconfield";
import InputIcon from "openvue/inputicon";
import InputText from "openvue/inputtext";
import Popover from "openvue/popover";
import Select from "openvue/select";
import SelectButton from "openvue/selectbutton";

import { fetchImageServers } from "@/arches_iiif/api.ts";

import type { LibraryLayout } from "@/arches_iiif/LibraryPage/types.ts";
import type {
    ImageServer,
    ServiceOrder,
    ServiceSource,
    ServiceStatus,
} from "@/arches_iiif/types.ts";
import type { EditedWithin } from "@/arches_iiif/utils/library-query.ts";

interface SearchInput {
    $el: HTMLInputElement;
}

// A filter that is on, as its chip says it.
interface FilterChip {
    key: "status" | "source" | "server" | "edited";
    label: string;
    value: string;
}

const STATUS_SELECT_ID = "library-status";
const SOURCE_SELECT_ID = "library-source";
const SERVER_SELECT_ID = "library-server";
const EDITED_SELECT_ID = "library-edited";
const ORDER_SELECT_ID = "library-order";
const ANY = "any";
const FILTERS_PANEL_ID = "library-filters-panel";

// While services are selected the selection bar takes the search row's
// place (the default slot), and the chips can't be changed: they say what
// "all that match" covers.
const props = defineProps<{
    locked: boolean;
}>();

const search = defineModel<string>("search", { required: true });
const layout = defineModel<LibraryLayout>("layout", { required: true });
// null: any source.
const source = defineModel<ServiceSource | null>("source", { required: true });
// null: any status.
const status = defineModel<ServiceStatus | null>("status", { required: true });
// null: any server. Otherwise a server's id.
const server = defineModel<string | null>("server", { required: true });
// null: any time.
const edited = defineModel<EditedWithin | null>("edited", { required: true });
const order = defineModel<ServiceOrder>("order", { required: true });

const { $gettext, $ngettext, interpolate } = useGettext();

const searchInput = useTemplateRef<SearchInput>("searchInput");
const filtersPanel =
    useTemplateRef<InstanceType<typeof Popover>>("filtersPanel");

const servers = ref<ImageServer[]>([]);
const isPanelOpen = ref(false);

const layoutOptions = computed(() => [
    { label: $gettext("Gallery"), value: "gallery", icon: "pi pi-th-large" },
    { label: $gettext("List"), value: "list", icon: "pi pi-list" },
]);

// The states the library's status line shows, one each.
const statusOptions = computed(() => [
    { label: $gettext("Any status"), value: ANY },
    { label: $gettext("Draft"), value: "draft" },
    { label: $gettext("Published, edits waiting"), value: "waiting" },
    { label: $gettext("Published, up to date"), value: "current" },
    { label: $gettext("Follows a partner"), value: "linked" },
]);

// As for the source: "Any status" is ANY here.
const statusChoice = computed({
    get: (): string => status.value ?? ANY,
    set: (value: string) => {
        status.value = value === ANY ? null : (value as ServiceStatus);
    },
});

// The select can't show null as chosen, so "All" is ANY here.
const sourceChoice = computed({
    get: (): string => source.value ?? ANY,
    set: (value: string) => {
        source.value = value === ANY ? null : (value as ServiceSource);
    },
});

const sourceOptions = computed(() => [
    { label: $gettext("All"), value: ANY },
    { label: $gettext("Hosted here"), value: "hosted" },
    { label: $gettext("Remote (imported)"), value: "remote" },
]);

const serverOptions = computed(() => [
    { label: $gettext("Any server"), value: ANY },
    ...servers.value.map((candidate) => ({
        label: candidate.name,
        value: candidate.id,
    })),
]);

const serverChoice = computed({
    get: (): string => server.value ?? ANY,
    set: (value: string) => {
        server.value = value === ANY ? null : value;
    },
});

const editedOptions = computed(() => [
    { label: $gettext("Any time"), value: ANY },
    { label: $gettext("Today"), value: "day" },
    { label: $gettext("Past 7 days"), value: "week" },
    { label: $gettext("Past 30 days"), value: "month" },
    { label: $gettext("Past 12 months"), value: "year" },
]);

const editedChoice = computed({
    get: (): string => edited.value ?? ANY,
    set: (value: string) => {
        edited.value = value === ANY ? null : (value as EditedWithin);
    },
});

const orderOptions = computed(() => [
    { label: $gettext("Recently edited"), value: "edited" },
    { label: $gettext("Title A to Z"), value: "title" },
    { label: $gettext("Title Z to A"), value: "title-desc" },
    { label: $gettext("Newest first"), value: "newest" },
    { label: $gettext("Oldest first"), value: "oldest" },
    { label: $gettext("Most images"), value: "images" },
]);

const chips = computed((): FilterChip[] => {
    const found: FilterChip[] = [];
    if (status.value !== null) {
        found.push({
            key: "status",
            label: $gettext("Status"),
            value: labelOf(statusOptions.value, status.value),
        });
    }
    if (source.value !== null) {
        found.push({
            key: "source",
            label: $gettext("Source"),
            value: labelOf(sourceOptions.value, source.value),
        });
    }
    if (server.value !== null) {
        found.push({
            key: "server",
            label: $gettext("Server"),
            value: labelOf(serverOptions.value, server.value),
        });
    }
    if (edited.value !== null) {
        found.push({
            key: "edited",
            label: $gettext("Edited"),
            value: labelOf(editedOptions.value, edited.value),
        });
    }
    return found;
});

const filterCountLabel = computed((): string =>
    interpolate(
        $ngettext(
            "%{count} filter on",
            "%{count} filters on",
            chips.value.length,
        ),
        { count: chips.value.length },
    ),
);

watchEffect(async () => {
    try {
        servers.value = await fetchImageServers();
    } catch {
        // Only "Any server" then; the list itself still loads.
        servers.value = [];
    }
});

// Empties the search and puts the cursor back in it. The button shows only
// beside the input, so the input is there.
function clearSearch(): void {
    search.value = "";
    (searchInput.value as SearchInput).$el.focus();
}

function labelOf(
    options: { label: string; value: string }[],
    value: string,
): string {
    return options.find((option) => option.value === value)?.label ?? value;
}

function toggleFiltersPanel(event: Event): void {
    filtersPanel.value?.toggle(event);
}

function closeFiltersPanel(): void {
    filtersPanel.value?.hide();
}

function removeChip(key: FilterChip["key"]): void {
    if (key === "status") {
        status.value = null;
    } else if (key === "source") {
        source.value = null;
    } else if (key === "server") {
        server.value = null;
    } else {
        edited.value = null;
    }
}

// Every filter back to any; the order and layout stay.
function clearFilters(): void {
    search.value = "";
    status.value = null;
    source.value = null;
    server.value = null;
    edited.value = null;
}
</script>

<template>
    <div
        class="library-filters"
        :class="{ 'is-selecting': props.locked }"
    >
        <slot v-if="props.locked" />
        <div
            v-else
            class="search-row"
        >
            <IconField class="search">
                <InputIcon class="pi pi-search" />
                <InputText
                    ref="searchInput"
                    v-model="search"
                    type="search"
                    :placeholder="
                        $gettext('Search titles, summaries, status and source…')
                    "
                    :aria-label="$gettext('Search image services')"
                />
                <InputIcon
                    v-if="search !== ''"
                    class="clear-search"
                >
                    <button
                        type="button"
                        :title="$gettext('Clear the search')"
                        :aria-label="$gettext('Clear the search')"
                        @click="clearSearch"
                    >
                        <i
                            class="pi pi-times"
                            aria-hidden="true"
                        />
                    </button>
                </InputIcon>
            </IconField>

            <button
                class="filters-button"
                type="button"
                aria-haspopup="dialog"
                :aria-controls="FILTERS_PANEL_ID"
                :aria-expanded="isPanelOpen"
                :class="{ 'is-on': chips.length > 0 || isPanelOpen }"
                @click="toggleFiltersPanel"
            >
                <i
                    class="pi pi-filter"
                    aria-hidden="true"
                />
                <span>{{ $gettext("Filters") }}</span>
                <span
                    v-if="chips.length > 0"
                    class="filter-count"
                    :aria-label="filterCountLabel"
                >
                    {{ chips.length }}
                </span>
                <i
                    class="pi pi-chevron-down chevron"
                    aria-hidden="true"
                />
            </button>
            <Popover
                :id="FILTERS_PANEL_ID"
                ref="filtersPanel"
                class="library-filters-panel"
                role="dialog"
                :aria-label="$gettext('Filters')"
                @show="isPanelOpen = true"
                @hide="isPanelOpen = false"
            >
                <div class="filters-panel-body">
                    <div class="filters-panel-fields">
                        <span class="filters-panel-field">
                            <label :for="STATUS_SELECT_ID">{{
                                $gettext("Status")
                            }}</label>
                            <Select
                                v-model="statusChoice"
                                option-label="label"
                                option-value="value"
                                append-to="self"
                                :input-id="STATUS_SELECT_ID"
                                :options="statusOptions"
                            />
                        </span>
                        <span class="filters-panel-field">
                            <label :for="SOURCE_SELECT_ID">{{
                                $gettext("Source")
                            }}</label>
                            <Select
                                v-model="sourceChoice"
                                option-label="label"
                                option-value="value"
                                append-to="self"
                                :input-id="SOURCE_SELECT_ID"
                                :options="sourceOptions"
                            />
                        </span>
                        <span class="filters-panel-field">
                            <label :for="SERVER_SELECT_ID">{{
                                $gettext("Server")
                            }}</label>
                            <Select
                                v-model="serverChoice"
                                option-label="label"
                                option-value="value"
                                append-to="self"
                                :input-id="SERVER_SELECT_ID"
                                :options="serverOptions"
                            />
                        </span>
                        <span class="filters-panel-field">
                            <label :for="EDITED_SELECT_ID">{{
                                $gettext("Edited")
                            }}</label>
                            <Select
                                v-model="editedChoice"
                                option-label="label"
                                option-value="value"
                                append-to="self"
                                :input-id="EDITED_SELECT_ID"
                                :options="editedOptions"
                            />
                        </span>
                    </div>
                    <div class="filters-panel-footer">
                        <button
                            v-if="chips.length > 0"
                            class="link-button clear-in-panel"
                            type="button"
                            @click="clearFilters"
                        >
                            {{ $gettext("Clear filters") }}
                        </button>
                        <Button
                            class="done"
                            size="small"
                            :label="$gettext('Done')"
                            @click="closeFiltersPanel"
                        />
                    </div>
                </div>
            </Popover>

            <span class="filter">
                <label :for="ORDER_SELECT_ID">{{ $gettext("Sort") }}</label>
                <Select
                    v-model="order"
                    option-label="label"
                    option-value="value"
                    :input-id="ORDER_SELECT_ID"
                    :options="orderOptions"
                />
            </span>

            <SelectButton
                v-model="layout"
                class="layout"
                option-label="label"
                option-value="value"
                :options="layoutOptions"
                :allow-empty="false"
                :aria-label="$gettext('Layout')"
            >
                <template #option="{ option }">
                    <i
                        :class="option.icon"
                        aria-hidden="true"
                    />
                    <span>{{ option.label }}</span>
                </template>
            </SelectButton>
        </div>

        <div
            v-if="chips.length > 0"
            class="chip-row"
            role="group"
            :aria-label="$gettext('Filters on')"
        >
            <span
                v-for="chip in chips"
                :key="chip.key"
                class="filter-chip"
                :class="{ 'is-locked': props.locked }"
            >
                <span class="chip-label">{{
                    interpolate($gettext("%{filter}:"), { filter: chip.label })
                }}</span>
                <strong>{{ chip.value }}</strong>
                <button
                    v-if="!props.locked"
                    class="remove-chip"
                    type="button"
                    :aria-label="
                        interpolate($gettext('Remove the %{filter} filter'), {
                            filter: chip.label,
                        })
                    "
                    @click="removeChip(chip.key)"
                >
                    <i
                        class="pi pi-times"
                        aria-hidden="true"
                    />
                </button>
            </span>
            <span
                v-if="props.locked"
                class="locked-note"
            >
                <i
                    class="pi pi-lock"
                    aria-hidden="true"
                />
                <span>{{
                    $gettext(
                        "Filters are locked while services are selected. Clear the selection to change them.",
                    )
                }}</span>
            </span>
            <button
                v-else
                class="link-button clear-filters"
                type="button"
                @click="clearFilters"
            >
                {{ $gettext("Clear filters") }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.library-filters {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem 1.2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
}

.library-filters.is-selecting {
    border-color: var(--p-primary-color);
    background: var(--iiif-selection-background);
}

.library-filters .search-row,
.library-filters .chip-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
}

.library-filters .chip-row {
    gap: 0.8rem;
}

.library-filters .link-button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.3rem;
    cursor: pointer;
}

.library-filters .link-button:hover {
    text-decoration: underline;
}

.library-filters .search {
    flex: 1 1 32rem;
}

.library-filters .search :deep(input) {
    inline-size: 100%;
    max-inline-size: 60rem;
}

/* The clear button below replaces the browser's own. */
.library-filters .search :deep(input::-webkit-search-cancel-button) {
    appearance: none;
}

.library-filters .search .clear-search button {
    display: flex;
    padding: 0.2rem;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--p-text-muted-color);
    cursor: pointer;
}

.library-filters .search .clear-search button:hover {
    background: var(--p-content-hover-background);
    color: var(--p-text-color);
}

.library-filters .filters-button {
    display: inline-flex;
    align-items: center;
    gap: 0.8rem;
    min-block-size: var(--iiif-control-height);
    padding: 0 1.2rem;
    border: 0.1rem solid var(--p-inputtext-border-color);
    border-radius: var(--p-inputtext-border-radius);
    background: var(--p-content-background);
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.3rem;
    font-weight: 600;
    cursor: pointer;
}

.library-filters .filters-button:hover,
.library-filters .filters-button.is-on {
    border-color: var(--p-primary-color);
}

.library-filters .filters-button[aria-expanded="true"] {
    background: var(--iiif-selection-background);
}

.library-filters .filters-button .chevron {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}

.library-filters .filters-button .filter-count {
    display: inline-grid;
    place-items: center;
    min-inline-size: 1.8rem;
    block-size: 1.8rem;
    padding: 0 0.5rem;
    border-radius: 0.9rem;
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
    font-size: 1.1rem;
    font-weight: 700;
}

.library-filters .filter {
    display: inline-flex;
    align-items: center;
    gap: 0.8rem;
}

.library-filters .filter label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.library-filters .filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    min-block-size: 2.8rem;
    padding: 0 0.4rem 0 1rem;
    border: 0.1rem solid var(--p-primary-200);
    border-radius: 1.4rem;
    background: var(--iiif-selection-background);
    font-size: 1.3rem;
}

.library-filters .filter-chip.is-locked {
    padding-inline-end: 1rem;
    border-color: var(--iiif-card-border);
    background: var(--p-content-hover-background);
}

.library-filters .filter-chip .chip-label {
    color: var(--iiif-subdued-title);
}

.library-filters .filter-chip strong {
    font-weight: 600;
}

.library-filters .filter-chip .remove-chip {
    display: grid;
    place-items: center;
    inline-size: 2.2rem;
    block-size: 2.2rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--p-primary-color);
    cursor: pointer;
}

.library-filters .filter-chip .remove-chip:hover {
    background: var(--p-content-hover-background);
}

.library-filters .filter-chip .remove-chip .pi {
    font-size: 1rem;
}

.library-filters .locked-note {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.library-filters .locked-note .pi {
    font-size: 1.2rem;
}

.library-filters .layout {
    gap: 0.2rem;
    margin-inline-start: auto;
    padding: 0.2rem;
    border-radius: 0.2rem;
    background: var(--p-content-hover-background);
}

.library-filters .layout :deep(.p-togglebutton) {
    min-block-size: 3rem;
    border: 0;
    border-radius: 0.2rem;
    background: transparent;
    font-weight: 400;
}

.library-filters .layout :deep(.p-togglebutton-content) {
    gap: 0.6rem;
    padding: 0 1.2rem;
    background: transparent;
    box-shadow: none;
}

.library-filters .layout :deep(.p-togglebutton-checked) {
    background: var(--p-content-background);
    color: var(--p-primary-color);
    font-weight: 600;
}

.library-filters-panel .filters-panel-body {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    inline-size: 40rem;
    max-inline-size: 100%;
}

.library-filters-panel .filters-panel-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.2rem;
}

.library-filters-panel .filters-panel-field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.library-filters-panel .filters-panel-field label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.library-filters-panel .filters-panel-footer {
    display: flex;
    align-items: center;
    gap: 1.2rem;
    padding-block-start: 1.2rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.library-filters-panel .filters-panel-footer .link-button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.3rem;
    cursor: pointer;
}

.library-filters-panel .filters-panel-footer .done {
    margin-inline-start: auto;
}
</style>
