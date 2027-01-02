<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";

const DELETE_REQUESTED_EVENT = "delete-requested" as const;

// The end of the Details tab: what deleting the service takes with it,
// and why it can't be deleted while annotations point at its images.
const props = defineProps<{
    imageCount: number;
    // All its sections, and its other fields at every level.
    sectionCount: number;
    fieldCount: number;
    // The live version; null for a draft.
    publishedVersion: number | null;
    annotatedImageCount: number;
    annotatedResourceCount: number;
}>();

const emit = defineEmits<{
    (event: typeof DELETE_REQUESTED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();

const isBlocked = computed((): boolean => props.annotatedImageCount > 0);

const contentText = computed((): string =>
    interpolate(
        $gettext(
            "Deletes the service with its %{images}, %{sections} and %{fields}. The image files stay on the image server.",
        ),
        {
            images: interpolate(
                $ngettext(
                    "%{count} image",
                    "%{count} images",
                    props.imageCount,
                ),
                { count: props.imageCount },
            ),
            sections: interpolate(
                $ngettext(
                    "%{count} section",
                    "%{count} sections",
                    props.sectionCount,
                ),
                { count: props.sectionCount },
            ),
            fields: interpolate(
                $ngettext(
                    "%{count} other field",
                    "%{count} other fields",
                    props.fieldCount,
                ),
                { count: props.fieldCount },
            ),
        },
    ),
);

const publishedText = computed((): string =>
    interpolate(
        $gettext(
            "It's published (version %{version}): its manifest addresses stop working, and Arches' own copy of the manifest is removed.",
        ),
        { version: props.publishedVersion },
    ),
);

const blockedText = computed((): string =>
    interpolate(
        $ngettext(
            "Arches can't delete it while annotations point at its images: %{images} in %{resources} has annotations. Remove those annotations first, in the resources' IIIF fields.",
            "Arches can't delete it while annotations point at its images: %{images} in %{resources} have annotations. Remove those annotations first, in the resources' IIIF fields.",
            props.annotatedImageCount,
        ),
        {
            images: interpolate(
                $ngettext(
                    "%{count} image",
                    "%{count} images",
                    props.annotatedImageCount,
                ),
                { count: props.annotatedImageCount },
            ),
            resources: interpolate(
                $ngettext(
                    "%{count} resource",
                    "%{count} resources",
                    props.annotatedResourceCount,
                ),
                { count: props.annotatedResourceCount },
            ),
        },
    ),
);
</script>

<template>
    <section
        class="delete-service-card"
        aria-labelledby="delete-service-title"
    >
        <div class="text">
            <h2 id="delete-service-title">
                {{ $gettext("Delete this service") }}
            </h2>
            <span class="muted">{{ contentText }}</span>
            <span
                v-if="props.publishedVersion !== null"
                class="muted published"
            >
                {{ publishedText }}
            </span>
            <Message
                v-if="isBlocked"
                severity="warn"
                icon="pi pi-info-circle"
            >
                {{ blockedText }}
            </Message>
        </div>
        <Button
            size="small"
            severity="danger"
            variant="outlined"
            icon="pi pi-trash"
            :label="$gettext('Delete service…')"
            :disabled="isBlocked"
            @click="emit(DELETE_REQUESTED_EVENT)"
        />
    </section>
</template>

<style scoped>
.delete-service-card {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 1.4rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-danger-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.delete-service-card .text {
    display: flex;
    flex: 1 1 38rem;
    flex-direction: column;
    gap: 0.4rem;
}

.delete-service-card h2 {
    color: var(--iiif-danger-color);
    font-size: 1.5rem;
}

.delete-service-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
