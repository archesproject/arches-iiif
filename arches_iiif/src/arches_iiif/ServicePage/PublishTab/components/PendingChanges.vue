<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Skeleton from "openvue/skeleton";

import { usePublishWording } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publish-wording.ts";

import type { PublishChanges } from "@/arches_iiif/types.ts";

// What publishing now would change since the live version.
const props = defineProps<{
    // Null while loading, or if the changes couldn't be loaded.
    changes: PublishChanges | null;
    isLoading: boolean;
}>();

const { $gettext } = useGettext();
const { changeText } = usePublishWording();

const lines = computed((): string[] =>
    (props.changes?.changes ?? []).map(changeText),
);

const emptyText = computed((): string => {
    if (props.changes?.changes === null) {
        return $gettext(
            "Everything is new: the first publish makes the whole service visible.",
        );
    }
    return $gettext(
        "Nothing waiting. Edits you save appear here until you publish them.",
    );
});
</script>

<template>
    <div class="pending-changes">
        <h2>{{ $gettext("Not yet published") }}</h2>
        <Skeleton
            v-if="props.isLoading"
            height="4rem"
        />
        <span
            v-else-if="props.changes === null"
            class="muted"
        >
            {{ $gettext("What changed couldn't be loaded.") }}
        </span>
        <span
            v-else-if="lines.length === 0"
            class="muted"
        >
            {{ emptyText }}
        </span>
        <ul v-else>
            <li
                v-for="line in lines"
                :key="line"
            >
                {{ line }}
            </li>
        </ul>
    </div>
</template>

<style scoped>
.pending-changes {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.pending-changes h2 {
    font-size: 1.5rem;
}

.pending-changes .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.pending-changes ul {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding-inline-start: 1.8rem;
}
</style>
