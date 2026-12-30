<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

const props = defineProps<{
    pageCount: number;
    shownCount: number;
}>();

// Zero-based.
const page = defineModel<number>("page", { required: true });

const { $gettext, $ngettext, interpolate } = useGettext();
</script>

<template>
    <nav
        class="image-pager"
        :aria-label="$gettext('Pages')"
    >
        <Button
            size="small"
            variant="outlined"
            icon="pi pi-chevron-left"
            :label="$gettext('Previous')"
            :disabled="page === 0"
            @click="page -= 1"
        />
        <span>
            {{
                interpolate(
                    $ngettext(
                        "Page %{page} of %{pages} · %{count} image",
                        "Page %{page} of %{pages} · %{count} images",
                        props.shownCount,
                    ),
                    {
                        page: page + 1,
                        pages: props.pageCount,
                        count: props.shownCount,
                    },
                )
            }}
        </span>
        <Button
            size="small"
            variant="outlined"
            icon="pi pi-chevron-right"
            icon-pos="right"
            :label="$gettext('Next')"
            :disabled="page >= props.pageCount - 1"
            @click="page += 1"
        />
    </nav>
</template>

<style scoped>
.image-pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.8rem;
}

.image-pager .p-button {
    min-block-size: 3rem;
}
</style>
