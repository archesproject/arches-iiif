<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useGettext } from "vue3-gettext";

import IconField from "openvue/iconfield";
import InputIcon from "openvue/inputicon";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import SelectButton from "openvue/selectbutton";

import type { LibraryLayout } from "@/arches_iiif/LibraryPage/types.ts";
import type { ServiceSource, ServiceStatus } from "@/arches_iiif/types.ts";

interface SearchInput {
    $el: HTMLInputElement;
}

const STATUS_SELECT_ID = "library-status";
const SOURCE_SELECT_ID = "library-source";
const ANY = "any";

const search = defineModel<string>("search", { required: true });
const layout = defineModel<LibraryLayout>("layout", { required: true });
// null: any source.
const source = defineModel<ServiceSource | null>("source", { required: true });
// null: any status.
const status = defineModel<ServiceStatus | null>("status", { required: true });

const { $gettext } = useGettext();

const searchInput = useTemplateRef<SearchInput>("searchInput");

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

// Empties the search and puts the cursor back in it. The button shows only
// beside the input, so the input is there.
function clearSearch(): void {
    search.value = "";
    (searchInput.value as SearchInput).$el.focus();
}
</script>

<template>
    <div class="library-filters">
        <IconField class="search">
            <InputIcon class="pi pi-search" />
            <InputText
                ref="searchInput"
                v-model="search"
                type="search"
                :placeholder="
                    $gettext('Search titles, descriptions, image names…')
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

        <span class="filter">
            <label :for="STATUS_SELECT_ID">{{ $gettext("Status") }}</label>
            <Select
                v-model="statusChoice"
                option-label="label"
                option-value="value"
                :input-id="STATUS_SELECT_ID"
                :options="statusOptions"
            />
        </span>

        <span class="filter">
            <label :for="SOURCE_SELECT_ID">{{ $gettext("Source") }}</label>
            <Select
                v-model="sourceChoice"
                option-label="label"
                option-value="value"
                :input-id="SOURCE_SELECT_ID"
                :options="sourceOptions"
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
</template>

<style scoped>
.library-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
    padding: 1rem 1.2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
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
</style>
