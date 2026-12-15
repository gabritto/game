<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { mountStrategyVisualizer } from "../../src/visualizer-widgets.js";
import { scaledEmbedStyle, stopInputKeyPropagation } from "../utils/visualizer-embed";

const props = withDefaults(defineProps<{
  program?: string;
  scale?: number | string;
}>(), {
  program: "|- \\x: nat. x + 1",
  scale: 1,
});

const host = ref<HTMLElement | null>(null);
const wrapperStyle = computed(() => scaledEmbedStyle(props.scale));

function mount() {
  if (!host.value) return;
  mountStrategyVisualizer(host.value, props.program);
}

onMounted(mount);
watch(() => props.program, mount);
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
