<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import { fetchServiceNeighbours } from "@/arches_iiif/api.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ServiceBrief, ServiceNeighbours } from "@/arches_iiif/types.ts";

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, interpolate, current } = useGettext();
const { version } = useServicesChanged();

const neighbours = ref<ServiceNeighbours | null>(null);

const positionText = computed((): string =>
    neighbours.value
        ? interpolate($gettext("Service %{position} of %{count}"), {
              position: neighbours.value.position,
              count: neighbours.value.count,
          })
        : "",
);

const previousLabel = computed((): string =>
    neighbours.value?.previous
        ? stepLabel(
              $gettext("Previous service: %{title}"),
              neighbours.value.previous,
          )
        : "",
);

const nextLabel = computed((): string =>
    neighbours.value?.next
        ? stepLabel($gettext("Next service: %{title}"), neighbours.value.next)
        : "",
);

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
        v-if="neighbours && neighbours.previous && neighbours.next"
        class="service-stepper"
        role="group"
        :aria-label="$gettext('Other services')"
    >
        <router-link
            v-tooltip.bottom="previousLabel"
            class="step"
            :to="{
                name: routeNames.service,
                params: { serviceId: neighbours.previous.id },
            }"
            :aria-label="previousLabel"
        >
            <i
                class="pi pi-chevron-left"
                aria-hidden="true"
            />
        </router-link>
        <span class="position">{{ positionText }}</span>
        <router-link
            v-tooltip.bottom="nextLabel"
            class="step"
            :to="{
                name: routeNames.service,
                params: { serviceId: neighbours.next.id },
            }"
            :aria-label="nextLabel"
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
