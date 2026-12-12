import "katex/dist/katex.min.css";
import { bindStrategyOperatorExplorer } from "./visualizer-widgets.js";

const selectorContainer = document.getElementById("mode-selector");
const form = document.querySelector<HTMLFormElement>("#operator-form");
const fieldsContainer = document.getElementById("operator-fields");
const hintEl = document.getElementById("operator-hint");
const submitButton = document.querySelector<HTMLButtonElement>("#operator-submit");
const errorMessage = document.getElementById("operator-error");
const output = document.getElementById("operator-output");

if (
    !selectorContainer ||
    !form ||
    !fieldsContainer ||
    !hintEl ||
    !submitButton ||
    !errorMessage ||
    !output
) {
    throw new Error("Strategy explorer elements not found");
}

bindStrategyOperatorExplorer({
    selectorContainer,
    form,
    fieldsContainer,
    hintEl,
    submitButton,
    errorMessage,
    output,
});
