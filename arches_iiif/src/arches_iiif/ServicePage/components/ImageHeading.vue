<script setup lang="ts">
import { useGettext } from "vue3-gettext";

// The top of an image panel: the image's name and place, and a line about
// it such as its file and size.
const props = defineProps<{
    name: string;
    position: number;
    total: number;
    details: string;
}>();

const { $gettext, interpolate } = useGettext();
</script>

<template>
    <div class="image-heading">
        <div class="title-row">
            <h2>{{ props.name }}</h2>
            <span class="position">
                {{
                    interpolate($gettext("#%{position} of %{total}"), {
                        position: props.position,
                        total: props.total,
                    })
                }}
            </span>
        </div>
        <span class="details">{{ props.details }}</span>
    </div>
</template>

<style scoped>
.image-heading {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.image-heading .title-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.8rem;
}

.image-heading h2 {
    overflow-wrap: anywhere;
    font-size: 1.5rem;
}

.image-heading .position {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    white-space: nowrap;
}

.image-heading .details {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
