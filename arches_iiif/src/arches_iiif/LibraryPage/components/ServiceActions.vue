<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Menu from "openvue/menu";

import { routeNames } from "@/arches_iiif/route-names.ts";

import type { MenuItem } from "openvue/menuitem";

const DELETE_REQUESTED_EVENT = "delete-requested" as const;

const props = defineProps<{
    serviceId: string;
    title: string;
}>();

const emit = defineEmits<{
    (event: typeof DELETE_REQUESTED_EVENT): void;
}>();

const router = useRouter();
const { $gettext, interpolate } = useGettext();

const menu = useTemplateRef<InstanceType<typeof Menu>>("menu");

const buttonLabel = computed((): string =>
    interpolate($gettext("More actions for %{title}"), { title: props.title }),
);

const items = computed((): MenuItem[] => [
    {
        label: $gettext("Open"),
        icon: "pi pi-external-link",
        command: () => {
            void router.push({
                name: routeNames.service,
                params: { serviceId: props.serviceId },
            });
        },
    },
    {
        label: $gettext("Delete"),
        icon: "pi pi-trash",
        class: "delete-item",
        command: () => emit(DELETE_REQUESTED_EVENT),
    },
]);

function toggle(event: Event): void {
    menu.value?.toggle(event);
}
</script>

<template>
    <Button
        class="service-actions"
        icon="pi pi-ellipsis-h"
        severity="secondary"
        variant="text"
        aria-haspopup="true"
        :aria-label="buttonLabel"
        @click="toggle"
    />
    <Menu
        ref="menu"
        :model="items"
        :popup="true"
    />
</template>

<style scoped>
.service-actions.p-button {
    flex: none;
    inline-size: 2.8rem;
    min-block-size: 2.8rem;
    block-size: 2.8rem;
    padding: 0;
    color: var(--p-text-muted-color);
}
</style>
