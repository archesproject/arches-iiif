<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Checkbox from "openvue/checkbox";
import IconField from "openvue/iconfield";
import InputIcon from "openvue/inputicon";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import SelectButton from "openvue/selectbutton";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

import type { LibraryLayout } from "@/arches_iiif/LibraryPage/types.ts";
import type { ServiceSource } from "@/arches_iiif/types.ts";

const STATUS_SELECT_ID = "library-status";
const SOURCE_SELECT_ID = "library-source";
const UNLINKED_CHECKBOX_ID = "library-unlinked";
const ANY = "any";

const search = defineModel<string>("search", { required: true });
const layout = defineModel<LibraryLayout>("layout", { required: true });
// null: any source.
const source = defineModel<ServiceSource | null>("source", { required: true });

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const layoutOptions = computed(() => [
    { label: $gettext("Gallery"), value: "gallery", icon: "pi pi-th-large" },
    { label: $gettext("List"), value: "list", icon: "pi pi-list" },
]);

const statusOptions = computed(() => [
    { label: $gettext("Any status"), value: ANY },
    { label: $gettext("Draft"), value: "draft" },
    { label: $gettext("Published"), value: "published" },
]);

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
</script>

<template>
    <div class="library-filters">
        <IconField class="search">
            <InputIcon class="pi pi-search" />
            <InputText
                v-model="search"
                type="search"
                :placeholder="
                    $gettext('Search titles, descriptions, image names…')
                "
                :aria-label="$gettext('Search image services')"
            />
        </IconField>

        <LaterFeature :message="laterFeatures.statusFilter">
            <span class="filter">
                <label :for="STATUS_SELECT_ID">{{ $gettext("Status") }}</label>
                <Select
                    option-label="label"
                    option-value="value"
                    :input-id="STATUS_SELECT_ID"
                    :model-value="ANY"
                    :options="statusOptions"
                    :disabled="true"
                />
            </span>
        </LaterFeature>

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

        <LaterFeature :message="laterFeatures.resourceLinks">
            <span class="unlinked">
                <Checkbox
                    :input-id="UNLINKED_CHECKBOX_ID"
                    :model-value="false"
                    :binary="true"
                    :disabled="true"
                />
                <label :for="UNLINKED_CHECKBOX_ID">{{
                    $gettext("Not linked to any resource")
                }}</label>
            </span>
        </LaterFeature>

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
}

.library-filters .filter,
.library-filters .unlinked {
    display: inline-flex;
    align-items: center;
    gap: 0.8rem;
}

.library-filters .filter label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.library-filters .unlinked label {
    font-weight: 400;
}

.library-filters .unlinked {
    opacity: 0.6;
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
