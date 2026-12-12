import { arenaFromType, arenaToStringAndTree, indexArenaStringPaths, renderSyntaxParts, typeToStringParts, visArena, type TypeString } from "./arena.js";
import { parseType, parseTypingJudgment, type TypeNode } from "./parser.js";
import {
    arenaStrings,
    computeAlignedPanelTopYs,
    evalArenaStrings,
    layoutStrategyTrees,
    typedTermToStrategyString,
    typingJudgmentToStringParts,
    typingJudgmentToTypedTerm,
    visEvalStrategy,
    visStrategy,
    visStrategyTrees,
} from "./strategy.js";
import {
    applyCompositionOperator,
    applyCurryOperator,
    applyLeftPairingOperator,
    buildEvalBuiltIn,
    buildPlusBuiltIn,
    buildProjectionBuiltIn,
    type ExplorerEvaluation,
    type ExplorerModeId,
    type FormulaSegment,
    type OperatorEvaluation,
} from "./strategy-operators.js";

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

function renderFormulaSegments(segments: readonly FormulaSegment[]): DocumentFragment {
    const fragment = document.createDocumentFragment();
    for (const segment of segments) {
        if (segment.kind === "text") {
            if (segment.subscript) {
                const sub = document.createElement("sub");
                sub.textContent = segment.text;
                fragment.append(sub);
            } else {
                fragment.append(segment.text);
            }
        } else {
            fragment.append(renderSyntaxParts(segment.parts, segment.paths));
        }
    }
    return fragment;
}

function renderOperatorEvaluation(
    evaluation: OperatorEvaluation,
    options: { headingTag?: "h2" | "div"; resultSyntaxId?: string } = {},
): HTMLElement {
    const headingTag = options.headingTag ?? "div";
    const isSideBySidePair = evaluation.inputLayout === "side-by-side" && evaluation.inputs.length === 2;
    const compare = document.createElement("div");
    compare.className = isSideBySidePair ? "strategy-compare strategy-compare-three" : "strategy-compare";

    const buildArrowTrack = (arrowCenterY: number) => {
        const arrowTrack = document.createElement("div");
        arrowTrack.className = "strategy-compare-arrow";
        arrowTrack.setAttribute("aria-hidden", "true");

        const arrowBadge = document.createElement("div");
        arrowBadge.className = "strategy-compare-arrow-badge";
        arrowBadge.style.top = `${arrowCenterY}px`;

        const svgNs = "http://www.w3.org/2000/svg";
        const arrowSvg = document.createElementNS(svgNs, "svg");
        arrowSvg.setAttribute("viewBox", "0 0 44 20");
        arrowSvg.setAttribute("width", "44");
        arrowSvg.setAttribute("height", "20");
        arrowSvg.setAttribute("aria-hidden", "true");

        const shaft = document.createElementNS(svgNs, "line");
        shaft.setAttribute("x1", "4");
        shaft.setAttribute("y1", "10");
        shaft.setAttribute("x2", "34");
        shaft.setAttribute("y2", "10");
        shaft.setAttribute("stroke", "#444");
        shaft.setAttribute("stroke-width", "2");
        shaft.setAttribute("stroke-linecap", "round");

        const head = document.createElementNS(svgNs, "path");
        head.setAttribute("d", "M31 4.5 L41 10 L31 15.5 Z");
        head.setAttribute("fill", "#444");

        arrowSvg.append(shaft, head);
        arrowBadge.append(arrowSvg);
        arrowTrack.append(arrowBadge);
        return arrowTrack;
    };

    const buildPaneHeader = (colClass: string, text: string) => {
        const header = document.createElement("div");
        header.className = `${colClass} strategy-pane-header`;
        const title = document.createElement(headingTag);
        title.className = "strategy-pane-title";
        title.textContent = text;
        header.append(title);
        return header;
    };

    const buildSyntaxCell = (
        colClass: string,
        syntaxSegments: readonly FormulaSegment[],
        maxWidthPx?: number,
        id?: string,
    ) => {
        const cell = document.createElement("div");
        cell.className = `${colClass} strategy-syntax-cell`;

        const syntaxTitle = document.createElement("div");
        syntaxTitle.className = "vis-title";
        syntaxTitle.textContent = "Strategy syntax";

        const syntax = document.createElement("p");
        syntax.className = "syntax-output";
        if (id) syntax.id = id;
        if (maxWidthPx !== undefined) {
            syntax.style.maxWidth = `${maxWidthPx}px`;
        }
        syntax.append(renderFormulaSegments(syntaxSegments));
        cell.append(syntaxTitle, syntax);
        return cell;
    };

    const divider = document.createElement("div");
    divider.className = "strategy-compare-divider";
    divider.setAttribute("aria-hidden", "true");

    if (isSideBySidePair) {
        const [leftInput, rightInput] = evaluation.inputs;
        const leftRowOffset = leftInput.graphRowOffset ?? 0;
        const rightRowOffset = rightInput.graphRowOffset ?? 0;
        const resultRowOffset = evaluation.result.graphRowOffset ?? 0;

        const leftLayout = layoutStrategyTrees(
            leftInput.sequenceTrees,
            leftInput.paths,
            false,
            undefined,
            leftRowOffset,
            leftInput.panelRowAlignments,
        );
        const rightLayout = layoutStrategyTrees(
            rightInput.sequenceTrees,
            rightInput.paths,
            false,
            undefined,
            rightRowOffset,
            rightInput.panelRowAlignments,
        );
        const resultLayout = layoutStrategyTrees(
            evaluation.result.sequenceTrees,
            evaluation.result.paths,
            true,
            undefined,
            resultRowOffset,
            evaluation.result.panelRowAlignments,
        );
        const alignedPanelTopYs = computeAlignedPanelTopYs([leftLayout, rightLayout, resultLayout]);

        const firstResultPanel = resultLayout.panels[0];
        let arrowCenterY = 140;
        if (firstResultPanel && firstResultPanel.nodes.length > 0) {
            const topShift = (alignedPanelTopYs[0] ?? firstResultPanel.topY) - firstResultPanel.topY;
            const minNodeY = Math.min(...firstResultPanel.nodes.map(node => node.y)) + topShift;
            const maxNodeY = Math.max(...firstResultPanel.nodes.map(node => node.y)) + topShift;
            arrowCenterY = Math.round((minNodeY + maxNodeY) / 2);
        }

        const inputSep = document.createElement("div");
        inputSep.className = "strategy-compare-input-sep";
        inputSep.setAttribute("aria-hidden", "true");

        const leftBodyCell = document.createElement("div");
        leftBodyCell.className = "strategy-col-left strategy-body-cell";
        const leftSequences = document.createElement("div");
        leftSequences.className = "strategy-sequences";
        leftSequences.append(
            visStrategyTrees(
                leftInput.sequenceTrees,
                leftInput.paths,
                leftInput.ariaLabel,
                false,
                alignedPanelTopYs,
                leftRowOffset,
                leftInput.panelRowAlignments,
            ),
        );
        leftBodyCell.append(leftSequences);

        const midBodyCell = document.createElement("div");
        midBodyCell.className = "strategy-col-mid strategy-body-cell";
        const rightSequences = document.createElement("div");
        rightSequences.className = "strategy-sequences";
        rightSequences.append(
            visStrategyTrees(
                rightInput.sequenceTrees,
                rightInput.paths,
                rightInput.ariaLabel,
                false,
                alignedPanelTopYs,
                rightRowOffset,
                rightInput.panelRowAlignments,
            ),
        );
        midBodyCell.append(rightSequences);

        const rightBodyCell = document.createElement("div");
        rightBodyCell.className = "strategy-col-right strategy-body-cell";
        const resultSequences = document.createElement("div");
        resultSequences.className = "strategy-sequences";
        resultSequences.append(
            visStrategyTrees(
                evaluation.result.sequenceTrees,
                evaluation.result.paths,
                evaluation.result.ariaLabel,
                true,
                alignedPanelTopYs,
                resultRowOffset,
                evaluation.result.panelRowAlignments,
            ),
        );
        rightBodyCell.append(resultSequences);

        compare.append(
            buildPaneHeader("strategy-col-left", leftInput.paneTitle ?? "First strategy"),
            buildPaneHeader("strategy-col-mid", rightInput.paneTitle ?? "Second strategy"),
            buildPaneHeader("strategy-col-right", evaluation.result.paneTitle ?? "Result strategy"),
            buildSyntaxCell("strategy-col-left", leftInput.syntax, Math.max(Math.ceil(leftLayout.width), 360)),
            buildSyntaxCell("strategy-col-mid", rightInput.syntax, Math.max(Math.ceil(rightLayout.width), 360)),
            buildSyntaxCell(
                "strategy-col-right",
                evaluation.result.syntax,
                Math.max(Math.ceil(resultLayout.width), 400),
                options.resultSyntaxId,
            ),
            leftBodyCell,
            midBodyCell,
            rightBodyCell,
            inputSep,
            divider,
            buildArrowTrack(arrowCenterY),
        );
        return compare;
    }

    const [firstInput, ...restInputs] = evaluation.inputs;
    const firstInputRowOffset = firstInput.graphRowOffset ?? 0;
    const resultRowOffset = evaluation.result.graphRowOffset ?? 0;
    const firstInputLayout = layoutStrategyTrees(
        firstInput.sequenceTrees,
        firstInput.paths,
        false,
        undefined,
        firstInputRowOffset,
        firstInput.panelRowAlignments,
    );
    const resultLayout = layoutStrategyTrees(
        evaluation.result.sequenceTrees,
        evaluation.result.paths,
        true,
        undefined,
        resultRowOffset,
        evaluation.result.panelRowAlignments,
    );
    const alignedPanelTopYs = computeAlignedPanelTopYs([firstInputLayout, resultLayout]);

    const firstResultPanel = resultLayout.panels[0];
    let arrowCenterY = 140;
    if (firstResultPanel && firstResultPanel.nodes.length > 0) {
        const topShift = (alignedPanelTopYs[0] ?? firstResultPanel.topY) - firstResultPanel.topY;
        const minNodeY = Math.min(...firstResultPanel.nodes.map(node => node.y)) + topShift;
        const maxNodeY = Math.max(...firstResultPanel.nodes.map(node => node.y)) + topShift;
        arrowCenterY = Math.round((minNodeY + maxNodeY) / 2);
    }

    const leftBodyCell = document.createElement("div");
    leftBodyCell.className = "strategy-col-left strategy-body-cell";
    const firstSequences = document.createElement("div");
    firstSequences.className = "strategy-sequences";
    firstSequences.append(
        visStrategyTrees(
            firstInput.sequenceTrees,
            firstInput.paths,
            firstInput.ariaLabel,
            false,
            alignedPanelTopYs,
            firstInputRowOffset,
            firstInput.panelRowAlignments,
        ),
    );
    leftBodyCell.append(firstSequences);

    if (restInputs.length > 0) {
        const extraContainer = document.createElement("div");
        extraContainer.className = "operator-extra-inputs";

        for (const item of restInputs) {
            const itemEl = document.createElement("div");
            itemEl.className = "operator-extra-item";

            const itemSyntaxTitle = document.createElement("div");
            itemSyntaxTitle.className = "vis-title";
            itemSyntaxTitle.textContent = "Strategy syntax";

            const itemSyntax = document.createElement("p");
            itemSyntax.className = "syntax-output";
            itemSyntax.append(renderFormulaSegments(item.syntax));

            const itemSequences = document.createElement("div");
            itemSequences.className = "strategy-sequences";
            itemSequences.append(
                visStrategyTrees(
                    item.sequenceTrees,
                    item.paths,
                    item.ariaLabel,
                    false,
                    undefined,
                    item.graphRowOffset ?? 0,
                    item.panelRowAlignments,
                ),
            );

            itemEl.append(itemSyntaxTitle, itemSyntax, itemSequences);
            extraContainer.append(itemEl);
        }

        leftBodyCell.append(extraContainer);
    }

    const rightBodyCell = document.createElement("div");
    rightBodyCell.className = "strategy-col-right strategy-body-cell";
    const resultSequences = document.createElement("div");
    resultSequences.className = "strategy-sequences";
    resultSequences.append(
        visStrategyTrees(
            evaluation.result.sequenceTrees,
            evaluation.result.paths,
            evaluation.result.ariaLabel,
            true,
            alignedPanelTopYs,
            resultRowOffset,
            evaluation.result.panelRowAlignments,
        ),
    );
    rightBodyCell.append(resultSequences);

    compare.append(
        buildPaneHeader(
            "strategy-col-left",
            firstInput.paneTitle ?? (evaluation.inputs.length > 1 ? "Input strategies" : "Input strategy"),
        ),
        buildPaneHeader("strategy-col-right", evaluation.result.paneTitle ?? "Result strategy"),
        buildSyntaxCell("strategy-col-left", firstInput.syntax, Math.max(Math.ceil(firstInputLayout.width), 360)),
        buildSyntaxCell(
            "strategy-col-right",
            evaluation.result.syntax,
            Math.max(Math.ceil(resultLayout.width), 400),
            options.resultSyntaxId,
        ),
        leftBodyCell,
        rightBodyCell,
        divider,
        buildArrowTrack(arrowCenterY),
    );
    return compare;
}

export type OperatorEmbedOptions =
    | { operator: "curry"; input: string }
    | { operator: "pair"; left: string; right: string }
    | { operator: "compose"; first: string; second: string };

type OperatorFieldHandle = {
    input: HTMLInputElement;
    highlight: HTMLDivElement;
};

export function mountOperatorVisualizer(host: HTMLElement, options: OperatorEmbedOptions): void {
    host.classList.add("embedded-vis", "embedded-operator");

    const widgetId = nextWidgetId++;
    const errorId = `vis-error-${widgetId}`;

    const form = document.createElement("form");
    form.className = "vis-form operator-form";

    const errorMessage = document.createElement("pre");
    errorMessage.id = errorId;
    errorMessage.className = "syntax-error";
    errorMessage.setAttribute("role", "alert");
    errorMessage.hidden = true;

    const output = document.createElement("div");
    output.className = "vis-output operator-output";

    const fieldDefs: { name: string; label: string; initialValue: string }[] =
        options.operator === "curry"
            ? [{ name: "program", label: "Program syntax", initialValue: options.input }]
            : options.operator === "pair"
                ? [
                    { name: "left", label: "Left program", initialValue: options.left },
                    { name: "right", label: "Right program", initialValue: options.right },
                ]
                : [
                    { name: "first", label: "First program", initialValue: options.first },
                    { name: "second", label: "Second program", initialValue: options.second },
                ];

    const submitText =
        options.operator === "curry"
            ? "Apply Currying"
            : options.operator === "pair"
                ? "Apply Pairing"
                : "Apply Composition";

    const fields: OperatorFieldHandle[] = [];

    const createFieldElements = (def: { name: string; label: string; initialValue: string }, idx: number) => {
        const inputId = `vis-input-${widgetId}-${idx}`;
        const label = document.createElement("label");
        label.className = "vis-title";
        label.htmlFor = inputId;
        label.textContent = def.label;

        const syntaxField = document.createElement("div");
        syntaxField.className = "syntax-field";

        const highlight = document.createElement("div");
        highlight.className = "syntax-highlight";
        highlight.setAttribute("aria-hidden", "true");

        const input = document.createElement("input");
        input.id = inputId;
        input.name = def.name;
        input.type = "text";
        input.value = def.initialValue;
        input.required = true;
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("aria-describedby", errorId);

        input.addEventListener("input", () => highlight.replaceChildren());
        input.addEventListener("scroll", () => { highlight.scrollLeft = input.scrollLeft; });

        syntaxField.append(highlight, input);
        fields.push({ input, highlight });
        return { label, syntaxField };
    };

    const submitButton = document.createElement("button");
    submitButton.type = "submit";
    submitButton.textContent = submitText;

    if (fieldDefs.length === 1) {
        const { label, syntaxField } = createFieldElements(fieldDefs[0], 0);
        const controls = document.createElement("div");
        controls.className = "syntax-controls";
        controls.append(syntaxField, submitButton);
        form.append(label, controls, errorMessage);
    } else {
        const fieldsRow = document.createElement("div");
        fieldsRow.className = "operator-fields";
        fieldDefs.forEach((def, idx) => {
            const { label, syntaxField } = createFieldElements(def, idx);
            const group = document.createElement("div");
            group.className = "arg-field-group";
            group.append(label, syntaxField);
            fieldsRow.append(group);
        });
        const actions = document.createElement("div");
        actions.className = "operator-actions";
        actions.append(submitButton);
        form.append(fieldsRow, actions, errorMessage);
    }

    host.replaceChildren(form, output);

    const applyHighlight = (
        handle: OperatorFieldHandle | undefined,
        parts: TypeString | undefined,
        paths: Parameters<typeof renderSyntaxParts>[1],
    ) => {
        if (!handle) return;
        handle.highlight.replaceChildren();
        if (parts) {
            handle.highlight.append(renderSyntaxParts(parts, paths));
            handle.highlight.scrollLeft = handle.input.scrollLeft;
        }
    };

    const renderOperator = () => {
        for (const handle of fields) {
            handle.highlight.replaceChildren();
            handle.input.removeAttribute("aria-invalid");
        }
        try {
            const evaluation =
                options.operator === "curry"
                    ? applyCurryOperator(fields[0].input.value)
                    : options.operator === "pair"
                        ? applyLeftPairingOperator(fields[0].input.value, fields[1].input.value)
                        : applyCompositionOperator(fields[0].input.value, fields[1].input.value);

            evaluation.inputs.forEach((item, idx) => {
                applyHighlight(fields[idx], item.highlight, item.paths);
            });
            output.replaceChildren(renderOperatorEvaluation(evaluation));
            errorMessage.textContent = "";
            errorMessage.hidden = true;
        } catch (error) {
            output.replaceChildren();
            for (const handle of fields) {
                handle.input.setAttribute("aria-invalid", "true");
            }
            errorMessage.textContent = error instanceof Error ? error.message : String(error);
            errorMessage.hidden = false;
        }
    };

    form.addEventListener("submit", event => {
        event.preventDefault();
        renderOperator();
    });

    renderOperator();
}

type ExplorerFieldSpec = {
    name: string;
    label: string;
    defaultValue: string;
    placeholder?: string;
    narrow?: boolean;
};

type ExplorerModeSpec = {
    id: ExplorerModeId;
    group: "operator" | "builtin";
    name: string;
    symbol: FormulaSegment[];
    hint?: string;
    submitLabel?: string;
    fields: ExplorerFieldSpec[];
    evaluate: (values: readonly string[]) => ExplorerEvaluation;
};

const EXPLORER_MODE_SPECS: readonly ExplorerModeSpec[] = [
    {
        id: "curry",
        group: "operator",
        name: "Currying",
        symbol: [{ kind: "text", text: "p\u{03BB}" }],
        hint: "Accepts a well-typed program or built-in strategy (e.g. ev(nat, nat), plus, pi(1; nat, nat)).",
        submitLabel: "Apply Currying",
        fields: [
            {
                name: "program",
                label: "Well-typed program syntax",
                defaultValue: "x: nat, y: nat |- x + y",
                placeholder: "e.g. x: nat, y: nat |- x + y",
            },
        ],
        evaluate: ([program]) => applyCurryOperator(program),
    },
    {
        id: "pair",
        group: "operator",
        name: "Pairing",
        symbol: [
            { kind: "text", text: "\u{27E8}\u{27E8}\u{00B7}, \u{00B7}\u{27E9}\u{27E9}" },
            { kind: "text", text: "l", subscript: true },
        ],
        hint: "Both programs must share the same context arena. Also accepts built-in strategies (e.g. ev(nat, nat), plus, pi(1; nat, nat)).",
        submitLabel: "Apply Pairing",
        fields: [
            {
                name: "left",
                label: "Left program",
                defaultValue: "f: nat -> nat |- f 0",
                placeholder: "e.g. f: nat -> nat |- f 0",
            },
            {
                name: "right",
                label: "Right program",
                defaultValue: "f: nat -> nat |- f 1",
                placeholder: "e.g. f: nat -> nat |- f 1",
            },
        ],
        evaluate: ([left, right]) => applyLeftPairingOperator(left, right),
    },
    {
        id: "compose",
        group: "operator",
        name: "Composition",
        symbol: [{ kind: "text", text: ";" }],
        hint: "The result arena of the first program must match the context arena of the second. Also accepts built-in strategies (e.g. ev(nat, nat), plus).",
        submitLabel: "Apply Composition",
        fields: [
            {
                name: "first",
                label: "First program",
                defaultValue: "|- \\x: nat. x + 1",
                placeholder: "e.g. |- \\x: nat. x + 1",
            },
            {
                name: "second",
                label: "Second program",
                defaultValue: "f: nat -> nat |- f 2",
                placeholder: "e.g. f: nat -> nat |- f 2",
            },
        ],
        evaluate: ([first, second]) => applyCompositionOperator(first, second),
    },
    {
        id: "projection",
        group: "builtin",
        name: "Projection",
        symbol: [{ kind: "text", text: "\u{03C0}" }],
        hint: "Comma-separated context types (a single type gives the identity copycat).",
        submitLabel: "Build Projection",
        fields: [
            {
                name: "types",
                label: "Context types",
                defaultValue: "nat -> nat, nat",
                placeholder: "e.g. nat -> nat, nat",
            },
            {
                name: "index",
                label: "Index",
                defaultValue: "1",
                placeholder: "1",
                narrow: true,
            },
        ],
        evaluate: ([types, index]) => buildProjectionBuiltIn(types, index),
    },
    {
        id: "eval",
        group: "builtin",
        name: "Evaluation",
        symbol: [{ kind: "text", text: "ev" }],
        hint: "Enter argument and result types (e.g. nat, unit, nat -> nat, unit -> unit).",
        submitLabel: "Build Evaluation",
        fields: [
            {
                name: "argType",
                label: "Argument type",
                defaultValue: "nat",
                placeholder: "e.g. nat",
            },
            {
                name: "resType",
                label: "Result type",
                defaultValue: "nat",
                placeholder: "e.g. nat",
            },
        ],
        evaluate: ([argType, resType]) => buildEvalBuiltIn(argType, resType),
    },
    {
        id: "plus",
        group: "builtin",
        name: "Addition",
        symbol: [{ kind: "text", text: "plus" }],
        hint: "Built-in addition strategy on Nat \u{2297} Nat \u{2192} Nat.",
        fields: [],
        evaluate: () => buildPlusBuiltIn(),
    },
];

function renderExplorerEvaluation(evaluation: ExplorerEvaluation): HTMLElement {
    if (evaluation.kind === "builtin") {
        const container = document.createElement("div");
        container.className = "builtin-result";

        const syntaxSection = document.createElement("div");
        syntaxSection.className = "vis-syntax-section";

        const syntaxTitle = document.createElement("div");
        syntaxTitle.className = "vis-title";
        syntaxTitle.textContent = "Strategy syntax";

        const syntax = document.createElement("p");
        syntax.className = "syntax-output";
        syntax.id = "strategy-syntax";
        syntax.append(renderFormulaSegments(evaluation.result.syntax));

        syntaxSection.append(syntaxTitle, syntax);

        const sequences = document.createElement("div");
        sequences.className = "strategy-sequences";
        sequences.append(
            visStrategyTrees(
                evaluation.result.sequenceTrees,
                evaluation.result.paths,
                evaluation.result.ariaLabel,
                true,
            ),
        );

        container.append(syntaxSection, sequences);
        return container;
    }

    return renderOperatorEvaluation(evaluation, {
        headingTag: "h2",
        resultSyntaxId: "strategy-syntax",
    });
}

export type StrategyExplorerBindings = {
    selectorContainer: HTMLElement;
    form: HTMLFormElement;
    fieldsContainer: HTMLElement;
    hintEl: HTMLElement;
    submitButton: HTMLButtonElement;
    errorMessage: HTMLElement;
    output: HTMLElement;
    initialMode?: ExplorerModeId;
};

export function bindStrategyOperatorExplorer(options: StrategyExplorerBindings): void {
    const {
        selectorContainer,
        form,
        fieldsContainer,
        hintEl,
        submitButton,
        errorMessage,
        output,
    } = options;

    const specById = new Map<ExplorerModeId, ExplorerModeSpec>(EXPLORER_MODE_SPECS.map(spec => [spec.id, spec]));
    const savedValues = new Map<ExplorerModeId, string[]>(
        EXPLORER_MODE_SPECS.map(spec => [spec.id, spec.fields.map(field => field.defaultValue)]),
    );

    let currentMode: ExplorerModeId = options.initialMode ?? "curry";
    let activeFields: OperatorFieldHandle[] = [];
    const modeButtons = new Map<ExplorerModeId, HTMLButtonElement>();

    const buildSelectorGroup = (title: string, group: "operator" | "builtin") => {
        const groupEl = document.createElement("div");
        groupEl.className = "mode-group";

        const heading = document.createElement("span");
        heading.className = "mode-group-label";
        heading.textContent = title;

        const buttonsRow = document.createElement("div");
        buttonsRow.className = "mode-buttons";
        buttonsRow.setAttribute("role", "group");
        buttonsRow.setAttribute("aria-label", title);

        for (const spec of EXPLORER_MODE_SPECS.filter(item => item.group === group)) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mode-button";
            btn.dataset.mode = spec.id;

            const nameSpan = document.createElement("span");
            nameSpan.className = "mode-button-name";
            nameSpan.textContent = spec.name;

            const symSpan = document.createElement("span");
            symSpan.className = "mode-button-symbol";
            symSpan.append(renderFormulaSegments(spec.symbol));

            btn.append(nameSpan, symSpan);
            btn.addEventListener("click", () => selectMode(spec.id));
            modeButtons.set(spec.id, btn);
            buttonsRow.append(btn);
        }

        groupEl.append(heading, buttonsRow);
        return groupEl;
    };

    selectorContainer.replaceChildren(
        buildSelectorGroup("Strategy operators", "operator"),
        buildSelectorGroup("Built-in strategies", "builtin"),
    );

    const applyHighlight = (
        field: OperatorFieldHandle | undefined,
        parts: TypeString | undefined,
        paths: Parameters<typeof renderSyntaxParts>[1],
    ) => {
        if (!field) return;
        field.highlight.replaceChildren();
        if (parts) {
            field.highlight.append(renderSyntaxParts(parts, paths));
            field.highlight.scrollLeft = field.input.scrollLeft;
        }
    };

    const runCurrentMode = () => {
        const spec = specById.get(currentMode)!;
        const values = activeFields.map(field => field.input.value);
        savedValues.set(currentMode, values);

        for (const field of activeFields) {
            field.highlight.replaceChildren();
            field.input.removeAttribute("aria-invalid");
        }

        try {
            const evaluation = spec.evaluate(values);

            if (evaluation.kind === "operator") {
                evaluation.inputs.forEach((item, idx) => {
                    applyHighlight(activeFields[idx], item.highlight, item.paths);
                });
            } else {
                evaluation.inputHighlights.forEach((parts, idx) => {
                    applyHighlight(activeFields[idx], parts, evaluation.result.paths);
                });
            }

            output.replaceChildren(renderExplorerEvaluation(evaluation));
            errorMessage.textContent = "";
            errorMessage.hidden = true;
        } catch (error) {
            output.replaceChildren();
            for (const field of activeFields) {
                field.input.setAttribute("aria-invalid", "true");
            }
            errorMessage.textContent = error instanceof Error ? error.message : String(error);
            errorMessage.hidden = false;
        }
    };

    const selectMode = (modeId: ExplorerModeId) => {
        currentMode = modeId;
        const spec = specById.get(modeId)!;
        const values = savedValues.get(modeId) ?? spec.fields.map(field => field.defaultValue);

        for (const [id, btn] of modeButtons) {
            const isActive = id === modeId;
            btn.classList.toggle("is-active", isActive);
            btn.setAttribute("aria-pressed", String(isActive));
        }

        hintEl.textContent = spec.hint ?? "";
        hintEl.hidden = !spec.hint;

        activeFields = [];
        const fieldEls: HTMLElement[] = [];

        spec.fields.forEach((fieldSpec, idx) => {
            const row = document.createElement("div");
            row.className = fieldSpec.narrow ? "arg-field-group arg-field-narrow" : "arg-field-group";

            const inputId = `explore-arg-${spec.id}-${fieldSpec.name}`;
            const label = document.createElement("label");
            label.className = "vis-title";
            label.htmlFor = inputId;
            label.textContent = fieldSpec.label;

            const syntaxField = document.createElement("div");
            syntaxField.className = "syntax-field";

            const highlight = document.createElement("div");
            highlight.className = "syntax-highlight";
            highlight.setAttribute("aria-hidden", "true");

            const input = document.createElement("input");
            input.id = inputId;
            input.name = fieldSpec.name;
            input.type = "text";
            input.value = values[idx] ?? fieldSpec.defaultValue;
            input.required = true;
            input.autocomplete = "off";
            input.spellcheck = false;
            if (fieldSpec.placeholder) input.placeholder = fieldSpec.placeholder;
            input.setAttribute("aria-describedby", errorMessage.id);

            input.addEventListener("input", () => {
                highlight.replaceChildren();
                const currentVals = savedValues.get(currentMode) ?? [];
                currentVals[idx] = input.value;
                savedValues.set(currentMode, currentVals);
            });
            input.addEventListener("scroll", () => {
                highlight.scrollLeft = input.scrollLeft;
            });

            syntaxField.append(highlight, input);
            row.append(label, syntaxField);
            fieldEls.push(row);
            activeFields.push({ input, highlight });
        });

        fieldsContainer.replaceChildren(...fieldEls);
        fieldsContainer.hidden = fieldEls.length === 0;

        if (spec.submitLabel) {
            submitButton.textContent = spec.submitLabel;
            submitButton.hidden = false;
        } else {
            submitButton.hidden = true;
        }

        runCurrentMode();
    };

    form.addEventListener("submit", event => {
        event.preventDefault();
        runCurrentMode();
    });

    selectMode(currentMode);
}
