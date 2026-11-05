import { arenaFromType, arenaToString, visArena } from "./arena.js";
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
        const title = document.createElement("h2");
        title.id = "arena-title";
        title.textContent = arenaToString(arena);
        container.replaceChildren(title, visArena(arena));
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