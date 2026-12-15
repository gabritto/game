<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { mountOperatorVisualizer, type OperatorEmbedOptions } from "../../src/visualizer-widgets.js";
import { scaledEmbedStyle, stopInputKeyPropagation } from "../utils/visualizer-embed";

const props = withDefaults(defineProps<{
  operator?: "curry" | "pair" | "compose" | "projection" | "eval";
  input?: string;
  left?: string;
  right?: string;
  first?: string;
  second?: string;
  types?: string;
  index?: string | number;
  arg?: string;
  result?: string;
  scale?: number | string;
}>(), {
  operator: "curry",
  scale: 1,
});

const host = ref<HTMLElement | null>(null);
const wrapperStyle = computed(() => scaledEmbedStyle(props.scale));

function buildOptions(): OperatorEmbedOptions {
  switch (props.operator) {
    case "curry":
      return {
        operator: "curry",
        input: props.input ?? "x: nat, y: nat |- x + y",
      };
    case "pair":
      return {
        operator: "pair",
        left: props.left ?? "|- \\x: nat. x",
        right: props.right ?? "|- 0",
      };
    case "compose":
      return {
        operator: "compose",
        first: props.first ?? "|- \\x: nat. x",
        second: props.second ?? "f: nat -> nat |- f 0",
      };
    case "projection":
      return {
        operator: "projection",
        types: props.types ?? "nat, nat",
        index: String(props.index ?? "2"),
      };
    case "eval":
      return {
        operator: "eval",
        argType: props.arg ?? "nat",
        resType: props.result ?? "nat",
      };
  }
}

function mount() {
  if (!host.value) return;
  mountOperatorVisualizer(host.value, buildOptions());
}

onMounted(mount);
watch(
  () => [
    props.operator,
    props.input,
    props.left,
    props.right,
    props.first,
    props.second,
    props.types,
    props.index,
    props.arg,
    props.result,
  ],
  mount,
);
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
