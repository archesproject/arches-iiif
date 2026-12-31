<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import { fetchServiceNeighbours } from "@/arches_iiif/api.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { useCurrentTab } from "@/arches_iiif/ServicePage/composables/use-current-tab.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ServiceBrief, ServiceNeighbours } from "@/arches_iiif/types.ts";

interface Steps {
    positionText: string;
    previousId: string;
    previousLabel: string;
    nextId: string;
    nextLabel: string;
}

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, interpolate, current } = useGettext();
const { version } = useServicesChanged();
const currentTab = useCurrentTab();

const neighbours = ref<ServiceNeighbours | null>(null);

// What the control shows, or null when there is nowhere to step to.
const steps = computed((): Steps | null => {
    const found = neighbours.value;
    if (!found?.previous || !found.next) {
        return null;
    }
    return {
        positionText: interpolate($gettext("Service %{position} of %{count}"), {
            position: found.position,
            count: found.count,
        }),
        previousId: found.previous.id,
        previousLabel: stepLabel(
            $gettext("Previous service: %{title}"),
            found.previous,
        ),
        nextId: found.next.id,
        nextLabel: stepLabel($gettext("Next service: %{title}"), found.next),
    };
});

watchEffect(async () => {
    void version.value;
    const serviceId = props.serviceId;
    try {
        const result = await fetchServiceNeighbours(serviceId);
        if (serviceId === props.serviceId) {
            neighbours.value = result;
        }
    } catch {
        // Stepping between services is a shortcut; the library still lists them.
        neighbours.value = null;
    }
});

function stepLabel(template: string, brief: ServiceBrief): string {
    return interpolate(template, {
        title:
            textIn(brief.label, current) || $gettext("Untitled image service"),
    });
}
</script>

<template>
    <span
        v-if="steps"
        class="service-stepper"
        role="group"
        :aria-label="$gettext('Other services')"
    >
        <router-link
            v-tooltip.bottom="steps.previousLabel"
            class="step"
            :to="{
                name: currentTab,
                params: { serviceId: steps.previousId },
            }"
            :aria-label="steps.previousLabel"
        >
            <i
                class="pi pi-chevron-left"
                aria-hidden="true"
            />
        </router-link>
        <span class="position">{{ steps.positionText }}</span>
        <router-link
            v-tooltip.bottom="steps.nextLabel"
            class="step"
            :to="{
                name: currentTab,
                params: { serviceId: steps.nextId },
            }"
            :aria-label="steps.nextLabel"
        >
            <i
                class="pi pi-chevron-right"
                aria-hidden="true"
            />
        </router-link>
    </span>
</template>

<style scoped>
.service-stepper {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0 0.2rem;
    margin-inline-start: 0.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
}

.service-stepper .step {
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 2.6rem;
    block-size: 2.6rem;
    color: var(--p-text-muted-color);
    text-decoration: none;
}

.service-stepper .step:hover {
    color: var(--p-primary-color);
}

.service-stepper .step .pi {
    font-size: 1.2rem;
}

.service-stepper .position {
    padding: 0 0.2rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
