<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import {
    ACCEPTED_FILES,
    fileSize,
} from "@/arches_iiif/ServicePage/ImagesTab/image-uploads.ts";

import type { UploadRow } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";

const FILES_ADDED_EVENT = "files-added" as const;
const FILE_REMOVED_EVENT = "file-removed" as const;
const PERCENT = 100;

interface FilesAddedEvent {
    files: File[];
}

interface FileRemovedEvent {
    key: number;
}

// The files chosen in the Add images dialog: a drop area until there are
// some, then a row for each with its upload progress.
const props = defineProps<{
    rows: UploadRow[];
    // True while uploading: no files can be added or removed.
    isBusy: boolean;
}>();

const emit = defineEmits<{
    (event: typeof FILES_ADDED_EVENT, payload: FilesAddedEvent): void;
    (event: typeof FILE_REMOVED_EVENT, payload: FileRemovedEvent): void;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();

const fileInput = ref<HTMLInputElement | null>(null);
const isDropTarget = ref(false);

const summary = computed((): string =>
    interpolate(
        $ngettext(
            "%{count} file · %{size}",
            "%{count} files · %{size}",
            props.rows.length,
        ),
        {
            count: props.rows.length,
            size: fileSize(
                props.rows.reduce((total, row) => total + row.file.size, 0),
                current,
            ),
        },
    ),
);

const progress = computed((): string => {
    const added = props.rows.filter((row) => row.state === "added").length;
    const failed = props.rows.filter((row) => row.state === "failed").length;
    const left = props.rows.length - added - failed;
    if (added + failed === 0 && !props.isBusy) {
        return "";
    }
    return interpolate(
        $gettext("%{added} added, %{failed} failed, %{left} to go"),
        { added, failed, left },
    );
});

function browse(): void {
    fileInput.value?.click();
}

function addFiles(files: FileList | null | undefined): void {
    const chosen = Array.from(files ?? []);
    if (chosen.length > 0 && !props.isBusy) {
        emit(FILES_ADDED_EVENT, { files: chosen });
    }
}

function choose(event: Event): void {
    const input = event.target as HTMLInputElement;
    addFiles(input.files);
    // So choosing the same file again still counts as a change.
    input.value = "";
}

function drop(event: DragEvent): void {
    isDropTarget.value = false;
    addFiles(event.dataTransfer?.files);
}

function stateText(row: UploadRow): string {
    switch (row.state) {
        case "uploading":
            return interpolate($gettext("%{percent}%"), {
                percent: Math.round(row.sent * PERCENT),
            });
        case "added":
            return $gettext("Added");
        case "failed":
            return $gettext("Failed");
        default:
            return fileSize(row.file.size, current);
    }
}
</script>

<template>
    <div
        class="upload-list"
        :class="{ 'drop-target': isDropTarget }"
        @dragover.prevent="isDropTarget = !props.isBusy"
        @dragleave="isDropTarget = false"
        @drop.prevent="drop"
    >
        <input
            ref="fileInput"
            class="file-input"
            type="file"
            multiple
            :accept="ACCEPTED_FILES"
            :aria-label="$gettext('Choose image files')"
            @change="choose"
        />
        <div
            v-if="props.rows.length === 0"
            class="empty"
        >
            <i
                class="pi pi-images"
                aria-hidden="true"
            />
            <strong>{{ $gettext("Drop image files here") }}</strong>
            <span class="hint">
                {{ $gettext("JPEG, PNG, TIFF or JPEG 2000") }}
            </span>
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Browse files')"
                @click="browse"
            />
        </div>
        <template v-else>
            <div class="list-header">
                <strong>{{ summary }}</strong>
                <span class="upload-progress">{{ progress }}</span>
                <Button
                    size="small"
                    variant="outlined"
                    :label="$gettext('Add more files')"
                    :disabled="props.isBusy"
                    @click="browse"
                />
            </div>
            <ul :aria-label="$gettext('Files to add')">
                <li
                    v-for="row in props.rows"
                    :key="row.key"
                    class="file-row"
                    :class="row.state"
                >
                    <span class="row-line">
                        <i
                            class="pi pi-image"
                            aria-hidden="true"
                        />
                        <span class="name">{{ row.file.name }}</span>
                        <span
                            class="bar"
                            aria-hidden="true"
                        >
                            <span
                                class="fill"
                                :style="{
                                    inlineSize: `${row.sent * PERCENT}%`,
                                }"
                            />
                        </span>
                        <span class="state">{{ stateText(row) }}</span>
                        <button
                            v-if="row.state === 'waiting'"
                            class="remove-file"
                            type="button"
                            :disabled="props.isBusy"
                            :aria-label="
                                interpolate($gettext('Remove %{file}'), {
                                    file: row.file.name,
                                })
                            "
                            @click="emit(FILE_REMOVED_EVENT, { key: row.key })"
                        >
                            <i
                                class="pi pi-times"
                                aria-hidden="true"
                            />
                        </button>
                    </span>
                    <span
                        v-if="row.reason"
                        class="reason"
                    >
                        {{ row.reason }}
                    </span>
                </li>
            </ul>
        </template>
    </div>
</template>

<style scoped>
.upload-list {
    overflow: hidden;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
}

.upload-list.drop-target {
    outline: 0.2rem dashed var(--p-primary-color);
    outline-offset: 0.2rem;
}

.upload-list .file-input {
    display: none;
}

.upload-list .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    padding: 2.4rem 1.6rem;
    border: 0.2rem dashed var(--p-form-field-border-color);
    border-radius: 0.4rem;
    text-align: center;
}

.upload-list .empty .pi-images {
    color: var(--p-text-muted-color);
    font-size: 2.4rem;
}

.upload-list .hint {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.upload-list .list-header {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.8rem 1.2rem;
    background: var(--p-content-hover-background);
    font-size: 1.2rem;
}

.upload-list .list-header strong {
    flex: 1;
}

.upload-list .upload-progress {
    color: var(--p-text-muted-color);
}

.upload-list ul {
    max-block-size: 24rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
}

.upload-list .file-row {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.6rem 1.2rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    font-size: 1.2rem;
}

.upload-list .row-line {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.upload-list .pi-image {
    color: var(--p-text-muted-color);
}

.upload-list .name {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.upload-list .bar {
    display: block;
    inline-size: 12rem;
    block-size: 0.4rem;
    overflow: hidden;
    border-radius: 0.2rem;
    background: var(--p-content-border-color);
}

.upload-list .fill {
    display: block;
    block-size: 100%;
    background: var(--p-primary-color);
}

.upload-list .added .fill {
    background: var(--iiif-live-color);
}

.upload-list .state {
    inline-size: 7rem;
    color: var(--p-text-muted-color);
    text-align: end;
}

.upload-list .added .state {
    color: var(--iiif-live-color);
}

.upload-list .failed .state,
.upload-list .reason {
    color: var(--p-red-600);
}

.upload-list .reason {
    padding-inline-start: 2.4rem;
}

.upload-list .remove-file {
    display: flex;
    padding: 0.2rem;
    border: 0;
    background: none;
    color: var(--p-text-muted-color);
    cursor: pointer;
}
</style>
