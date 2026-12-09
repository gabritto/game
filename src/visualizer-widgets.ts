import { arenaFromType, arenaToStringAndTree, indexArenaStringPaths, renderSyntaxParts, typeToStringParts, visArena } from "./arena.js";
import { parseType, parseTypingJudgment } from "./parser.js";
import { arenaStrings, typedTermToStrategyString, typingJudgmentToStringParts, typingJudgmentToTypedTerm, visStrategy } from "./strategy.js";

export type VisualizerBindings = {
    form: HTMLFormElement;
    input: HTMLInputElement;
    highlight: HTMLElement;
    errorMessage: HTMLElement;
    output: HTMLElement;
    showTitles?: boolean;
    showSyntax?: boolean;
    syntaxId?: string;
};

export type MountVisualizerOptions = {
    initialValue: string;
    showTitles?: boolean;
    showSyntax?: boolean;
};

let nextWidgetId = 1;

function createVisualizerShell(options: {
    inputName: string;
    labelText: string;
    buttonText: string;
    initialValue: string;
    showTitles: boolean;
}) {
    const widgetId = nextWidgetId++;
    const inputId = `vis-input-${widgetId}`;
    const errorId = `vis-error-${widgetId}`;

    const form = document.createElement("form");
    form.className = "vis-form";

    if (options.showTitles) {
        const label = document.createElement("label");
        label.htmlFor = inputId;
        label.textContent = options.labelText;
        form.append(label);
    }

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
    if (!options.showTitles) {
        input.setAttribute("aria-label", options.labelText);
    }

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

export function bindArenaVisualizer(options: VisualizerBindings): void {
    const { form, input, highlight, errorMessage, output, showTitles = true, showSyntax = true, syntaxId } = options;

    const renderArena = () => {
        try {
            const source = input.value;
            const type = parseType(source);
            const arena = arenaFromType(type);
            const { arenaString, arenaTree } = arenaToStringAndTree(arena);
            const paths = indexArenaStringPaths(arenaString);

            const children: Node[] = [];
            if (showSyntax) {
                if (showTitles) {
                    const syntaxTitle = document.createElement("h2");
                    syntaxTitle.textContent = "Arena syntax";
                    children.push(syntaxTitle);
                }
                const syntax = document.createElement("p");
                syntax.className = "syntax-output";
                if (syntaxId) syntax.id = syntaxId;
                syntax.append(renderSyntaxParts(arenaString, paths));
                children.push(syntax);
            }

            if (showTitles) {
                const graphTitle = document.createElement("h2");
                graphTitle.textContent = "Arena graph";
                children.push(graphTitle);
            }
            const graph = document.createElement("div");
            graph.className = "arena-graph";
            graph.append(visArena(arena, arenaTree, arenaString, paths));
            children.push(graph);

            output.replaceChildren(...children);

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

export function bindStrategyVisualizer(options: VisualizerBindings): void {
    const { form, input, highlight, errorMessage, output, showTitles = true, showSyntax = true, syntaxId } = options;

    const renderStrategy = () => {
        highlight.replaceChildren();
        try {
            const source = input.value;
            const judgment = parseTypingJudgment(source);
            const typedTerm = typingJudgmentToTypedTerm(judgment);
            const [from, to] = arenaStrings(typedTerm);
            const paths = indexArenaStringPaths([...from, ...to]);

            highlight.append(renderSyntaxParts(typingJudgmentToStringParts(judgment, source), paths));
            highlight.scrollLeft = input.scrollLeft;

            const children: Node[] = [];
            if (showSyntax) {
                if (showTitles) {
                    const syntaxTitle = document.createElement("h2");
                    syntaxTitle.textContent = "Strategy syntax";
                    children.push(syntaxTitle);
                }
                const syntax = document.createElement("p");
                syntax.className = "syntax-output";
                if (syntaxId) syntax.id = syntaxId;
                syntax.append(renderSyntaxParts([
                    ...typedTermToStrategyString(typedTerm),
                    { string: " : " },
                    ...from,
                    { string: " \u{2192} " },
                    ...to,
                ], paths));
                children.push(syntax);
            }

            if (showTitles) {
                const sequencesTitle = document.createElement("h2");
                sequencesTitle.textContent = "Strategy sequences";
                children.push(sequencesTitle);
            }
            const sequences = document.createElement("div");
            sequences.className = "strategy-sequences";
            sequences.append(visStrategy(typedTerm, paths));
            children.push(sequences);

            output.replaceChildren(...children);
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

export function mountArenaVisualizer(host: HTMLElement, options: MountVisualizerOptions): void {
    const showTitles = options.showTitles ?? false;
    const showSyntax = options.showSyntax ?? showTitles;
    const shell = createVisualizerShell({
        inputName: "type",
        labelText: "Type syntax",
        buttonText: "Build Arena",
        initialValue: options.initialValue,
        showTitles,
    });
    host.classList.add("embedded-vis", "embedded-arena");
    host.replaceChildren(shell.form, shell.output);
    bindArenaVisualizer({ ...shell, showTitles, showSyntax });
}

export function mountStrategyVisualizer(host: HTMLElement, options: MountVisualizerOptions): void {
    const showTitles = options.showTitles ?? false;
    const showSyntax = options.showSyntax ?? true;
    const shell = createVisualizerShell({
        inputName: "term",
        labelText: "Well-typed term syntax",
        buttonText: "Build Strategy",
        initialValue: options.initialValue,
        showTitles,
    });
    host.classList.add("embedded-vis", "embedded-strategy");
    host.replaceChildren(shell.form, shell.output);
    bindStrategyVisualizer({ ...shell, showTitles, showSyntax });
}
