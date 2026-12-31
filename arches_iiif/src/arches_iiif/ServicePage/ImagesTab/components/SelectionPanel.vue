<script setup lang="ts">
import { useGettext } from "vue3-gettext";

// Several images of a read-only service are selected: there is nothing to
// edit together, so the panel says how many and why.
const props = defineProps<{
    count: number;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
</script>

<template>
    <section
        class="selection-panel"
        :aria-label="$gettext('Selected images')"
    >
        <h2>
            {{
                interpolate(
                    $ngettext(
                        "%{count} image selected",
                        "%{count} images selected",
                        props.count,
                    ),
                    { count: props.count },
                )
            }}
        </h2>
        <p class="muted">
            {{
                $gettext(
                    "This service is read only, so there is nothing to edit together.",
                )
            }}
        </p>
    </section>
</template>

<style scoped>
.selection-panel {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1.2rem;
}

.selection-panel h2 {
    font-size: 1.5rem;
}

.selection-panel .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
