<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import IconField from "openvue/iconfield";
import InputIcon from "openvue/inputicon";
import InputText from "openvue/inputtext";
import Select from "openvue/select";

import type {
    MissingChip,
    SectionOption,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";

const props = defineProps<{
    total: number;
    completeCount: number;
    missingChips: MissingChip[];
    sectionOptions: SectionOption[];
}>();

const search = defineModel<string>("search", { required: true });
const missingKey = defineModel<string | null>("missingKey", { required: true });
const sectionId = defineModel<string | null>("sectionId", { required: true });

const { $gettext, $ngettext, interpolate } = useGettext();

function toggleMissing(key: string): void {
    missingKey.value = missingKey.value === key ? null : key;
}
</script>

<template>
    <div class="images-toolbar">
        <IconField class="search">
            <InputIcon class="pi pi-search" />
            <InputText
                v-model="search"
                type="search"
                :placeholder="
                    interpolate(
                        $ngettext(
                            'Search %{count} image',
                            'Search %{count} images',
                            props.total,
                        ),
                        { count: props.total },
                    )
                "
                :aria-label="$gettext('Search images')"
            />
        </IconField>
        <label
            v-if="props.sectionOptions.length > 0"
            class="section"
        >
            <span>{{ $gettext("Section") }}</span>
            <Select
                v-model="sectionId"
                option-label="label"
                option-value="value"
                :options="props.sectionOptions"
                :placeholder="$gettext('All sections')"
                :show-clear="true"
            />
        </label>
        <div
            v-if="props.missingChips.length > 0"
            class="missing"
            role="group"
            :aria-label="$gettext('Show images missing a field')"
        >
            <span class="missing-title">{{ $gettext("Missing:") }}</span>
            <button
                v-for="chip in props.missingChips"
                :key="chip.key"
                class="chip"
                type="button"
                :aria-pressed="missingKey === chip.key"
                @click="toggleMissing(chip.key)"
            >
                <span>{{ chip.label }}</span>
                <span class="count">{{ chip.count }}</span>
            </button>
        </div>
        <span class="coverage">
            {{
                interpolate(
                    $ngettext(
                        "%{complete} of %{total} image has complete metadata",
                        "%{complete} of %{total} images have complete metadata",
                        props.total,
                    ),
                    { complete: props.completeCount, total: props.total },
                )
            }}
        </span>
    </div>
</template>

<style scoped>
.images-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.images-toolbar .search {
    flex: 0 1 26rem;
}

.images-toolbar .search .p-inputtext {
    inline-size: 100%;
}

.images-toolbar .section {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.images-toolbar .missing {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
}

.images-toolbar .missing-title {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.images-toolbar .chip {
    display: inline-flex;
    gap: 0.4rem;
    padding: 0.4rem 1rem;
    border: 0.1rem solid var(--p-form-field-border-color);
    border-radius: 10rem;
    background: var(--p-content-background);
    color: var(--p-text-color);
    font: inherit;
    font-size: 1.2rem;
    font-weight: 600;
    cursor: pointer;
}

.images-toolbar .chip[aria-pressed="true"] {
    border-color: var(--p-primary-color);
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.images-toolbar .chip .count {
    font-weight: 400;
}

.images-toolbar .coverage {
    margin-inline-start: auto;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
