import { parseTypingJudgment } from "./parser";
import { arenaStrings, typedTermToStrategyString, typingJudgmentToTypedTerm, visStrategy } from "./strategy";

const form = document.querySelector<HTMLFormElement>("#strategy-form");
const termInput = document.querySelector<HTMLInputElement>("#term-input");
const errorMessage = document.getElementById("term-error");
const container = document.getElementById("arena");

if (!form || !termInput || !errorMessage || !container) {
    throw new Error("Strategy form elements not found");
}

const renderStrategy = () => {
    try {
        const typedTerm = typingJudgmentToTypedTerm(parseTypingJudgment(termInput.value));
        const syntaxTitle = document.createElement("h2");
        syntaxTitle.textContent = "Strategy syntax";
        const syntax = document.createElement("p");
        syntax.id = "strategy-syntax";
        const [from, to] = arenaStrings(typedTerm);
        syntax.textContent = `${typedTermToStrategyString(typedTerm)} : ${from} \u{2192} ${to} `;
        const sequencesTitle = document.createElement("h2");
        sequencesTitle.textContent = "Strategy sequences";
        container.replaceChildren(syntaxTitle, syntax, sequencesTitle, visStrategy(typedTerm));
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

form.addEventListener("submit", event => {
    event.preventDefault();
    renderStrategy();
});

renderStrategy();