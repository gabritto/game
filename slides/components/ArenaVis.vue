<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { mountArenaVisualizer } from "../../src/visualizer-widgets.js";
import { scaledEmbedStyle, stopInputKeyPropagation } from "../utils/visualizer-embed";

const props = withDefaults(defineProps<{
  type?: string;
  scale?: number | string;
}>(), {
  type: "(nat x unit) -> nat",
  scale: 1,
});

const host = ref<HTMLElement | null>(null);
const wrapperStyle = computed(() => scaledEmbedStyle(props.scale));

function mount() {
  if (!host.value) return;
  mountArenaVisualizer(host.value, props.type);
}

onMounted(mount);
watch(() => props.type, mount);
</script>

<template>
  <div
    class="game-vis-embed"
    :style="wrapperStyle"
    @keydown="stopInputKeyPropagation"
    @keyup="stopInputKeyPropagation"
    @keypress="stopInputKeyPropagation"
  >
    <div ref="host" />
  </div>
</template>
