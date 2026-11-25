import { arenaFromType, arenaToStringAndTree, getArenaColor, indexArenaStringPaths, visArena } from "./arena.js";
import { parseType } from "./parser.js";

const form = document.querySelector<HTMLFormElement>("#arena-form");
const typeInput = document.querySelector<HTMLInputElement>("#type-input");
const errorMessage = document.getElementById("type-error");
const container = document.getElementById("arena");
if (!form || !typeInput || !errorMessage || !container) {
    throw new Error("Arena form elements not found");
}

const renderArena = () => {
    try {
        const arena = arenaFromType(parseType(typeInput.value));
        const { arenaString, arenaTree } = arenaToStringAndTree(arena);
        const paths = indexArenaStringPaths(arenaString);
        const title = document.createElement("h2");
        title.id = "arena-title";
        for (const piece of arenaString) {
            const id = piece.path === undefined ? undefined : paths.getId(piece.path);
            if (id === undefined) {
                title.append(document.createTextNode(piece.string));
                continue;
            }
            const span = document.createElement("span");
            span.className = "arena-highlight";
            span.dataset.arenaPath = JSON.stringify(piece.path);
            span.style.backgroundColor = getArenaColor(id);
            span.textContent = piece.string;
            title.append(span);
        }
        container.replaceChildren(title, visArena(arenaTree, arenaString, paths));
        typeInput.removeAttribute("aria-invalid");
        errorMessage.textContent = "";
        errorMessage.hidden = true;
    } catch (error) {
        container.replaceChildren();
        typeInput.setAttribute("aria-invalid", "true");
        errorMessage.textContent = error instanceof Error ? error.message : String(error);
        errorMessage.hidden = false;
    }
};

form.addEventListener("submit", event => {
    event.preventDefault();
    renderArena();
});

renderArena();