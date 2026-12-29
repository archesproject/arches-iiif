<script setup lang="ts">
import { useGettext } from "vue3-gettext";

const { $gettext } = useGettext();
</script>

<template>
    <section
        class="library-page"
        :aria-label="$gettext('Image services')"
    >
        <h1 class="title">{{ $gettext("Image services") }}</h1>
        <p class="empty-text">
            {{ $gettext("There are no image services yet.") }}
        </p>
    </section>
</template>

<style scoped>
.library-page {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1.5rem;
}

.library-page .title {
    margin: 0;
    font-size: 1.25rem;
}

.library-page .empty-text {
    margin: 0;
    color: var(--p-text-muted-color);
}
</style>
