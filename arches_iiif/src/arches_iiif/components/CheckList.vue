<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import type { CheckLevel } from "@/arches_iiif/types.ts";

export interface CheckItem {
    key: string;
    level: CheckLevel;
    text: string;
}

// A list of checks, each marked passed, note, warning or problem.
const props = defineProps<{
    checks: CheckItem[];
}>();

const { $gettext } = useGettext();

const LEVEL_ICONS: Record<CheckLevel, string> = {
    problem: "pi pi-times",
    warning: "pi pi-exclamation-triangle",
    info: "pi pi-info",
    passed: "pi pi-check",
};

const levelNames = computed((): Record<CheckLevel, string> => ({
    problem: $gettext("Problem"),
    warning: $gettext("Warning"),
    info: $gettext("Note"),
    passed: $gettext("Passed"),
}));
</script>

<template>
    <ul class="check-list">
        <li
            v-for="check in props.checks"
            :key="check.key"
            class="check"
            :class="check.level"
        >
            <span
                class="check-icon"
                aria-hidden="true"
            >
                <i :class="LEVEL_ICONS[check.level]" />
            </span>
            <span class="visually-hidden">
                {{ levelNames[check.level] }}:
            </span>
            <span class="check-text">{{ check.text }}</span>
        </li>
    </ul>
</template>

<style scoped>
.check-list {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.check-list .check {
    display: flex;
    align-items: center;
    gap: 1rem;
    font-size: 1.3rem;
}

.check-list .check-icon {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    inline-size: 1.8rem;
    block-size: 1.8rem;
    border-radius: 50%;
    font-size: 0.9rem;
}

.check-list .passed .check-icon {
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
}

.check-list .warning .check-icon {
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
}

.check-list .info .check-icon {
    background: var(--p-content-hover-background);
    color: var(--p-text-muted-color);
}

.check-list .problem .check-icon {
    background: var(--iiif-tag-danger-background);
    color: var(--iiif-tag-danger-color);
}

.check-list .check-text {
    flex: 1;
    overflow-wrap: anywhere;
}

.check-list .visually-hidden {
    position: absolute;
    inline-size: 0.1rem;
    block-size: 0.1rem;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}
</style>
