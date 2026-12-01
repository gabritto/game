import { parseTypingJudgment } from "./parser";
import { allInterleavings, arenaTreesFromTerm, typingJudgmentToTypedTerm, visSequences } from "./strategy";

const form = document.querySelector<HTMLFormElement>("#interleavings-form");
const termInput = document.querySelector<HTMLInputElement>("#term-input");
const errorMessage = document.getElementById("term-error");
const output = document.getElementById("interleavings-output");

if (!form || !termInput || !errorMessage || !output) {
    throw new Error("Interleavings form elements not found");
}

const renderInterleavings = () => {
    try {
        const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(termInput.value));
        const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
        const sequences = allInterleavings(contextArenaTree, resultArenaTree);
        const title = document.createElement("h2");
        title.textContent = `${sequences.length} ${sequences.length === 1 ? "sequence" : "sequences"}`;
        output.replaceChildren(title, visSequences(sequences, "Interleaving sequences"));
        termInput.removeAttribute("aria-invalid");
        errorMessage.textContent = "";
        errorMessage.hidden = true;
    } catch (error) {
        output.replaceChildren();
        termInput.setAttribute("aria-invalid", "true");
        errorMessage.textContent = error instanceof Error ? error.message : String(error);
        errorMessage.hidden = false;
    }
};

form.addEventListener("submit", event => {
    event.preventDefault();
    renderInterleavings();
});

renderInterleavings();