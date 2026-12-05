import { arenaFromType, arenaToStringAndTree, indexArenaStringPaths, renderSyntaxParts, typeToStringParts, visArena } from "./arena.js";
import { parseType } from "./parser.js";

const form = document.querySelector<HTMLFormElement>("#arena-form");
const typeInput = document.querySelector<HTMLInputElement>("#type-input");
const typeHighlight = document.getElementById("type-highlight");
const errorMessage = document.getElementById("type-error");
const container = document.getElementById("arena");
if (!form || !typeInput || !typeHighlight || !errorMessage || !container) {
    throw new Error("Arena form elements not found");
}

const renderArena = () => {
    try {
        const source = typeInput.value;
        const type = parseType(source);
        const arena = arenaFromType(type);
        const { arenaString, arenaTree } = arenaToStringAndTree(arena);
        const paths = indexArenaStringPaths(arenaString);
        const syntaxTitle = document.createElement("h2");
        syntaxTitle.textContent = "Arena syntax";
        const syntax = document.createElement("p");
        syntax.id = "arena-syntax";
        syntax.append(renderSyntaxParts(arenaString, paths));
        const graphTitle = document.createElement("h2");
        graphTitle.textContent = "Arena graph";
        container.replaceChildren(syntaxTitle, syntax, graphTitle, visArena(arena, arenaTree, arenaString, paths));
        const matchedText = type.sourceString ?? source;
        const start = source.indexOf(matchedText);
        typeHighlight.replaceChildren(
            source.slice(0, start),
            renderSyntaxParts(typeToStringParts(type), paths),
            source.slice(start + matchedText.length),
        );
        typeHighlight.scrollLeft = typeInput.scrollLeft;
        typeInput.removeAttribute("aria-invalid");
        errorMessage.textContent = "";
        errorMessage.hidden = true;
    } catch (error) {
        container.replaceChildren();
        typeHighlight.replaceChildren();
        typeInput.setAttribute("aria-invalid", "true");
        errorMessage.textContent = error instanceof Error ? error.message : String(error);
        errorMessage.hidden = false;
    }
};

typeInput.addEventListener("input", () => typeHighlight.replaceChildren());
typeInput.addEventListener("scroll", () => { typeHighlight.scrollLeft = typeInput.scrollLeft; });
form.addEventListener("submit", event => {
    event.preventDefault();
    renderArena();
});

renderArena();