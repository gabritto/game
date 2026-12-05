import { indexArenaStringPaths, renderSyntaxParts } from "./arena";
import { parseTypingJudgment } from "./parser";
import { arenaStrings, typedTermToStrategyString, typingJudgmentToStringParts, typingJudgmentToTypedTerm, visStrategy } from "./strategy";

const form = document.querySelector<HTMLFormElement>("#strategy-form");
const termInput = document.querySelector<HTMLInputElement>("#term-input");
const termHighlight = document.getElementById("term-highlight");
const errorMessage = document.getElementById("term-error");
const container = document.getElementById("arena");

if (!form || !termInput || !termHighlight || !errorMessage || !container) {
    throw new Error("Strategy form elements not found");
}

const renderStrategy = () => {
    termHighlight.replaceChildren();
    try {
        const source = termInput.value;
        const judgment = parseTypingJudgment(source);
        const typedTerm = typingJudgmentToTypedTerm(judgment);
        const [from, to] = arenaStrings(typedTerm);
        const paths = indexArenaStringPaths([...from, ...to]);
        termHighlight.append(renderSyntaxParts(typingJudgmentToStringParts(judgment, source), paths));
        termHighlight.scrollLeft = termInput.scrollLeft;
        const syntaxTitle = document.createElement("h2");
        syntaxTitle.textContent = "Strategy syntax";
        const syntax = document.createElement("p");
        syntax.id = "strategy-syntax";
        syntax.append(renderSyntaxParts([
            ...typedTermToStrategyString(typedTerm),
            { string: " : " },
            ...from,
            { string: " \u{2192} " },
            ...to,
        ], paths));
        const sequencesTitle = document.createElement("h2");
        sequencesTitle.textContent = "Strategy sequences";
        const sequences = document.createElement("div");
        sequences.className = "strategy-sequences";
        sequences.append(visStrategy(typedTerm, paths));
        container.replaceChildren(syntaxTitle, syntax, sequencesTitle, sequences);
        termInput.removeAttribute("aria-invalid");
        errorMessage.textContent = "";
        errorMessage.hidden = true;
    } catch (error) {
        container.replaceChildren();
        termInput.setAttribute("aria-invalid", "true");
        errorMessage.textContent = error instanceof Error ? error.message : String(error);
        errorMessage.hidden = false;
    }
};

termInput.addEventListener("input", () => termHighlight.replaceChildren());
termInput.addEventListener("scroll", () => { termHighlight.scrollLeft = termInput.scrollLeft; });
form.addEventListener("submit", event => {
    event.preventDefault();
    renderStrategy();
});

renderStrategy();