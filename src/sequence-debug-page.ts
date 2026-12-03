import { parseType, parseTypingJudgment } from "./parser";
import { allInterleavings, arenaTreesFromTerm, evalSequencesFromTypes, typingJudgmentToTypedTerm, visSequences } from "./strategy";

const form = document.querySelector<HTMLFormElement>("form[data-sequence-mode]");
const errorMessage = document.getElementById("term-error");
const output = document.querySelector("[data-sequence-output]");

if (!form || !errorMessage || !output) {
    throw new Error("Sequence debug form elements not found");
}

const isEvaluation = form.dataset.sequenceMode === "eval";
const termInput = form.querySelector<HTMLInputElement>("#term-input");
const argumentInput = form.querySelector<HTMLInputElement>("#argument-input");
const resultInput = form.querySelector<HTMLInputElement>("#result-input");
const inputs = form.querySelectorAll("input");

function readInput<Value>(input: HTMLInputElement | null, parse: (source: string) => Value): Value {
    if (!input) throw new Error("Sequence debug input not found");
    try {
        return parse(input.value);
    } catch (error) {
        input.setAttribute("aria-invalid", "true");
        throw error;
    }
}

function interleavingsFromTerm(typedTerm: ReturnType<typeof typingJudgmentToTypedTerm>) {
    const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
    return allInterleavings(contextArenaTree, resultArenaTree);
}

const renderSequences = () => {
    inputs.forEach(input => input.removeAttribute("aria-invalid"));
    try {
        const sequences = isEvaluation
            ? evalSequencesFromTypes(readInput(argumentInput, parseType), readInput(resultInput, parseType)).sequences
            : interleavingsFromTerm(readInput(termInput, source => typingJudgmentToTypedTerm(parseTypingJudgment(source))));
        const title = document.createElement("h2");
        title.textContent = `${sequences.length} ${sequences.length === 1 ? "sequence" : "sequences"}`;
        output.replaceChildren(title);
        if (sequences.length > 0) {
            output.append(visSequences(sequences, isEvaluation ? "Evaluation sequences" : "Interleaving sequences"));
        }
        errorMessage.textContent = "";
        errorMessage.hidden = true;
    } catch (error) {
        output.replaceChildren();
        errorMessage.textContent = error instanceof Error ? error.message : String(error);
        errorMessage.hidden = false;
    }
};

form.addEventListener("submit", event => {
    event.preventDefault();
    renderSequences();
});

renderSequences();