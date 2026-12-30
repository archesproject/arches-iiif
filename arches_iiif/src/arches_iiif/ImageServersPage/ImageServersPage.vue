<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Skeleton from "openvue/skeleton";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

import AddServerDialog from "@/arches_iiif/ImageServersPage/components/AddServerDialog.vue";
import ServerDetails from "@/arches_iiif/ImageServersPage/components/ServerDetails.vue";
import ServerList from "@/arches_iiif/ImageServersPage/components/ServerList.vue";

import { ApiError } from "@/arches_iiif/api.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { useImageServers } from "@/arches_iiif/ImageServersPage/composables/use-image-servers.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";

import type {
    ImageServer,
    ImageServerChanges,
    ImageServerKind,
} from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 4000;

// The image servers, and the one picked (the first if none is).
const props = defineProps<{
    serverId?: string;
}>();

const { $gettext, interpolate } = useGettext();
const router = useRouter();
const confirm = useConfirm();
const toast = useToast();
const changed = useServicesChanged();
const {
    servers,
    setup,
    isLoading,
    error,
    testing,
    load,
    test,
    add,
    save,
    remove,
} = useImageServers();

const isAddOpen = ref(false);
const isAdding = ref(false);
const addError = ref<string | null>(null);
const isSaving = ref(false);
const fieldErrors = ref<Record<string, string>>({});

const host = window.location.host;

const selected = computed(
    (): ImageServer | undefined =>
        servers.value.find((server) => server.id === props.serverId) ??
        servers.value[0],
);

const canAdd = computed((): boolean => setup.value?.can_add ?? false);

const addTitle = computed((): string =>
    canAdd.value ? "" : $gettext("Only administrators can add image servers."),
);

const initialKind = computed((): ImageServerKind =>
    servers.value.some((server) => server.kind === "local")
        ? "partner"
        : "local",
);

const hasDefault = computed((): boolean =>
    servers.value.some((server) => server.is_default),
);

onMounted(async () => {
    await load();
    // Each visit tests every server, so the statuses are current. The app
    // bar counts the servers online.
    await Promise.all(servers.value.map((server) => test(server.id)));
    changed.notify();
});

function messageOf(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

function showServer(serverId: string | null): void {
    void router.push({
        name: routeNames.imageServers,
        params: serverId ? { serverId } : {},
    });
}

async function addServer(changes: ImageServerChanges): Promise<void> {
    isAdding.value = true;
    addError.value = null;
    try {
        const added = await add(changes);
        isAddOpen.value = false;
        changed.notify();
        showServer(added.id);
    } catch (caught) {
        addError.value = messageOf(caught);
    } finally {
        isAdding.value = false;
    }
}

async function saveServer(changes: ImageServerChanges): Promise<void> {
    const server = selected.value as ImageServer;
    isSaving.value = true;
    fieldErrors.value = {};
    try {
        await save(server.id, changes);
        changed.notify();
        toast.add({
            severity: "success",
            summary: interpolate($gettext("Saved “%{name}”"), {
                name: changes.name ?? server.name,
            }),
            life: TOAST_LIFE_MS,
        });
    } catch (caught) {
        if (caught instanceof ApiError && Object.keys(caught.fields).length) {
            fieldErrors.value = Object.fromEntries(
                Object.entries(caught.fields).map(([field, messages]) => [
                    field,
                    messages.join(" "),
                ]),
            );
        } else {
            toast.add({
                severity: "error",
                summary: interpolate($gettext("“%{name}” wasn't saved"), {
                    name: server.name,
                }),
                detail: messageOf(caught),
                life: TOAST_LIFE_MS,
            });
        }
    } finally {
        isSaving.value = false;
    }
}

function requestRemove(): void {
    const server = selected.value as ImageServer;
    confirm.require({
        header: $gettext("Remove image server?"),
        message: interpolate(
            $gettext(
                "“%{name}” will be removed from Arches. Its images stay on the server.",
            ),
            { name: server.name },
        ),
        icon: "pi pi-exclamation-triangle",
        rejectProps: {
            label: $gettext("Cancel"),
            severity: "secondary",
            variant: "outlined",
        },
        acceptProps: {
            label: $gettext("Remove"),
            severity: "danger",
        },
        accept: () => removeServer(server),
    });
}

async function removeServer(server: ImageServer): Promise<void> {
    try {
        await remove(server.id);
        changed.notify();
        toast.add({
            severity: "success",
            summary: interpolate($gettext("Removed “%{name}”"), {
                name: server.name,
            }),
            life: TOAST_LIFE_MS,
        });
        showServer(null);
    } catch (caught) {
        toast.add({
            severity: "error",
            summary: interpolate($gettext("“%{name}” wasn't removed"), {
                name: server.name,
            }),
            detail: messageOf(caught),
            life: TOAST_LIFE_MS,
        });
    }
}

async function testOne(serverId: string): Promise<void> {
    await test(serverId);
    changed.notify();
}

function openAdd(): void {
    addError.value = null;
    isAddOpen.value = true;
}
</script>

<template>
    <main class="image-servers-page">
        <div class="page-intro">
            <div class="intro-text">
                <h1 class="title">{{ $gettext("Image servers") }}</h1>
                <p class="subtitle">
                    {{
                        $gettext(
                            "IIIF Image API servers that deliver the images in your services. Arches uploads to servers it manages; partner servers are read only.",
                        )
                    }}
                </p>
            </div>
            <span :title="addTitle">
                <Button
                    icon="pi pi-plus"
                    :label="$gettext('Add image server')"
                    :disabled="!canAdd"
                    @click="openAdd"
                />
            </span>
        </div>

        <Message
            v-if="setup && !canAdd"
            severity="secondary"
        >
            {{
                $gettext(
                    "Only administrators can add image servers. You can see which servers exist and whether they are working.",
                )
            }}
        </Message>

        <Skeleton
            v-if="isLoading && servers.length === 0"
            height="24rem"
        />
        <Message
            v-else-if="error"
            severity="error"
        >
            <div class="error">
                <span>
                    {{
                        interpolate(
                            $gettext(
                                "Image servers could not be loaded: %{error}",
                            ),
                            { error },
                        )
                    }}
                </span>
                <Button
                    size="small"
                    variant="outlined"
                    :label="$gettext('Try again')"
                    @click="load"
                />
            </div>
        </Message>
        <p
            v-else-if="servers.length === 0"
            class="no-servers"
        >
            {{
                $gettext(
                    "No image servers yet. Uploading images needs one; linking a partner’s service doesn’t.",
                )
            }}
        </p>
        <div
            v-else
            class="servers"
        >
            <ServerList
                :servers="servers"
                :selected-id="selected?.id"
                :testing="testing"
            />
            <ServerDetails
                v-if="selected"
                :server="selected"
                :is-testing="testing.includes(selected.id)"
                :is-saving="isSaving"
                :can-change="!!setup?.can_change"
                :can-delete="!!setup?.can_delete"
                :host="host"
                :field-errors="fieldErrors"
                @test-requested="testOne(selected.id)"
                @save-requested="saveServer"
                @remove-requested="requestRemove"
            />
        </div>

        <AddServerDialog
            v-model:visible="isAddOpen"
            :initial-kind="initialKind"
            :has-default="hasDefault"
            :host="host"
            :is-adding="isAdding"
            :error="addError"
            @add-requested="addServer"
        />
    </main>
</template>

<style scoped>
.image-servers-page {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    inline-size: 100%;
    max-inline-size: 136rem;
    margin-inline: auto;
    padding: 2rem 2.4rem 3.2rem;
}

.image-servers-page .page-intro {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.6rem;
}

.image-servers-page .intro-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.4rem;
}

.image-servers-page .title {
    font-size: 2rem;
}

.image-servers-page .subtitle,
.image-servers-page .no-servers {
    color: var(--p-text-muted-color);
}

.image-servers-page .no-servers {
    padding-block: 4.8rem;
    text-align: center;
}

.image-servers-page .error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
}

.image-servers-page .servers {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 2rem;
}
</style>
