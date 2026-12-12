import { arenaFromType, arenaToStringAndTree, indexArenaStringPaths, renderSyntaxParts, typeToStringParts, visArena } from "./arena.js";
import { parseType, parseTypingJudgment, type TypeNode } from "./parser.js";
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

    const label = document.createElement("label");
    label.className = "vis-title";
    label.htmlFor = inputId;
    label.textContent = options.labelText;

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

    form.append(label, controls, errorMessage);

    const output = document.createElement("div");
    output.className = "vis-output";

    return { form, input, highlight, errorMessage, output };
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
            graph.append(visArena(arena, arenaTree, arenaString, paths));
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

function parseExplainerEvalTypes(source: string): [TypeNode, TypeNode] {
    const match = /^\s*ev\s*\(([\s\S]*)\)\s*$/.exec(source);
    if (!match) {
        throw new SyntaxError("Expected ev(A, B)");
    }
    const inner = match[1];
    let depth = 0;
    let commaIndex = -1;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
        else if (ch === "," && depth === 0) {
            if (commaIndex !== -1) throw new SyntaxError("Expected exactly two types in ev(A, B)");
            commaIndex = i;
        }
    }
    if (commaIndex === -1) {
        throw new SyntaxError("Expected two comma-separated types in ev(A, B)");
    }
    return [parseType(inner.slice(0, commaIndex)), parseType(inner.slice(commaIndex + 1))];
}

function buildStrategyDisplay(source: string, syntaxId?: string): {
    highlightContent?: DocumentFragment;
    syntax: HTMLParagraphElement;
    svg: SVGSVGElement;
} {
    const judgment = parseTypingJudgment(source);
    const typedTerm = typingJudgmentToTypedTerm(judgment);
    const [from, to] = arenaStrings(typedTerm);
    const paths = indexArenaStringPaths([...from, ...to]);

    const syntax = document.createElement("p");
    syntax.className = "syntax-output";
    if (syntaxId) syntax.id = syntaxId;
    syntax.append(renderSyntaxParts(typedTermToStrategyString(typedTerm), paths));

    const svg = visStrategy(typedTerm, paths);
    return {
        highlightContent: renderSyntaxParts(typingJudgmentToStringParts(judgment, source), paths),
        syntax,
        svg,
    };
}

function buildEvalStrategyDisplay(source: string, syntaxId?: string): {
    syntax: HTMLParagraphElement;
    svg: SVGSVGElement;
} {
    const [argumentType, resultType] = parseExplainerEvalTypes(source);
    const [from, to] = evalArenaStrings(argumentType, resultType);
    const paths = indexArenaStringPaths([...from, ...to]);

    const syntax = document.createElement("p");
    syntax.className = "syntax-output";
    if (syntaxId) syntax.id = syntaxId;
    syntax.append(renderEvalSyntax(argumentType, resultType));

    const svg = visEvalStrategy(argumentType, resultType, paths);
    return { syntax, svg };
}

function renderStrategyOutput(
    output: HTMLElement,
    syntax: HTMLParagraphElement,
    svg: SVGSVGElement,
): void {
    const syntaxSection = document.createElement("div");
    syntaxSection.className = "vis-syntax-section";
    const syntaxTitle = document.createElement("div");
    syntaxTitle.className = "vis-title";
    syntaxTitle.textContent = "Strategy syntax";
    syntaxSection.append(syntaxTitle, syntax);

    const sequences = document.createElement("div");
    sequences.className = "strategy-sequences";
    sequences.append(svg);

    output.replaceChildren(syntaxSection, sequences);
}

export function bindStrategyVisualizer(options: VisualizerBindings): void {
    const { form, input, highlight, errorMessage, output, syntaxId } = options;

    const renderStrategy = () => {
        highlight.replaceChildren();
        try {
            const { highlightContent, syntax, svg } = buildStrategyDisplay(input.value, syntaxId);
            if (highlightContent) {
                highlight.append(highlightContent);
                highlight.scrollLeft = input.scrollLeft;
            }
            renderStrategyOutput(output, syntax, svg);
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

export function mountArenaVisualizer(host: HTMLElement, source: string): void {
    host.classList.add("embedded-vis", "embedded-arena");

    const shell = createVisualizerShell({
        inputName: "type",
        labelText: "Type syntax",
        buttonText: "Build Arena",
        initialValue: source,
    });
    host.replaceChildren(shell.form, shell.output);
    bindArenaVisualizer(shell);
}

export function mountStrategyVisualizer(host: HTMLElement, source: string): void {
    host.classList.add("embedded-vis", "embedded-strategy");

    const shell = createVisualizerShell({
        inputName: "term",
        labelText: "Program syntax",
        buttonText: "Build Strategy",
        initialValue: source,
    });
    host.replaceChildren(shell.form, shell.output);
    bindStrategyVisualizer(shell);
}

export function mountEvalStrategyVisualizer(host: HTMLElement, source: string): void {
    host.classList.add("embedded-vis", "embedded-strategy");

    const shell = createVisualizerShell({
        inputName: "term",
        labelText: "Program syntax",
        buttonText: "Build Strategy",
        initialValue: source,
    });
    host.replaceChildren(shell.form, shell.output);

    const { form, input, highlight, errorMessage, output } = shell;
    const renderEval = () => {
        highlight.replaceChildren();
        try {
            const { syntax, svg } = buildEvalStrategyDisplay(input.value);
            renderStrategyOutput(output, syntax, svg);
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
    form.addEventListener("submit", event => {
        event.preventDefault();
        renderEval();
    });

    renderEval();
}
