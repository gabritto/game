<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { bindStrategyOperatorExplorer, type ExplorerInitialValues } from "../../src/visualizer-widgets.js";
import type { ExplorerModeId } from "../../src/strategy-operators.js";
import { scaledEmbedStyle, stopInputKeyPropagation } from "../utils/visualizer-embed";

const props = withDefaults(defineProps<{
  initialMode?: ExplorerModeId;
  operator?: ExplorerModeId;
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
  scale: 1,
});

const host = ref<HTMLElement | null>(null);
const wrapperStyle = computed(() => scaledEmbedStyle(props.scale));

let nextExplorerId = 1;

function buildInitialValues(): ExplorerInitialValues {
  return {
    curry: props.input !== undefined ? { program: props.input } : undefined,
    pair:
      props.left !== undefined || props.right !== undefined
        ? { left: props.left, right: props.right }
        : undefined,
    compose:
      props.first !== undefined || props.second !== undefined
        ? { first: props.first, second: props.second }
        : undefined,
    projection:
      props.types !== undefined || props.index !== undefined
        ? {
            types: props.types,
            index: props.index !== undefined ? String(props.index) : undefined,
          }
        : undefined,
    eval:
      props.arg !== undefined || props.result !== undefined
        ? { argType: props.arg, resType: props.result }
        : undefined,
  };
}

function mount() {
  if (!host.value) return;

  const errorId = `slide-explorer-error-${nextExplorerId++}`;

  const selectorContainer = document.createElement("div");
  selectorContainer.className = "mode-selector";

  const form = document.createElement("form");
  form.className = "operator-form";

  const fieldsContainer = document.createElement("div");
  fieldsContainer.className = "operator-fields";

  const hintEl = document.createElement("p");
  hintEl.className = "operator-hint";

  const actions = document.createElement("div");
  actions.className = "operator-actions";

  const submitButton = document.createElement("button");
  submitButton.type = "submit";
  submitButton.textContent = "Apply";
  actions.append(submitButton);

  const errorMessage = document.createElement("pre");
  errorMessage.id = errorId;
  errorMessage.className = "syntax-error";
  errorMessage.setAttribute("role", "alert");
  errorMessage.hidden = true;

  form.append(fieldsContainer, hintEl, actions, errorMessage);

  const output = document.createElement("div");
  output.className = "operator-output";

  host.value.replaceChildren(selectorContainer, form, output);

  bindStrategyOperatorExplorer({
    selectorContainer,
    form,
    fieldsContainer,
    hintEl,
    submitButton,
    errorMessage,
    output,
    initialMode: props.initialMode ?? props.operator ?? "curry",
    initialValues: buildInitialValues(),
  });
}

onMounted(mount);
watch(
  () => [
    props.initialMode,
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
