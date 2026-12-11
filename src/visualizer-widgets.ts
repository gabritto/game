import { arenaFromType, arenaToStringAndTree, indexArenaStringPaths, renderSyntaxParts, typeToStringParts, visArena } from "./arena.js";
import { parseStrategyInput, parseType, type TypeNode } from "./parser.js";
import { arenaStrings, evalArenaStrings, typedTermToStrategyString, typingJudgmentToStringParts, typingJudgmentToTypedTerm, visEvalStrategy, visStrategy } from "./strategy.js";

export type VisualizerBindings = {
    form: HTMLFormElement;
    input: HTMLInputElement;
    highlight: HTMLElement;
    errorMessage: HTMLElement;
    output: HTMLElement;
    syntaxId?: string;
};

let nextWidgetId = 1;

function createVisualizerShell(options: {
    inputName: string;
    labelText: string;
    buttonText: string;
    initialValue: string;
}) {
    const widgetId = nextWidgetId++;
    const inputId = `vis-input-${widgetId}`;
    const errorId = `vis-error-${widgetId}`;

    const form = document.createElement("form");
    form.className = "vis-form";

    const controls = document.createElement("div");
    controls.className = "syntax-controls";

    const syntaxField = document.createElement("div");
    syntaxField.className = "syntax-field";

    const highlight = document.createElement("div");
    highlight.className = "syntax-highlight";
    highlight.setAttribute("aria-hidden", "true");

    const input = document.createElement("input");
    input.id = inputId;
    input.name = options.inputName;
    input.type = "text";
    input.value = options.initialValue;
    input.required = true;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", options.labelText);
    input.setAttribute("aria-describedby", errorId);

    syntaxField.append(highlight, input);

    const button = document.createElement("button");
    button.type = "submit";
    button.textContent = options.buttonText;

    controls.append(syntaxField, button);

    const errorMessage = document.createElement("pre");
    errorMessage.id = errorId;
    errorMessage.className = "syntax-error";
    errorMessage.setAttribute("role", "alert");
    errorMessage.hidden = true;

    form.append(controls, errorMessage);

    const output = document.createElement("div");
    output.className = "vis-output";

    return { form, input, highlight, errorMessage, output };
}

function createErrorBanner(error: unknown): HTMLPreElement {
    const errorMessage = document.createElement("pre");
    errorMessage.className = "syntax-error";
    errorMessage.setAttribute("role", "alert");
    errorMessage.textContent = error instanceof Error ? error.message : String(error);
    return errorMessage;
}

export function bindArenaVisualizer(options: VisualizerBindings): void {
    const { form, input, highlight, errorMessage, output } = options;

    const renderArena = () => {
        try {
            const source = input.value;
            const type = parseType(source);
            const arena = arenaFromType(type);
            const { arenaString, arenaTree } = arenaToStringAndTree(arena);
            const paths = indexArenaStringPaths(arenaString);

            const graph = document.createElement("div");
            graph.className = "arena-graph";
            graph.append(visArena(arena, arenaTree, arenaString, paths, false));
            output.replaceChildren(graph);

            const matchedText = type.sourceString ?? source;
            const start = source.indexOf(matchedText);
            highlight.replaceChildren(
                source.slice(0, start),
                renderSyntaxParts(typeToStringParts(type), paths),
                source.slice(start + matchedText.length),
            );
            highlight.scrollLeft = input.scrollLeft;
            input.removeAttribute("aria-invalid");
            errorMessage.textContent = "";
            errorMessage.hidden = true;
        } catch (error) {
            output.replaceChildren();
            highlight.replaceChildren();
            input.setAttribute("aria-invalid", "true");
            errorMessage.textContent = error instanceof Error ? error.message : String(error);
            errorMessage.hidden = false;
        }
    };

    input.addEventListener("input", () => highlight.replaceChildren());
    input.addEventListener("scroll", () => { highlight.scrollLeft = input.scrollLeft; });
    form.addEventListener("submit", event => {
        event.preventDefault();
        renderArena();
    });

    renderArena();
}

function renderEvalSyntax(argumentType: TypeNode, resultType: TypeNode): DocumentFragment {
    const argArenaText = arenaToStringAndTree(arenaFromType(argumentType)).arenaString
        .map(piece => piece.string)
        .join("");
    const resArenaText = arenaToStringAndTree(arenaFromType(resultType)).arenaString
        .map(piece => piece.string)
        .join("");
    const fragment = document.createDocumentFragment();
    fragment.append("ev");
    const sub = document.createElement("sub");
    sub.textContent = `${argArenaText}, ${resArenaText}`;
    fragment.append(sub);
    return fragment;
}

function buildStrategyDisplay(source: string, syntaxId?: string): {
    highlightContent?: DocumentFragment;
    syntax: HTMLParagraphElement;
    sequences: HTMLDivElement;
} {
    const parsed = parseStrategyInput(source);
    const syntax = document.createElement("p");
    syntax.className = "syntax-output";
    if (syntaxId) syntax.id = syntaxId;

    const sequences = document.createElement("div");
    sequences.className = "strategy-sequences";

    if (parsed.kind === "EvalStrategy") {
        const [from, to] = evalArenaStrings(parsed.argumentType, parsed.resultType);
        const paths = indexArenaStringPaths([...from, ...to]);
        syntax.append(renderEvalSyntax(parsed.argumentType, parsed.resultType));
        sequences.append(visEvalStrategy(parsed.argumentType, parsed.resultType, paths));
        return { syntax, sequences };
    }

    const { judgment } = parsed;
    const typedTerm = typingJudgmentToTypedTerm(judgment);
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);

    syntax.append(renderSyntaxParts(typedTermToStrategyString(typedTerm), paths));
    sequences.append(visStrategy(typedTerm, paths));
    return {
        highlightContent: renderSyntaxParts(typingJudgmentToStringParts(judgment, source), paths),
        syntax,
        sequences,
    };
}

export function bindStrategyVisualizer(options: VisualizerBindings): void {
    const { form, input, highlight, errorMessage, output, syntaxId } = options;

    const renderStrategy = () => {
        highlight.replaceChildren();
        try {
            const { highlightContent, syntax, sequences } = buildStrategyDisplay(input.value, syntaxId);
            if (highlightContent) {
                highlight.append(highlightContent);
                highlight.scrollLeft = input.scrollLeft;
            }

            output.replaceChildren(syntax, sequences);
            input.removeAttribute("aria-invalid");
            errorMessage.textContent = "";
            errorMessage.hidden = true;
        } catch (error) {
            output.replaceChildren();
            input.setAttribute("aria-invalid", "true");
            errorMessage.textContent = error instanceof Error ? error.message : String(error);
            errorMessage.hidden = false;
        }
    };

    input.addEventListener("input", () => highlight.replaceChildren());
    input.addEventListener("scroll", () => { highlight.scrollLeft = input.scrollLeft; });
    form.addEventListener("submit", event => {
        event.preventDefault();
        renderStrategy();
    });

    renderStrategy();
}

export function mountArenaVisualizer(host: HTMLElement, source: string, isStatic = false): void {
    host.classList.add("embedded-vis", "embedded-arena");
    if (isStatic) {
        host.classList.add("embedded-static");
        try {
            const type = parseType(source);
            const arena = arenaFromType(type);
            const { arenaString, arenaTree } = arenaToStringAndTree(arena);
            const paths = indexArenaStringPaths(arenaString);
            const graph = document.createElement("div");
            graph.className = "arena-graph";
            graph.append(visArena(arena, arenaTree, arenaString, paths, true));
            host.replaceChildren(graph);
        } catch (error) {
            host.replaceChildren(createErrorBanner(error));
        }
        return;
    }

    const shell = createVisualizerShell({
        inputName: "type",
        labelText: "Type syntax",
        buttonText: "Build Arena",
        initialValue: source,
    });
    host.replaceChildren(shell.form, shell.output);
    bindArenaVisualizer(shell);
}

export function mountStrategyVisualizer(host: HTMLElement, source: string, isStatic = false): void {
    host.classList.add("embedded-vis", "embedded-strategy");
    if (isStatic) {
        host.classList.add("embedded-static");
        try {
            const { syntax, sequences } = buildStrategyDisplay(source);

            const grid = document.createElement("div");
            grid.className = "vis-static-grid";

            const syntaxTitle = document.createElement("div");
            syntaxTitle.className = "vis-side-title";
            syntaxTitle.textContent = "Strategy syntax";

            const sequencesTitle = document.createElement("div");
            sequencesTitle.className = "vis-side-title vis-side-title-graph";
            sequencesTitle.textContent = "Strategy sequences";

            grid.append(syntaxTitle, syntax, sequencesTitle, sequences);
            host.replaceChildren(grid);
        } catch (error) {
            host.replaceChildren(createErrorBanner(error));
        }
        return;
    }

    const shell = createVisualizerShell({
        inputName: "term",
        labelText: "Well-typed term syntax",
        buttonText: "Build Strategy",
        initialValue: source,
    });
    host.replaceChildren(shell.form, shell.output);
    bindStrategyVisualizer(shell);
}
