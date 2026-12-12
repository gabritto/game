import {
    renderSyntaxParts,
    type TypeString,
} from "./arena.js";
import {
    computeAlignedPanelTopYs,
    layoutStrategyTrees,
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
} from "./strategy-operators.js";

type FieldSpec = {
    name: string;
    label: string;
    defaultValue: string;
    placeholder?: string;
    narrow?: boolean;
};

type ModeSpec = {
    id: ExplorerModeId;
    group: "operator" | "builtin";
    name: string;
    symbol: FormulaSegment[];
    hint?: string;
    submitLabel?: string;
    fields: FieldSpec[];
    evaluate: (values: readonly string[]) => ExplorerEvaluation;
};

const MODE_SPECS: readonly ModeSpec[] = [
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

function renderEvaluationResult(evaluation: ExplorerEvaluation): HTMLElement {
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
        const title = document.createElement("h2");
        title.className = "strategy-pane-title";
        title.textContent = text;
        header.append(title);
        return header;
    };

    const buildSyntaxCell = (colClass: string, syntaxSegments: ExplorerEvaluation["result"]["syntax"], id?: string) => {
        const cell = document.createElement("div");
        cell.className = `${colClass} strategy-syntax-cell`;

        const syntaxTitle = document.createElement("div");
        syntaxTitle.className = "vis-title";
        syntaxTitle.textContent = "Strategy syntax";

        const syntax = document.createElement("p");
        syntax.className = "syntax-output";
        if (id) syntax.id = id;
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
            buildSyntaxCell("strategy-col-left", leftInput.syntax),
            buildSyntaxCell("strategy-col-mid", rightInput.syntax),
            buildSyntaxCell("strategy-col-right", evaluation.result.syntax, "strategy-syntax"),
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
        const minNodeY = Math.min(...firstResultPanel.nodes.map(node => node.y));
        const maxNodeY = Math.max(...firstResultPanel.nodes.map(node => node.y));
        arrowCenterY = Math.round((minNodeY + maxNodeY) / 2);
    }

    // === Row 3: Strategy sequences (panel-aligned across left and right) ===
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
        buildPaneHeader("strategy-col-left", evaluation.inputs.length > 1 ? "Input strategies" : "Input strategy"),
        buildPaneHeader("strategy-col-right", "Result strategy"),
        buildSyntaxCell("strategy-col-left", firstInput.syntax),
        buildSyntaxCell("strategy-col-right", evaluation.result.syntax, "strategy-syntax"),
        leftBodyCell,
        rightBodyCell,
        divider,
        buildArrowTrack(arrowCenterY),
    );
    return compare;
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

type ActiveField = {
    input: HTMLInputElement;
    highlight: HTMLDivElement;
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

    const specById = new Map<ExplorerModeId, ModeSpec>(MODE_SPECS.map(spec => [spec.id, spec]));
    const savedValues = new Map<ExplorerModeId, string[]>(
        MODE_SPECS.map(spec => [spec.id, spec.fields.map(field => field.defaultValue)]),
    );

    let currentMode: ExplorerModeId = options.initialMode ?? "curry";
    let activeFields: ActiveField[] = [];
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

        for (const spec of MODE_SPECS.filter(item => item.group === group)) {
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
        field: ActiveField | undefined,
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

            output.replaceChildren(renderEvaluationResult(evaluation));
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
