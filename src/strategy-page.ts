import "katex/dist/katex.min.css";
import { bindStrategyVisualizer } from "./visualizer-widgets.js";

const form = document.querySelector<HTMLFormElement>("#strategy-form");
const termInput = document.querySelector<HTMLInputElement>("#term-input");
const termHighlight = document.getElementById("term-highlight");
const errorMessage = document.getElementById("term-error");
const container = document.getElementById("arena");

if (!form || !termInput || !termHighlight || !errorMessage || !container) {
    throw new Error("Strategy form elements not found");
}

bindStrategyVisualizer({
    form,
    input: termInput,
    highlight: termHighlight,
    errorMessage,
    output: container,
    syntaxId: "strategy-syntax",
});