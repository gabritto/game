import {
    arenaFromType,
    arenaToStringAndTree,
    indexArenaStringPaths,
    typeToStringParts,
    visConfig,
    type Arena,
    type ArenaPath,
    type ArenaPathIndex,
    type ArenaString,
    type TypeString,
} from "./arena.ts";
import {
    parseStrategyInput,
    parseType,
    parseTypeList,
    type LocatedTypeNode,
    type TypeNode,
} from "./parser.ts";
import {
    composeStrategy,
    contextBindingPath,
    copycatStrategy,
    curryStrategy,
    decomposeComposedSequence,
    decomposePairedSequence,
    evalStrategyFromTypes,
    layoutStrategySequenceTrees,
    pairStrategy,
    plusStrategy,
    sequenceToStrategyTrees,
    strategyFromTerm,
    strategyToSequences,
    strategyTreesFromSequences,
    typedTermToStrategyString,
    typesAreEqual,
    typeToArenaTree,
    typingJudgmentToStringParts,
    typingJudgmentToTypedTerm,
    type Strategy,
    type StrategyPanelRowAlignment,
    type StrategySequenceTrees,
    type Type,
} from "./strategy.ts";
import { assertNever } from "./utils.ts";

export type ExplorerModeId =
    | "curry"
    | "pair"
    | "compose"
    | "projection"
    | "eval"
    | "plus";

export type FormulaSegment =
    | { kind: "text"; text: string; subscript?: boolean }
    | { kind: "syntax"; parts: TypeString; paths: ArenaPathIndex };

export type RenderedStrategyBlock = {
    paneTitle?: string;
    syntax: FormulaSegment[];
    paths: ArenaPathIndex;
    sequenceTrees: StrategySequenceTrees[];
    ariaLabel: string;
    graphRowOffset?: number;
    panelRowAlignments?: StrategyPanelRowAlignment[];
};

export type ExplorerEvaluation =
    | {
        kind: "operator";
        inputLayout?: "stacked" | "side-by-side";
        inputs: (RenderedStrategyBlock & { highlight?: TypeString })[];
        result: RenderedStrategyBlock;
    }
    | {
        kind: "builtin";
        result: RenderedStrategyBlock;
        inputHighlights: (TypeString | undefined)[];
    };

type ResolvedStrategyInput = {
    strategy: Strategy;
    fromType: Type;
    toType: Type;
    fromArena: Arena;
    toArena: Arena;
    fromArenaString: ArenaString;
    toArenaString: ArenaString;
    buildSyntax: (paths: ArenaPathIndex) => FormulaSegment[];
    buildHighlight: () => TypeString | undefined;
};

function formatArenaText(arena: Arena): string {
    return arenaToStringAndTree(arena).arenaString.map(piece => piece.string).join("");
}

function maxArenaPathId(arenaString: ArenaString, paths: ArenaPathIndex): number {
    let maxId = 0;
    for (const { path } of arenaString) {
        if (path === undefined) continue;
        const id = paths.getId(path);
        if (id !== undefined && id > maxId) maxId = id;
    }
    return maxId;
}

function remapArenaPathIndex(
    arenaString: ArenaString,
    resolveId: (path: ArenaPath) => number | undefined,
    fallbackStart: number,
): ArenaPathIndex {
    const idsByPath = new Map<string, number>();
    const productPaths = new Set<string>();
    let nextFallbackId = fallbackStart;
    for (const { path } of arenaString) {
        if (path === undefined) continue;
        const key = path.join("/");
        if (!idsByPath.has(key)) {
            const resolved = resolveId(path);
            idsByPath.set(key, resolved ?? nextFallbackId++);
        }
        for (const [index, component] of path.entries()) {
            if (component === "left" || component === "right") {
                productPaths.add(path.slice(0, index).join("/"));
            }
        }
    }
    return {
        getId: (path: ArenaPath) => idsByPath.get(path.join("/")),
        isProduct: (path: ArenaPath) => productPaths.has(path.join("/")),
    };
}

function locatedTypesToStringParts(
    entries: readonly { type: LocatedTypeNode; path: ArenaPath }[],
    source: string,
): TypeString {
    const parts: TypeString[number][] = [];
    let offset = 0;
    for (const { type, path } of entries) {
        const { sourceStart, sourceString } = type;
        if (sourceStart === undefined || sourceString === undefined) continue;
        parts.push({ string: source.slice(offset, sourceStart) }, ...typeToStringParts(type, path));
        offset = sourceStart + sourceString.length;
    }
    parts.push({ string: source.slice(offset) });
    return parts;
}

function singleTypeToStringParts(
    type: TypeNode,
    source: string,
    rootPath: ArenaPath,
): TypeString {
    const matchedText = type.sourceString ?? source;
    const start = source.indexOf(matchedText);
    if (start === -1) {
        return [{ string: source }];
    }
    return [
        { string: source.slice(0, start) },
        ...typeToStringParts(type, rootPath),
        { string: source.slice(start + matchedText.length) },
    ];
}

function typeListToProductType(types: readonly Type[]): Type {
    if (types.length === 0) {
        throw new Error("Expected at least one context type for projection.");
    }
    return types.slice(1).reduce<Type>(
        (left, right) => ({ kind: "ProductType", left, right }),
        types[0],
    );
}

export function projectionStrategyFromTypes(
    types: readonly Type[],
    oneBasedIndex: number,
): {
    strategy: Strategy;
    fromType: Type;
    toType: Type;
    fromArena: Arena;
    toArena: Arena;
} {
    if (types.length === 0) {
        throw new Error("Expected at least one context type for projection.");
    }
    if (!Number.isInteger(oneBasedIndex) || oneBasedIndex < 1 || oneBasedIndex > types.length) {
        throw new Error(
            `Projection index must be an integer between 1 and ${types.length}, got ${oneBasedIndex}.`,
        );
    }
    const fromType = typeListToProductType(types);
    const toType = types[oneBasedIndex - 1];
    const fromArena = arenaFromType(fromType);
    const toArena = arenaFromType(toType);
    const bindingPath = contextBindingPath(types.length, oneBasedIndex - 1);
    const strategy = copycatStrategy(
        typeToArenaTree(fromType, "param"),
        typeToArenaTree(toType, "result"),
        bindingPath,
    );
    return { strategy, fromType, toType, fromArena, toArena };
}

function buildEvalSyntaxSegments(argumentType: Type, resultType: Type): FormulaSegment[] {
    const argText = formatArenaText(arenaFromType(argumentType));
    const resText = formatArenaText(arenaFromType(resultType));
    return [
        { kind: "text", text: "ev" },
        { kind: "text", text: `${argText}, ${resText}`, subscript: true },
    ];
}

function buildProjectionSyntaxSegments(oneBasedIndex: number): FormulaSegment[] {
    return [
        { kind: "text", text: "\u{03C0}" },
        { kind: "text", text: String(oneBasedIndex), subscript: true },
    ];
}

function resolveStrategyInput(source: string): ResolvedStrategyInput {
    const parsed = parseStrategyInput(source);
    switch (parsed.kind) {
        case "TypingJudgment": {
            const typedTerm = typingJudgmentToTypedTerm(parsed.judgment);
            const strategy = strategyFromTerm(typedTerm);
            const fromType = typedTerm.contextType;
            const toType = typedTerm.type;
            const fromArena = arenaFromType(fromType);
            const toArena = arenaFromType(toType);
            return {
                strategy,
                fromType,
                toType,
                fromArena,
                toArena,
                fromArenaString: arenaToStringAndTree(fromArena, ["param"]).arenaString,
                toArenaString: arenaToStringAndTree(toArena, ["result"]).arenaString,
                buildSyntax: paths => [{ kind: "syntax", parts: typedTermToStrategyString(typedTerm), paths }],
                buildHighlight: () => typingJudgmentToStringParts(parsed.judgment, source),
            };
        }
        case "EvalStrategy": {
            const { argumentType, resultType } = parsed;
            const fromType: Type = {
                kind: "ProductType",
                left: { kind: "FunctionType", parameter: argumentType, result: resultType },
                right: argumentType,
            };
            const toType: Type = resultType;
            const fromArena = arenaFromType(fromType);
            const toArena = arenaFromType(toType);
            return {
                strategy: evalStrategyFromTypes(argumentType, resultType),
                fromType,
                toType,
                fromArena,
                toArena,
                fromArenaString: arenaToStringAndTree(fromArena, ["param"]).arenaString,
                toArenaString: arenaToStringAndTree(toArena, ["result"]).arenaString,
                buildSyntax: () => buildEvalSyntaxSegments(argumentType, resultType),
                buildHighlight: () => locatedTypesToStringParts([
                    { type: argumentType, path: ["param", "right"] },
                    { type: resultType, path: ["result"] },
                ], source),
            };
        }
        case "PlusStrategy": {
            const natType: Type = { kind: "NatType" };
            const fromType: Type = { kind: "ProductType", left: natType, right: natType };
            const toType: Type = natType;
            const fromArena = arenaFromType(fromType);
            const toArena = arenaFromType(toType);
            return {
                strategy: plusStrategy(),
                fromType,
                toType,
                fromArena,
                toArena,
                fromArenaString: arenaToStringAndTree(fromArena, ["param"]).arenaString,
                toArenaString: arenaToStringAndTree(toArena, ["result"]).arenaString,
                buildSyntax: () => [{ kind: "text", text: "plus" }],
                buildHighlight: () => undefined,
            };
        }
        case "ProjectionStrategy": {
            const { strategy, fromType, toType, fromArena, toArena } = projectionStrategyFromTypes(
                parsed.types,
                parsed.index,
            );
            return {
                strategy,
                fromType,
                toType,
                fromArena,
                toArena,
                fromArenaString: arenaToStringAndTree(fromArena, ["param"]).arenaString,
                toArenaString: arenaToStringAndTree(toArena, ["result"]).arenaString,
                buildSyntax: () => buildProjectionSyntaxSegments(parsed.index),
                buildHighlight: () => locatedTypesToStringParts(
                    parsed.types.map((type, idx) => ({
                        type,
                        path: contextBindingPath(parsed.types.length, idx),
                    })),
                    source,
                ),
            };
        }
        default:
            return assertNever(parsed);
    }
}

export function applyCurryOperator(inputSource: string): ExplorerEvaluation {
    const input = resolveStrategyInput(inputSource);
    const hasOuterContext = input.fromType.kind === "ProductType";
    const resultFromType: Type = hasOuterContext
        ? (input.fromType as Extract<Type, { kind: "ProductType" }>).left
        : { kind: "UnitType" };
    const parameterType: Type = hasOuterContext
        ? (input.fromType as Extract<Type, { kind: "ProductType" }>).right
        : input.fromType;
    const resultToType: Type = {
        kind: "FunctionType",
        parameter: parameterType,
        result: input.toType,
    };

    const resultFromArena = arenaFromType(resultFromType);
    const resultToArena = arenaFromType(resultToType);
    const resultFromStr = arenaToStringAndTree(resultFromArena, ["param"]).arenaString;
    const resultToStr = arenaToStringAndTree(resultToArena, ["result"]).arenaString;
    const resultPaths = indexArenaStringPaths([...resultFromStr, ...resultToStr]);
    const nextFallback = maxArenaPathId([...resultFromStr, ...resultToStr], resultPaths) + 1;

    const inputPaths = remapArenaPathIndex(
        [...input.fromArenaString, ...input.toArenaString],
        path => {
            if (path[0] === "param") {
                if (!hasOuterContext) {
                    return resultPaths.getId(["result", "param", ...path.slice(1)]);
                }
                if (path[1] === "left") {
                    return resultPaths.getId(["param", ...path.slice(2)]);
                }
                if (path[1] === "right") {
                    return resultPaths.getId(["result", "param", ...path.slice(2)]);
                }
            }
            if (path[0] === "result") {
                return resultPaths.getId(["result", "result", ...path.slice(1)]);
            }
            return undefined;
        },
        nextFallback,
    );

    const inputTrees = strategyTreesFromSequences(
        strategyToSequences(input.strategy),
        input.fromArena,
        input.toArena,
    );
    const resultStrategy = curryStrategy(input.strategy, hasOuterContext);
    const resultTrees = strategyTreesFromSequences(
        strategyToSequences(resultStrategy),
        resultFromArena,
        resultToArena,
    );

    const inputSyntax = input.buildSyntax(inputPaths);
    return {
        kind: "operator",
        inputs: [
            {
                syntax: inputSyntax,
                paths: inputPaths,
                sequenceTrees: inputTrees,
                ariaLabel: "Input strategy sequences",
                graphRowOffset: 2,
                highlight: input.buildHighlight(),
            },
        ],
        result: {
            syntax: [
                { kind: "text", text: "p\u{03BB}(" },
                ...inputSyntax,
                { kind: "text", text: ")" },
            ],
            paths: resultPaths,
            sequenceTrees: resultTrees,
            ariaLabel: "Curried strategy sequences",
        },
    };
}

export function applyLeftPairingOperator(
    leftSource: string,
    rightSource: string,
): ExplorerEvaluation {
    const left = resolveStrategyInput(leftSource);
    const right = resolveStrategyInput(rightSource);

    if (typesAreEqual(left.fromType, right.fromType).kind === "error") {
        throw new Error(
            `Left pairing requires both strategies to share the same context arena, but got ${formatArenaText(left.fromArena)} and ${formatArenaText(right.fromArena)}.`,
        );
    }

    const resultFromArena = left.fromArena;
    const resultToArena: Arena = {
        kind: "ProductArena",
        left: left.toArena,
        right: right.toArena,
    };
    const resultFromStr = arenaToStringAndTree(resultFromArena, ["param"]).arenaString;
    const resultToStr = arenaToStringAndTree(resultToArena, ["result"]).arenaString;
    const resultPaths = indexArenaStringPaths([...resultFromStr, ...resultToStr]);
    const nextFallback = maxArenaPathId([...resultFromStr, ...resultToStr], resultPaths) + 1;

    const leftPaths = remapArenaPathIndex(
        [...left.fromArenaString, ...left.toArenaString],
        path => {
            if (path[0] === "param") return resultPaths.getId(path);
            if (path[0] === "result") return resultPaths.getId(["result", "left", ...path.slice(1)]);
            return undefined;
        },
        nextFallback,
    );
    const rightPaths = remapArenaPathIndex(
        [...right.fromArenaString, ...right.toArenaString],
        path => {
            if (path[0] === "param") return resultPaths.getId(path);
            if (path[0] === "result") return resultPaths.getId(["result", "right", ...path.slice(1)]);
            return undefined;
        },
        nextFallback,
    );

    const pairedStrategy = pairStrategy(left.strategy, right.strategy);
    const resultTrees = strategyTreesFromSequences(
        strategyToSequences(pairedStrategy),
        resultFromArena,
        resultToArena,
    );

    const leftTrees: StrategySequenceTrees[] = [];
    const rightTrees: StrategySequenceTrees[] = [];
    const leftRowAlignments: StrategyPanelRowAlignment[] = [];
    const rightRowAlignments: StrategyPanelRowAlignment[] = [];

    for (const resultEntry of resultTrees) {
        const rawResultPanel = layoutStrategySequenceTrees(resultEntry, resultPaths);
        const resultPlayedYs: number[] = [];
        for (const node of rawResultPanel.nodes) {
            if (node.data.sequenceIndex !== undefined) {
                resultPlayedYs[node.data.sequenceIndex] = node.y;
            }
        }
        const sharedRowYs = [...new Set(rawResultPanel.nodes.map(node => node.y))].sort((a, b) => a - b);

        const decomposed = decomposePairedSequence(
            resultEntry.sequence,
            left.strategy,
            right.strategy,
            pairedStrategy,
        );

        leftTrees.push({
            ...sequenceToStrategyTrees(
                decomposed.leftSequence,
                left.strategy.contextArena,
                left.strategy.resultArena,
            ),
            fromArena: left.fromArena,
            toArena: left.toArena,
        });
        leftRowAlignments.push({
            playedNodeYs: decomposed.leftToResultIndices.map(idx => resultPlayedYs[idx]),
            sharedRowYs,
        });

        rightTrees.push({
            ...sequenceToStrategyTrees(
                decomposed.rightSequence,
                right.strategy.contextArena,
                right.strategy.resultArena,
            ),
            fromArena: right.fromArena,
            toArena: right.toArena,
        });
        rightRowAlignments.push({
            playedNodeYs: decomposed.rightToResultIndices.map(idx => resultPlayedYs[idx]),
            sharedRowYs,
        });
    }

    const leftSyntax = left.buildSyntax(leftPaths);
    const rightSyntax = right.buildSyntax(rightPaths);
    return {
        kind: "operator",
        inputLayout: "side-by-side",
        inputs: [
            {
                paneTitle: "Left strategy",
                syntax: leftSyntax,
                paths: leftPaths,
                sequenceTrees: leftTrees,
                ariaLabel: "Left strategy sequences",
                panelRowAlignments: leftRowAlignments,
                highlight: left.buildHighlight(),
            },
            {
                paneTitle: "Right strategy",
                syntax: rightSyntax,
                paths: rightPaths,
                sequenceTrees: rightTrees,
                ariaLabel: "Right strategy sequences",
                panelRowAlignments: rightRowAlignments,
                highlight: right.buildHighlight(),
            },
        ],
        result: {
            syntax: [
                { kind: "text", text: "\u{27E8}\u{27E8} " },
                ...leftSyntax,
                { kind: "text", text: ", " },
                ...rightSyntax,
                { kind: "text", text: " \u{27E9}\u{27E9}" },
                { kind: "text", text: "l", subscript: true },
            ],
            paths: resultPaths,
            sequenceTrees: resultTrees,
            ariaLabel: "Left-paired strategy sequences",
        },
    };
}

export function applyCompositionOperator(
    firstSource: string,
    secondSource: string,
): ExplorerEvaluation {
    const first = resolveStrategyInput(firstSource);
    const second = resolveStrategyInput(secondSource);

    if (typesAreEqual(first.toType, second.fromType).kind === "error") {
        throw new Error(
            `Composition requires the result arena of the first strategy to match the context arena of the second, but got ${formatArenaText(first.toArena)} and ${formatArenaText(second.fromArena)}.`,
        );
    }

    const resultFromArena = first.fromArena;
    const resultToArena = second.toArena;
    const resultFromStr = arenaToStringAndTree(resultFromArena, ["param"]).arenaString;
    const resultToStr = arenaToStringAndTree(resultToArena, ["result"]).arenaString;
    const resultPaths = indexArenaStringPaths([...resultFromStr, ...resultToStr]);

    // Give the hidden intermediate arena B consistent highlight colors shared between σ's result and τ's context.
    const midArenaStr = arenaToStringAndTree(first.toArena, []).arenaString;
    const midIds = new Map<string, number>();
    let nextId = maxArenaPathId([...resultFromStr, ...resultToStr], resultPaths) + 1;
    for (const { path } of midArenaStr) {
        if (path === undefined) continue;
        const key = path.join("/");
        if (!midIds.has(key)) midIds.set(key, nextId++);
    }

    const firstPaths = remapArenaPathIndex(
        [...first.fromArenaString, ...first.toArenaString],
        path => {
            if (path[0] === "param") return resultPaths.getId(path);
            if (path[0] === "result") return midIds.get(path.slice(1).join("/"));
            return undefined;
        },
        nextId,
    );
    const secondPaths = remapArenaPathIndex(
        [...second.fromArenaString, ...second.toArenaString],
        path => {
            if (path[0] === "param") return midIds.get(path.slice(1).join("/"));
            if (path[0] === "result") return resultPaths.getId(path);
            return undefined;
        },
        nextId,
    );

    const composedStrategy = composeStrategy(first.strategy, second.strategy);
    const resultTrees = strategyTreesFromSequences(
        strategyToSequences(composedStrategy),
        resultFromArena,
        resultToArena,
    );

    const interactionStepY = Math.max(
        visConfig.orderStep,
        visConfig.nodeSizeY,
        (visConfig.regionPadding + 1) + (visConfig.regionPadding + visConfig.regionTopPeak) + visConfig.regionMinGap,
    );

    const firstTrees: StrategySequenceTrees[] = [];
    const secondTrees: StrategySequenceTrees[] = [];
    const firstRowAlignments: StrategyPanelRowAlignment[] = [];
    const secondRowAlignments: StrategyPanelRowAlignment[] = [];
    const resultRowAlignments: StrategyPanelRowAlignment[] = [];

    for (const resultEntry of resultTrees) {
        const decomposed = decomposeComposedSequence(
            resultEntry.sequence,
            first.strategy,
            second.strategy,
            composedStrategy,
        );
        const interactionRowYs = Array.from(
            { length: decomposed.interactionLength },
            (_, step) => step * interactionStepY,
        );

        firstTrees.push({
            ...sequenceToStrategyTrees(
                decomposed.firstSequence,
                first.strategy.contextArena,
                first.strategy.resultArena,
            ),
            fromArena: first.fromArena,
            toArena: first.toArena,
        });
        firstRowAlignments.push({
            playedNodeYs: decomposed.firstToInteractionIndices.map(step => interactionRowYs[step]),
            sharedRowYs: interactionRowYs,
        });

        secondTrees.push({
            ...sequenceToStrategyTrees(
                decomposed.secondSequence,
                second.strategy.contextArena,
                second.strategy.resultArena,
            ),
            fromArena: second.fromArena,
            toArena: second.toArena,
        });
        secondRowAlignments.push({
            playedNodeYs: decomposed.secondToInteractionIndices.map(step => interactionRowYs[step]),
            sharedRowYs: interactionRowYs,
        });

        resultRowAlignments.push({
            playedNodeYs: decomposed.resultToInteractionIndices.map(step => interactionRowYs[step]),
            sharedRowYs: interactionRowYs,
        });
    }

    const firstSyntax = first.buildSyntax(firstPaths);
    const secondSyntax = second.buildSyntax(secondPaths);
    return {
        kind: "operator",
        inputLayout: "side-by-side",
        inputs: [
            {
                paneTitle: "First strategy",
                syntax: firstSyntax,
                paths: firstPaths,
                sequenceTrees: firstTrees,
                ariaLabel: "First strategy sequences",
                panelRowAlignments: firstRowAlignments,
                highlight: first.buildHighlight(),
            },
            {
                paneTitle: "Second strategy",
                syntax: secondSyntax,
                paths: secondPaths,
                sequenceTrees: secondTrees,
                ariaLabel: "Second strategy sequences",
                panelRowAlignments: secondRowAlignments,
                highlight: second.buildHighlight(),
            },
        ],
        result: {
            syntax: [
                ...firstSyntax,
                { kind: "text", text: " ; " },
                ...secondSyntax,
            ],
            paths: resultPaths,
            sequenceTrees: resultTrees,
            ariaLabel: "Composed strategy sequences",
            panelRowAlignments: resultRowAlignments,
        },
    };
}

export function buildProjectionBuiltIn(
    typesSource: string,
    indexSource: string,
): ExplorerEvaluation {
    const types = parseTypeList(typesSource);
    const trimmedIndex = indexSource.trim();
    if (!/^\d+$/.test(trimmedIndex)) {
        throw new Error(`Projection index must be a positive integer between 1 and ${types.length}.`);
    }
    const index = Number(trimmedIndex);
    const { strategy, fromArena, toArena } = projectionStrategyFromTypes(types, index);
    const fromStr = arenaToStringAndTree(fromArena, ["param"]).arenaString;
    const toStr = arenaToStringAndTree(toArena, ["result"]).arenaString;
    const paths = indexArenaStringPaths([...fromStr, ...toStr]);
    const sequenceTrees = strategyTreesFromSequences(
        strategyToSequences(strategy),
        fromArena,
        toArena,
    );

    const typesHighlight = locatedTypesToStringParts(
        types.map((type, idx) => ({
            type,
            path: contextBindingPath(types.length, idx),
        })),
        typesSource,
    );

    return {
        kind: "builtin",
        result: {
            syntax: buildProjectionSyntaxSegments(index),
            paths,
            sequenceTrees,
            ariaLabel: "Projection strategy sequences",
        },
        inputHighlights: [typesHighlight, undefined],
    };
}

export function buildEvalBuiltIn(
    argTypeSource: string,
    resTypeSource: string,
): ExplorerEvaluation {
    const argType = parseType(argTypeSource);
    const resType = parseType(resTypeSource);
    const fromArena: Arena = {
        kind: "ProductArena",
        left: { kind: "FunctionArena", parameter: arenaFromType(argType), result: arenaFromType(resType) },
        right: arenaFromType(argType),
    };
    const toArena = arenaFromType(resType);
    const fromStr = arenaToStringAndTree(fromArena, ["param"]).arenaString;
    const toStr = arenaToStringAndTree(toArena, ["result"]).arenaString;
    const paths = indexArenaStringPaths([...fromStr, ...toStr]);
    const sequenceTrees = strategyTreesFromSequences(
        strategyToSequences(evalStrategyFromTypes(argType, resType)),
        fromArena,
        toArena,
    );

    return {
        kind: "builtin",
        result: {
            syntax: buildEvalSyntaxSegments(argType, resType),
            paths,
            sequenceTrees,
            ariaLabel: "Evaluation strategy sequences",
        },
        inputHighlights: [
            singleTypeToStringParts(argType, argTypeSource, ["param", "right"]),
            singleTypeToStringParts(resType, resTypeSource, ["result"]),
        ],
    };
}

export function buildPlusBuiltIn(): ExplorerEvaluation {
    const natArena: Arena = { kind: "NatArena" };
    const fromArena: Arena = { kind: "ProductArena", left: natArena, right: natArena };
    const fromStr = arenaToStringAndTree(fromArena, ["param"]).arenaString;
    const toStr = arenaToStringAndTree(natArena, ["result"]).arenaString;
    const paths = indexArenaStringPaths([...fromStr, ...toStr]);
    const sequenceTrees = strategyTreesFromSequences(
        strategyToSequences(plusStrategy()),
        fromArena,
        natArena,
    );

    return {
        kind: "builtin",
        result: {
            syntax: [{ kind: "text", text: "plus" }],
            paths,
            sequenceTrees,
            ariaLabel: "Addition strategy sequences",
        },
        inputHighlights: [],
    };
}
