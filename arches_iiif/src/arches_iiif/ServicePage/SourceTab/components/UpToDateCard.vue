<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Select from "openvue/select";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

import type { SourceCheckResult } from "@/arches_iiif/types.ts";

const CHECK_REQUESTED_EVENT = "check-requested" as const;
const FREQUENCY_SELECT_ID = "source-check-frequency";
const ON_CHANGE_SELECT_ID = "source-on-change";
const WHEN_ASKED = "asked";
const READ_AGAIN = "read-again";

// Keeping a linked service up to date with its partner: Check now, and
// what the last check found. Checking on a schedule comes later.
const props = defineProps<{
    checkedText: string;
    isChecking: boolean;
    // What Check now found this visit; null before it is used.
    result: SourceCheckResult | null;
    error: string | null;
}>();

const emit = defineEmits<{
    (event: typeof CHECK_REQUESTED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
const laterFeatures = useLaterFeatures();

const frequencyOptions = computed(() => [
    { label: $gettext("Only when I ask"), value: WHEN_ASKED },
]);

const onChangeOptions = computed(() => [
    { label: $gettext("Update here when checked"), value: READ_AGAIN },
]);

// What the last Check now found, line by line.
const resultLines = computed((): string[] => {
    const result = props.result;
    if (!result) {
        return [];
    }
    if (!result.changed) {
        return [$gettext("No changes since it was last read.")];
    }
    return [
        $gettext("The partner changed it, so it was read in again."),
        interpolate(
            $gettext(
                "Images: %{before} → %{after}. Sections: %{sectionsBefore} → %{sectionsAfter}.",
            ),
            {
                before: result.before.images,
                after: result.after.images,
                sectionsBefore: result.before.sections,
                sectionsAfter: result.after.sections,
            },
        ),
        ...result.warnings,
    ];
});
</script>

<template>
    <section
        class="up-to-date-card"
        :aria-label="$gettext('Keeping up to date')"
    >
        <div class="title-row">
            <h2>{{ $gettext("Keeping up to date") }}</h2>
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Check now')"
                :loading="props.isChecking"
                @click="emit(CHECK_REQUESTED_EVENT)"
            />
        </div>
        <div class="settings">
            <div class="setting">
                <label :for="FREQUENCY_SELECT_ID">{{
                    $gettext("Check for changes")
                }}</label>
                <LaterFeature :message="laterFeatures.partnerUpdates">
                    <Select
                        option-label="label"
                        option-value="value"
                        :input-id="FREQUENCY_SELECT_ID"
                        :model-value="WHEN_ASKED"
                        :options="frequencyOptions"
                        :disabled="true"
                    />
                </LaterFeature>
            </div>
            <div class="setting">
                <label :for="ON_CHANGE_SELECT_ID">{{
                    $gettext("When the partner changes it")
                }}</label>
                <LaterFeature :message="laterFeatures.partnerUpdates">
                    <Select
                        option-label="label"
                        option-value="value"
                        :input-id="ON_CHANGE_SELECT_ID"
                        :model-value="READ_AGAIN"
                        :options="onChangeOptions"
                        :disabled="true"
                    />
                </LaterFeature>
            </div>
        </div>
        <span class="muted">{{ props.checkedText }}</span>
        <Message
            v-if="props.error"
            severity="error"
        >
            {{ props.error }}
        </Message>
        <ul
            v-if="resultLines.length > 0"
            class="result"
            role="status"
        >
            <li
                v-for="line in resultLines"
                :key="line"
            >
                {{ line }}
            </li>
        </ul>
    </section>
</template>

<style scoped>
.up-to-date-card {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.up-to-date-card .title-row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
}

.up-to-date-card h2 {
    flex: 1;
    font-size: 1.5rem;
}

.up-to-date-card .settings {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.2rem;
}

.up-to-date-card .setting {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.up-to-date-card .setting label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.up-to-date-card .setting :deep(.later-feature),
.up-to-date-card .setting :deep(.p-select) {
    inline-size: 100%;
}

.up-to-date-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.up-to-date-card .result {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 1.3rem;
}

.up-to-date-card .result li {
    padding-block: 0.5rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}
</style>
