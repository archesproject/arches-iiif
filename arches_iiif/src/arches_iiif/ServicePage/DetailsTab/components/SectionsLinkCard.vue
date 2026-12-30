<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

const OPENED_EVENT = "opened" as const;

// Points to the Sections tab, where sections are edited.
const props = defineProps<{
    // Top-level sections, and all of them.
    topCount: number;
    count: number;
    // A partner's sections are only viewed.
    readOnly: boolean;
}>();

const emit = defineEmits<{
    (event: typeof OPENED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();

const countLabel = computed((): string => {
    if (props.count === 0) {
        return $gettext("None yet");
    }
    const top = interpolate(
        $ngettext("%{count} section", "%{count} sections", props.topCount),
        { count: props.topCount },
    );
    const inside = props.count - props.topCount;
    return inside > 0
        ? interpolate(
              $ngettext(
                  "%{top}, %{count} inside it",
                  "%{top}, %{count} inside them",
                  props.topCount,
              ),
              { top, count: inside },
          )
        : top;
});

const buttonLabel = computed((): string => {
    if (props.readOnly) {
        return $gettext("View sections");
    }
    return props.count > 0
        ? $gettext("Edit sections")
        : $gettext("Add sections");
});
</script>

<template>
    <section
        class="sections-link-card"
        :aria-label="$gettext('Sections')"
    >
        <div class="text">
            <h2>
                <span>{{ $gettext("Sections") }}</span>
                <span class="count">{{ countLabel }}</span>
            </h2>
            <span class="muted">
                {{
                    $gettext(
                        "The table of contents (IIIF ranges). Each section has its own label and other fields, set on the Sections tab.",
                    )
                }}
            </span>
        </div>
        <Button
            size="small"
            variant="outlined"
            icon="pi pi-angle-right"
            icon-pos="right"
            :label="buttonLabel"
            @click="emit(OPENED_EVENT)"
        />
    </section>
</template>

<style scoped>
.sections-link-card {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.4rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.sections-link-card .text {
    display: flex;
    flex: 1 1 38rem;
    flex-direction: column;
    gap: 0.2rem;
}

.sections-link-card h2 {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    font-size: 1.5rem;
}

.sections-link-card .count {
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
    font-weight: 400;
}

.sections-link-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
