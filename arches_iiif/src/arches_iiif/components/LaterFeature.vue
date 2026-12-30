<script setup lang="ts">
// Wraps a control the design shows but a later release switches on. The
// control is rendered disabled by the caller; this explains why, on hover and
// to screen readers.
defineProps<{
    message: string;
}>();
</script>

<template>
    <span
        v-tooltip.bottom="message"
        class="later-feature"
    >
        <slot />
        <span class="visually-hidden">{{ message }}</span>
    </span>
</template>

<style scoped>
.later-feature {
    display: inline-flex;
    align-items: center;
}

.later-feature .visually-hidden {
    position: absolute;
    inline-size: 0.1rem;
    block-size: 0.1rem;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}
</style>
