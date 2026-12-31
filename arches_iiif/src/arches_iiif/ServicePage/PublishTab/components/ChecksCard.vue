<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Skeleton from "openvue/skeleton";

import { usePublishWording } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publish-wording.ts";

import type { CheckFix } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publish-wording.ts";
import type { CheckLevel, PublishCheck } from "@/arches_iiif/types.ts";

const FIX_REQUESTED_EVENT = "fix-requested" as const;
const RECHECK_REQUESTED_EVENT = "recheck-requested" as const;

interface CheckRow {
    key: string;
    level: CheckLevel;
    icon: string;
    levelName: string;
    text: string;
    fix: CheckFix | null;
}

// The Publish tab's checks: problems stop publishing; warnings don't; notes
// say something worth knowing that isn't wrong.
const props = defineProps<{
    checks: PublishCheck[];
    isChecking: boolean;
    error: string | null;
}>();

const emit = defineEmits<{
    (event: typeof FIX_REQUESTED_EVENT, fix: CheckFix): void;
    (event: typeof RECHECK_REQUESTED_EVENT): void;
}>();

const { $gettext } = useGettext();
const { checkText, checkFix } = usePublishWording();

const rows = computed((): CheckRow[] => {
    const levels: Record<CheckLevel, { icon: string; name: string }> = {
        problem: { icon: "pi pi-times", name: $gettext("Problem") },
        warning: {
            icon: "pi pi-exclamation-triangle",
            name: $gettext("Warning"),
        },
        info: { icon: "pi pi-info", name: $gettext("Note") },
        passed: { icon: "pi pi-check", name: $gettext("Passed") },
    };
    return props.checks.map((check) => ({
        key: check.code,
        level: check.level,
        icon: levels[check.level].icon,
        levelName: levels[check.level].name,
        text: checkText(check),
        fix: checkFix(check),
    }));
});
</script>

<template>
    <section
        class="checks-card"
        :aria-label="$gettext('Checks')"
        :aria-busy="props.isChecking"
    >
        <div class="title-row">
            <h2>{{ $gettext("Checks") }}</h2>
            <span class="muted">
                {{
                    $gettext(
                        "Problems stop publishing; warnings and notes don’t.",
                    )
                }}
            </span>
            <Button
                size="small"
                variant="text"
                icon="pi pi-refresh"
                :label="$gettext('Check again')"
                :disabled="props.isChecking"
                @click="emit(RECHECK_REQUESTED_EVENT)"
            />
        </div>
        <template v-if="props.isChecking">
            <span class="muted">
                {{
                    $gettext(
                        "Checking the images with their image servers. This can take a few seconds.",
                    )
                }}
            </span>
            <Skeleton height="10rem" />
        </template>
        <span
            v-else-if="props.error"
            class="checks-error"
            role="alert"
        >
            {{ props.error }}
        </span>
        <ul
            v-else
            class="check-list"
        >
            <li
                v-for="row in rows"
                :key="row.key"
                class="check"
                :class="row.level"
            >
                <span
                    class="check-icon"
                    aria-hidden="true"
                >
                    <i :class="row.icon" />
                </span>
                <span class="visually-hidden">{{ row.levelName }}:</span>
                <span class="check-text">{{ row.text }}</span>
                <Button
                    v-if="row.fix"
                    size="small"
                    variant="outlined"
                    :label="row.fix.label"
                    @click="emit(FIX_REQUESTED_EVENT, row.fix)"
                />
            </li>
        </ul>
    </section>
</template>

<style scoped>
.checks-card {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.checks-card .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 1rem;
    padding-block-end: 0.6rem;
}

.checks-card h2 {
    flex: 1;
    font-size: 1.5rem;
}

.checks-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.checks-card .checks-error {
    color: var(--p-message-error-color);
}

.checks-card .check-list {
    display: flex;
    flex-direction: column;
    padding: 0;
    list-style: none;
}

.checks-card .check {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.6rem 0;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.checks-card .check-icon {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    inline-size: 2rem;
    block-size: 2rem;
    border-radius: 50%;
    font-size: 1rem;
}

.checks-card .passed .check-icon {
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
}

.checks-card .warning .check-icon {
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
}

.checks-card .info .check-icon {
    background: var(--p-content-hover-background);
    color: var(--p-text-muted-color);
}

.checks-card .problem .check-icon {
    background: var(--iiif-tag-danger-background);
    color: var(--iiif-tag-danger-color);
}

.checks-card .check-text {
    flex: 1;
}

.checks-card .visually-hidden {
    position: absolute;
    inline-size: 0.1rem;
    block-size: 0.1rem;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}
</style>
