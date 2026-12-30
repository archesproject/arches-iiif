<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

const COPY_REQUESTED_EVENT = "copy-requested" as const;

// What making an editable copy of a linked service does, and the button.
const props = defineProps<{
    isCopying: boolean;
}>();

const emit = defineEmits<{
    (event: typeof COPY_REQUESTED_EVENT): void;
}>();

const { $gettext } = useGettext();
</script>

<template>
    <section
        class="make-copy-card"
        :aria-label="$gettext('Make an editable copy')"
    >
        <h2>{{ $gettext("Make an editable copy") }}</h2>
        <p>
            {{
                $gettext(
                    "Lets you change labels, order, sections and metadata here, and add your own images. The images keep coming from the partner’s server.",
                )
            }}
        </p>
        <ul class="muted">
            <li>
                {{
                    $gettext("The copy stops following the partner’s changes.")
                }}
            </li>
            <li>
                {{
                    $gettext(
                        "You publish the copy from Arches, under your own address.",
                    )
                }}
            </li>
        </ul>
        <Button
            :label="$gettext('Make an editable copy')"
            :loading="props.isCopying"
            @click="emit(COPY_REQUESTED_EVENT)"
        />
    </section>
</template>

<style scoped>
.make-copy-card {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-inline-start: 0.4rem solid var(--p-primary-color);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.make-copy-card h2 {
    font-size: 1.5rem;
}

.make-copy-card p {
    margin: 0;
    font-size: 1.3rem;
}

.make-copy-card .muted {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    margin: 0;
    padding-inline-start: 1.8rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.make-copy-card .p-button {
    align-self: flex-start;
}
</style>
