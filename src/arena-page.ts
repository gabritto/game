import { bindArenaVisualizer } from "./visualizer-widgets.js";

const form = document.querySelector<HTMLFormElement>("#arena-form");
const typeInput = document.querySelector<HTMLInputElement>("#type-input");
const typeHighlight = document.getElementById("type-highlight");
const errorMessage = document.getElementById("type-error");
const container = document.getElementById("arena");
if (!form || !typeInput || !typeHighlight || !errorMessage || !container) {
    throw new Error("Arena form elements not found");
}

bindArenaVisualizer({
    form,
    input: typeInput,
    highlight: typeHighlight,
    errorMessage,
    output: container,
    showTitles: true,
    syntaxId: "arena-syntax",
});