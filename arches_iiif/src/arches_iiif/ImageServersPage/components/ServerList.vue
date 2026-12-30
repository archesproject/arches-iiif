<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import { useServerWording } from "@/arches_iiif/ImageServersPage/composables/use-server-wording.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";

import type { ServerStatusShown } from "@/arches_iiif/ImageServersPage/composables/use-server-wording.ts";
import type { ImageServer } from "@/arches_iiif/types.ts";

interface ServerCard {
    id: string;
    name: string;
    url: string;
    status: ServerStatusShown;
    statusText: string;
    api: string;
    used: string;
    isDefault: boolean;
    isSelected: boolean;
}

interface ServerGroup {
    key: string;
    title: string;
    empty: string;
    cards: ServerCard[];
}

// The servers in two groups: those Arches manages, and partners'.
const props = defineProps<{
    servers: ImageServer[];
    // The server the details card shows.
    selectedId: string | undefined;
    // The servers being tested now.
    testing: string[];
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
const { statusText } = useServerWording();

function cardOf(server: ImageServer): ServerCard {
    const status: ServerStatusShown = props.testing.includes(server.id)
        ? "checking"
        : server.status;
    return {
        id: server.id,
        name: server.name,
        url: server.base_url,
        status,
        statusText: statusText(status),
        api: interpolate($gettext("Image API %{version}"), {
            version: server.api_version,
        }),
        used: interpolate(
            $ngettext(
                "%{count} service",
                "%{count} services",
                server.service_count,
            ),
            { count: server.service_count },
        ),
        isDefault: server.is_default,
        isSelected: server.id === props.selectedId,
    };
}

const groups = computed((): ServerGroup[] => [
    {
        key: "local",
        title: $gettext("Managed by this Arches"),
        empty: $gettext("No servers yet. Uploading images needs one."),
        cards: props.servers
            .filter((server) => server.kind === "local")
            .map(cardOf),
    },
    {
        key: "partner",
        title: $gettext("Partners · read only"),
        empty: $gettext(
            "No partner servers. Add one to use another organization’s images.",
        ),
        cards: props.servers
            .filter((server) => server.kind === "partner")
            .map(cardOf),
    },
]);
</script>

<template>
    <div class="server-list">
        <section
            v-for="group in groups"
            :key="group.key"
            class="server-group"
            :aria-label="group.title"
        >
            <h2>{{ group.title }}</h2>
            <span
                v-if="group.cards.length === 0"
                class="muted"
            >
                {{ group.empty }}
            </span>
            <router-link
                v-for="card in group.cards"
                :key="card.id"
                class="server-card"
                :class="{ selected: card.isSelected }"
                :to="{
                    name: routeNames.imageServers,
                    params: { serverId: card.id },
                }"
                :aria-current="card.isSelected ? 'true' : undefined"
            >
                <span class="name-row">
                    <strong>{{ card.name }}</strong>
                    <span
                        class="status"
                        :class="card.status"
                    >
                        <span aria-hidden="true">●</span>
                        <span>{{ card.statusText }}</span>
                    </span>
                </span>
                <span class="url">{{ card.url }}</span>
                <span class="meta">
                    <span>{{ card.api }}</span>
                    <span aria-hidden="true">·</span>
                    <span>{{ card.used }}</span>
                    <span
                        v-if="card.isDefault"
                        class="default"
                    >
                        {{ $gettext("Default") }}
                    </span>
                </span>
            </router-link>
        </section>
    </div>
</template>

<style scoped>
.server-list {
    display: flex;
    flex: 1 1 36rem;
    flex-direction: column;
    gap: 1.6rem;
    max-inline-size: 42rem;
}

.server-list .server-group {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
}

.server-list h2 {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}

.server-list .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.server-list .server-card {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 1.2rem 1.4rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
    color: var(--p-text-color);
    text-decoration: none;
}

.server-list .server-card:hover {
    color: var(--p-text-color);
}

.server-list .server-card.selected {
    border: 0.2rem solid var(--p-primary-color);
    background: var(--p-highlight-background);
}

.server-list .name-row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
}

.server-list .name-row strong {
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
}

.server-list .status,
.server-list .default {
    display: inline-flex;
    gap: 0.4rem;
    padding: 0.2rem 0.8rem;
    border-radius: 0.2rem;
    font-size: 1.2rem;
    font-weight: 600;
    white-space: nowrap;
}

.server-list .status.online {
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
}

.server-list .status.offline {
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
}

.server-list .status.unknown,
.server-list .status.checking {
    background: var(--iiif-tag-secondary-background);
    color: var(--iiif-tag-secondary-color);
}

.server-list .default {
    padding-block: 0.1rem;
    background: var(--iiif-tag-primary-background);
    color: var(--iiif-tag-primary-color);
}

.server-list .url {
    color: var(--p-text-muted-color);
    font-family: ui-monospace, Menlo, monospace;
    font-size: 1.2rem;
    overflow-wrap: anywhere;
}

.server-list .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
