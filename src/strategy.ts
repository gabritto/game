import type { TermNode, TypeNode, TypingJudgment, ContextNode, FunctionType, ProductType } from "./parser.ts";
import * as d3 from "d3";
import {
    type ArenaTree, type Arena, type ArenaPath, type ArenaString, type ArenaPathIndex, type Label, type NatVarLabel,
    type EdgePoint, type HeaderToken, type RoutedEdgeGeometry,
    arenaEdgeLine, arenaFromType, arenaRegionPath, arenaToTree, bindLinkedVarHighlights, buildDisplayVarMap,
    estimateHeaderTokenWidth, layoutArenaColumns, newVar, renderArenaHeaderTokens, renderNodeLabelText,
    routeGraphEdge, shiftArenaBlock, unitLabel, arenaToStringAndTree,
    getArenaBackgroundRegions, getArenaColorStops, indexArenaStringPaths, typeToStringParts,
    visConfig,
    type VarIndex,
    type TypeString,
} from "./arena.ts";
export type { EdgePoint, HeaderToken };
import { assertNever } from "./utils.ts";


export type Type = TypeNode;
export type Context = [string, Type][];
export type Term = TermNode;

// === Context ===

function judgmentToContextAndTerm(judgment: TypingJudgment): [Context, Term] {
    const context: Context = [];
    for (const [name, type] of judgment.context.bindings) {
        context.push([name, type]);
    }
    return [context, judgment.term];
}

function contextNodeToType(context: ContextNode): Type {
    return contextToType(context.bindings);
}

export function contextToType(context: Context): Type {
    const [first, ...rest] = context;
    return rest.reduce<Type>(
        (contextType, [, type]) => ({ kind: "ProductType", left: contextType, right: type }),
        first?.[1] ?? { kind: "UnitType" },
    );
}

export function contextBindingPath(bindingCount: number, index: number): ArenaPath {
    const prefix: ArenaPath = ["param", ...Array<"left">(bindingCount - index - 1).fill("left")];
    return index === 0 ? prefix : [...prefix, "right"];
}

export type TypedTerm = {
    context: Context;
    contextType: Type;
    term: Term;
    type: Type;
}

// === Type checking ===

type CheckResult = ErrorCheckResult | OkCheckResult;

type OkCheckResult = {
    kind: "ok";
    type: Type;
}

type ErrorCheckResult = {
    kind: "error";
    message: string;
}

function getFromContext(context: Context, name: string): Type | undefined {
    for (let i = context.length - 1; i >= 0; i--) {
        const [key, type] = context[i];
        if (key === name) return type;
    }
    return undefined;
}

function typeCheck(context: Context, term: Term): CheckResult {
    switch (term.kind) {
        case "NumberLiteral":
            return { kind: "ok", type: { kind: "NatType" } };
        case "UnitLiteral":
            return { kind: "ok", type: { kind: "UnitType" } };
        case "Variable":
            const typeFromContext = getFromContext(context, term.name);
            if (typeFromContext) {
                return { kind: "ok", type: typeFromContext };
            } else {
                return { kind: "error", message: `Unbound variable: ${term.name}` };
            }
        case "Addition":
            const leftType = typeCheck(context, term.left);
            if (leftType.kind === "error") return leftType;
            const rightType = typeCheck(context, term.right);
            if (rightType.kind === "error") return rightType;
            if (leftType.type.kind === "NatType" && rightType.type.kind === "NatType") {
                return { kind: "ok", type: { kind: "NatType" } };
            } else {
                return { kind: "error", message: `Expected both operands of addition to be NatType, got ${leftType.type.kind} and ${rightType.type.kind}` };
            }
        case "Lambda":
            context.push([term.parameter, term.parameterType]);
            const bodyType = typeCheck(context, term.body);
            if (bodyType.kind === "error") return bodyType;
            context.pop();
            return { kind: "ok", type: { kind: "FunctionType", parameter: term.parameterType, result: bodyType.type } };
        case "Application":
            const calleeType = typeCheck(context, term.callee);
            if (calleeType.kind === "error") return calleeType;
            const argumentType = typeCheck(context, term.argument);
            if (argumentType.kind === "error") return argumentType;
            if (calleeType.type.kind === "FunctionType") {
                const paramCheck = typesAreEqual(calleeType.type.parameter, argumentType.type);
                if (paramCheck.kind === "error") return paramCheck;
                return { kind: "ok", type: (calleeType.type as FunctionType).result };
            } else {
                return { kind: "error", message: `Expected a function, got ${calleeType.type.kind}` };
            }
    }
}

export function typesAreEqual(t1: Type, t2: Type): CheckResult {
    if (t1.kind !== t2.kind) {
        return { kind: "error", message: `Expected type ${t1.kind}, got ${t2.kind}` };
    }
    switch (t1.kind) {
        case "NatType":
        case "UnitType":
            return { kind: "ok", type: t1 };
        case "FunctionType":
            const paramCheck = typesAreEqual(t1.parameter, (t2 as FunctionType).parameter);
            if (paramCheck.kind === "error") return paramCheck;
            const resultCheck = typesAreEqual(t1.result, (t2 as FunctionType).result);
            if (resultCheck.kind === "error") return resultCheck;
            return { kind: "ok", type: t1 };
        case "ProductType":
            const leftCheck = typesAreEqual(t1.left, (t2 as ProductType).left);
            if (leftCheck.kind === "error") return leftCheck;
            const rightCheck = typesAreEqual(t1.right, (t2 as ProductType).right);
            if (rightCheck.kind === "error") return rightCheck;
            return { kind: "ok", type: t1 };
    }
}

function formatType(type: Type): string {
    switch (type.kind) {
        case "NatType":
            return "nat";
        case "UnitType":
            return "unit";
        case "FunctionType": {
            const param = type.parameter.kind === "FunctionType"
                ? `(${formatType(type.parameter)})`
                : formatType(type.parameter);
            return `${param} -> ${formatType(type.result)}`;
        }
        case "ProductType": {
            const left = type.left.kind === "FunctionType"
                ? `(${formatType(type.left)})`
                : formatType(type.left);
            const right = type.right.kind === "FunctionType" || type.right.kind === "ProductType"
                ? `(${formatType(type.right)})`
                : formatType(type.right);
            return `${left} x ${right}`;
        }
    }
}

export function typingJudgmentToTypedTerm(judgment: TypingJudgment): TypedTerm {
    const [context, term] = judgmentToContextAndTerm(judgment);
    const inferred = typeCheck(context, term);
    if (inferred.kind === "error") {
        throw new Error(inferred.message);
    }
    if (judgment.annotatedType) {
        const annotationCheck = typesAreEqual(judgment.annotatedType, inferred.type);
        if (annotationCheck.kind === "error") {
            throw new Error(
                `Type annotation mismatch: expected ${formatType(judgment.annotatedType)}, got ${formatType(inferred.type)}`,
            );
        }
    }
    return {
        context,
        contextType: contextNodeToType(judgment.context),
        term,
        type: judgment.annotatedType ?? inferred.type,
    };
}

// === Arenas ===

type StrategyArenas = {
    from: Arena;
    to: Arena;
}

// TODO: getArenaTrees?
function getArenas(typedTerm: TypedTerm): StrategyArenas {
    return { from: arenaFromType(typedTerm.contextType), to: arenaFromType(typedTerm.type) };
}

function evalArenas(argumentType: Type, resultType: Type): StrategyArenas {
    const argArena = arenaFromType(argumentType);
    const resArena = arenaFromType(resultType);
    return {
        from: {
            kind: "ProductArena",
            left: { kind: "FunctionArena", parameter: argArena, result: resArena },
            right: argArena,
        },
        to: resArena,
    };
}

// === Strategy strings ===

function contextToStringParts(context: Context): TypeString {
    if (context.length === 0) return [{ string: "\u{00B7}", path: ["param"] }];

    return context.flatMap(([variable, type], index) => [
        { string: `${index === 0 ? "" : ", "}${variable}: ` },
        ...typeToStringParts(type, contextBindingPath(context.length, index)),
    ]);
}

export function typingJudgmentToStringParts(judgment: TypingJudgment, source: string): TypeString {
    const { bindings, emptySymbol } = judgment.context;
    const parts: TypeString[number][] = [];
    let offset = 0;

    if (bindings.length === 0 && emptySymbol) {
        const { sourceStart, sourceString } = emptySymbol;
        if (sourceStart > offset) parts.push({ string: source.slice(offset, sourceStart) });
        parts.push({ string: sourceString, path: ["param"] });
        offset = sourceStart + sourceString.length;
    } else {
        for (const [index, [, type]] of bindings.entries()) {
            const { sourceStart, sourceString } = type;
            if (sourceStart === undefined || sourceString === undefined) continue;
            const path = contextBindingPath(bindings.length, index);
            if (sourceStart > offset) parts.push({ string: source.slice(offset, sourceStart) });
            parts.push(...typeToStringParts(type, path));
            offset = sourceStart + sourceString.length;
        }
    }

    if (judgment.annotatedType) {
        const { sourceStart, sourceString } = judgment.annotatedType;
        if (sourceStart !== undefined && sourceString !== undefined) {
            if (sourceStart > offset) parts.push({ string: source.slice(offset, sourceStart) });
            parts.push(...typeToStringParts(judgment.annotatedType, ["result"]));
            offset = sourceStart + sourceString.length;
        }
    }

    if (offset < source.length || parts.length === 0) {
        parts.push({ string: source.slice(offset) });
    }
    return parts;
}

function termToString(term: Term): string {
    switch (term.kind) {
        case "NumberLiteral":
            return term.value.toString();
        case "Variable":
            return term.name;
        case "Application":
            return `(${termToString(term.callee)} ${termToString(term.argument)})`;
        case "Lambda": {
            const parameterType = typeToStringParts(term.parameterType).map(part => part.string).join("");
            return `(λ${term.parameter}: ${parameterType}. ${termToString(term.body)})`;
        }
        case "UnitLiteral":
            return "()";
        case "Addition":
            return `(${termToString(term.left)} + ${termToString(term.right)})`;
        default:
            return assertNever(term);
    }
}

export function typedTermToStrategyString(typedTerm: TypedTerm): TypeString {
    return [
        { string: "\u{27E6} " },
        ...contextToStringParts(typedTerm.context),
        { string: ` \u{22A2} ${termToString(typedTerm.term)} : ` },
        ...typeToStringParts(typedTerm.type, ["result"]),
        { string: " \u{27E7}" },
    ];
}

function typedTermToRecursiveStrategyString(typedTerm: TypedTerm): string {
    throw new Error("TODO");
}

export function arenaStrings(typedTerm: TypedTerm): [ArenaString, ArenaString] {
    const arenas = getArenas(typedTerm);
    return [
        arenaToStringAndTree(arenas.from, ["param"]).arenaString,
        arenaToStringAndTree(arenas.to, ["result"]).arenaString,
    ];
}

export function evalArenaStrings(argumentType: Type, resultType: Type): [ArenaString, ArenaString] {
    const arenas = evalArenas(argumentType, resultType);
    return [
        arenaToStringAndTree(arenas.from, ["param"]).arenaString,
        arenaToStringAndTree(arenas.to, ["result"]).arenaString,
    ];
}

export type CopyPairComponent = "pleft" | "pright";
export type CopyArenaPath = ArenaPath | readonly [...ArenaPath, CopyPairComponent];

export type CopyPath = CopyArenaPath | { left: CopyPath } | { right: CopyPath } | { left: CopyPath, right: CopyPath };

export type SequenceNode = {
    label: Label;
    copyPath?: CopyPath; // Copycat: this move is actually from the arena specified by path
    node: ArenaTree;
    back_edge?: number; // Needed for displaying the back edges
};

export type Sequence = SequenceNode[];

export type SequencesResult = {
    sequences: Sequence[];
    contextArena: ArenaTree;
    resultArena: ArenaTree;
};

function copyPathKey(path: CopyPath | undefined): unknown {
    if (path === undefined) return null;
    if ("left" in path || "right" in path) {
        return [
            "left" in path ? copyPathKey(path.left) : null,
            "right" in path ? copyPathKey(path.right) : null,
        ];
    }
    return path;
}

function sequenceMoveKeys(sequence: readonly SequenceNode[]): string[] {
    const varIds = new Map<VarIndex, number>();
    const canonicalLabelKey = (label: Label): unknown => {
        switch (label.kind) {
            case "unit": return label.kind;
            case "literal": return [label.kind, label.value];
            case "natVar": {
                let id = varIds.get(label.index);
                if (id === undefined) {
                    id = varIds.size;
                    varIds.set(label.index, id);
                }
                return [label.kind, id];
            }
            case "pair": return [label.kind, canonicalLabelKey(label.left), canonicalLabelKey(label.right)];
            case "add": return [label.kind, canonicalLabelKey(label.left), canonicalLabelKey(label.right)];
        }
    };
    return sequence.map(({ node, label, back_edge, copyPath }) =>
        JSON.stringify([node.path, node.op, node.qa, canonicalLabelKey(label), back_edge, copyPathKey(copyPath)]));
}

export function collectUniqueSequences() {
    const sequences: Sequence[] = [];
    const seen = new Set<string>();
    function add(sequence: Sequence): void {
        const key = JSON.stringify(sequenceMoveKeys(sequence));
        if (seen.has(key)) return;
        seen.add(key);
        sequences.push(sequence);
    }
    return { sequences, add };
}

export function dedupeSequences(candidates: Sequence[]): Sequence[] {
    if (candidates.length < 2) return candidates;
    const { sequences, add } = collectUniqueSequences();
    candidates.forEach(add);
    return sequences;
}

export function maximalSequences(sequences: readonly Sequence[]): Sequence[] {
    const unique = dedupeSequences([...sequences]);
    const keys = unique.map(sequenceMoveKeys);
    return unique.filter((_, i) =>
        !keys.some((otherKeys, j) =>
            i !== j &&
            keys[i].length < otherKeys.length &&
            keys[i].every((key, k) => key === otherKeys[k])));
}

export function typeToArenaTree(type: Type, kind: "param" | "result"): ArenaTree {
    const arena = arenaFromType(type);
    return arenaToTree(arena, kind === "param" ? ["param"] : ["result"], kind === "param" ? "opponent" : "proponent");
}

export function arenaTreesFromTerm(typedTerm: TypedTerm): { contextArenaTree: ArenaTree; resultArenaTree: ArenaTree } {
    const contextArenaTree = typeToArenaTree(typedTerm.contextType, "param");
    const resultArenaTree = typeToArenaTree(typedTerm.type, "result");
    return { contextArenaTree, resultArenaTree };
}

export type Strategy = {
    contextArena: ArenaTree;
    resultArena: ArenaTree;
    // Given an odd-length legal play (ending in an O-move), returns Proponent's next move
    // with back_edge indexed into oddPlay (or back_edge undefined for the initial result move),
    // or undefined if the strategy has no response (diverges / is partial).
    respond: (oddPlay: Sequence) => SequenceNode | undefined;
};

export function sequencesFromTerm(typedTerm: TypedTerm): SequencesResult {
    return strategyToSequences(strategyFromTerm(typedTerm));
}

export function strategyFromTerm(typedTerm: TypedTerm): Strategy {
    const term = typedTerm.term;
    switch (term.kind) {
        case "NumberLiteral": {
            const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
            return strategyFromLiteral(term.value, contextArenaTree, resultArenaTree);
        }
        case "UnitLiteral": {
            const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
            return strategyFromUnit(contextArenaTree, resultArenaTree);
        }
        case "Variable": {
            const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
            return strategyFromVariable(term.name, typedTerm.context, contextArenaTree, resultArenaTree);
        }
        case "Lambda":
            return strategyFromLambda(typedTerm as lambdaTerm);
        case "Application":
            return strategyFromApplication(typedTerm as applicationTerm);
        case "Addition":
            return strategyFromAddition(typedTerm as additionTerm);
        default:
            return assertNever(term);
    }
}

export type applicationTerm = TypedTerm & { term: { kind: "Application" } };
export type lambdaTerm = TypedTerm & { term: { kind: "Lambda" } };
export type additionTerm = TypedTerm & { term: { kind: "Addition" } };

export function mapSameArenas(arena1: ArenaTree, arena2: ArenaTree): Map<ArenaTree, ArenaTree> {
    const mapping = new Map<ArenaTree, ArenaTree>();
    function worker(node1: ArenaTree, node2: ArenaTree) {
        mapping.set(node1, node2);
        for (let i = 0; i < (node1.children?.length ?? 0); i++) {
            worker(node1.children![i], node2.children![i]);
        }
    }

    worker(arena1, arena2);
    return mapping;
}

// [[ .. |- f a : T2 ]] --> [[ .. |- f : T1 -> T2 ]], [[ .. |- a : T1 ]]
export function recurseApplication(typedApplicationTerm: applicationTerm): [TypedTerm, TypedTerm] {
    const lambdaTerm = typedApplicationTerm.term.callee;
    const argTerm = typedApplicationTerm.term.argument;
    const context = typedApplicationTerm.context;
    const lambdaType = (typeCheck(context, lambdaTerm) as OkCheckResult).type;
    const argType = (typeCheck(context, argTerm) as OkCheckResult).type;
    const lambdaTypedTerm = {
        context,
        contextType: typedApplicationTerm.contextType,
        term: lambdaTerm,
        type: lambdaType,
    };
    const argTypedTerm = {
        context,
        contextType: typedApplicationTerm.contextType,
        term: argTerm,
        type: argType,
    };
    return [lambdaTypedTerm, argTypedTerm];
}

// [[ .. |- \x: T. t : T -> T1 ]] --> [[ .. x: T |- t : T1 ]]
export function recurseLambdaTerm(typedLambdaTerm: lambdaTerm): TypedTerm {
    const newTerm = typedLambdaTerm.term.body;
    const newType = (typedLambdaTerm.type as FunctionType).result;
    const newContext: Context = [...typedLambdaTerm.context, [typedLambdaTerm.term.parameter, typedLambdaTerm.term.parameterType]];
    const newContextType = contextToType(newContext);
    return { context: newContext, contextType: newContextType, term: newTerm, type: newType };
}

// [[ .. |- a + b : nat ]] --> [[ .. |- a : nat ]], [[ .. |- b : nat ]]
export function recurseAddition(typedAdditionTerm: additionTerm): [TypedTerm, TypedTerm] {
    const natType: Type = { kind: "NatType" };
    return [
        {
            context: typedAdditionTerm.context,
            contextType: typedAdditionTerm.contextType,
            term: typedAdditionTerm.term.left,
            type: natType,
        },
        {
            context: typedAdditionTerm.context,
            contextType: typedAdditionTerm.contextType,
            term: typedAdditionTerm.term.right,
            type: natType,
        },
    ];
}

// === Legality ===

export type LegalityState = {
    readonly sequence: Sequence;
    readonly questionStack: readonly number[];
    readonly oViewAt: readonly ReadonlySet<number>[];
    readonly pViewAt: readonly ReadonlySet<number>[];
    readonly hasInitialCodomainMove: boolean;
};

export function emptyLegalityState(): LegalityState {
    return {
        sequence: [],
        questionStack: [],
        oViewAt: [],
        pViewAt: [],
        hasInitialCodomainMove: false,
    };
}

export function initLegalityState(prefix: readonly SequenceNode[]): LegalityState | undefined {
    let state: LegalityState | undefined = emptyLegalityState();
    for (const move of prefix) {
        state = tryAppendLegalMove(state, move);
        if (!state) {
            return undefined;
        }
    }
    return state;
}

export function tryAppendLegalMove(state: LegalityState, move: SequenceNode): LegalityState | undefined {
    const idx = state.sequence.length;
    const back_pointer = move.back_edge;

    if (idx === 0) {
        if (move.node.op !== "opponent" || back_pointer !== undefined) {
            return undefined;
        }
        return {
            sequence: [move],
            questionStack: move.node.qa === "question" ? [0] : [],
            oViewAt: [new Set([0])],
            pViewAt: [new Set([0])],
            hasInitialCodomainMove: false,
        };
    }

    // Strict O/P alternation
    if (move.node.op === state.sequence[idx - 1].node.op) {
        return undefined;
    }

    // Pointer bounds and opposite polarity when justified
    // TODO: is this needed?
    if (back_pointer !== undefined) {
        if (back_pointer < 0 || back_pointer >= idx || state.sequence[back_pointer].node.op === move.node.op) {
            return undefined;
        }
    } else if (move.node.qa === "question") {
        // Only initial codomain signals (answers) may be free after index 0
        return undefined;
    }

    // Well-bracketing
    let nextQuestionStack: readonly number[];
    if (move.node.qa === "question") {
        nextQuestionStack = [...state.questionStack, idx];
    } else if (back_pointer === undefined) {
        // Free initial codomain signal (Prop. A.1): all prior questions must be answered
        if (state.questionStack.length > 0) {
            return undefined;
        }
        nextQuestionStack = state.questionStack;
    } else if (state.sequence[back_pointer].node.qa === "question") {
        if (state.questionStack.length === 0 || state.questionStack[state.questionStack.length - 1] !== back_pointer) {
            return undefined;
        }
        nextQuestionStack = state.questionStack.slice(0, -1);
    } else {
        nextQuestionStack = state.questionStack;
    }

    // O-visibility, P-visibility, and incremental view updates
    let nextOView: Set<number>;
    let nextPView: Set<number>;
    let nextHasInitialCodomainMove = state.hasInitialCodomainMove;
    if (move.node.op === "opponent") {
        if (back_pointer === undefined || !state.oViewAt[idx - 1].has(back_pointer)) {
            return undefined;
        }
        nextOView = new Set(state.oViewAt[idx - 1]);
        nextOView.add(idx);
        nextPView = new Set(state.pViewAt[back_pointer]);
        nextPView.add(idx);
    } else {
        if (back_pointer === undefined) {
            if (state.hasInitialCodomainMove) {
                return undefined;
            }
            nextHasInitialCodomainMove = true;
            nextOView = new Set([0, idx]);
        } else {
            if (!state.pViewAt[idx - 1].has(back_pointer)) {
                return undefined;
            }
            nextOView = new Set(state.oViewAt[back_pointer]);
            nextOView.add(idx);
        }
        nextPView = new Set(state.pViewAt[idx - 1]);
        nextPView.add(idx);
    }

    return {
        sequence: [...state.sequence, move],
        questionStack: nextQuestionStack,
        oViewAt: [...state.oViewAt, nextOView],
        pViewAt: [...state.pViewAt, nextPView],
        hasInitialCodomainMove: nextHasInitialCodomainMove,
    };
}

// [[ .. |- n : nat ]]
function strategyFromLiteral(value: number, contextArena: ArenaTree, resultArena: ArenaTree): Strategy {
    return {
        contextArena,
        resultArena,
        respond(oddPlay) {
            if (oddPlay.length !== 1) {
                throw new Error(`Unexpected play of length ${oddPlay.length} for literal strategy.`);
            }
            return { label: { kind: "literal", value }, node: resultArena };
        },
    };
}

// [[ .. |- () : unit ]]
function strategyFromUnit(contextArena: ArenaTree, resultArena: ArenaTree): Strategy {
    return {
        contextArena,
        resultArena,
        respond(oddPlay) {
            if (oddPlay.length !== 1) {
                throw new Error(`Unexpected play of length ${oddPlay.length} for unit strategy.`);
            }
            return { label: unitLabel, node: resultArena };
        },
    };
}

// [[ .. x: t .. |- x : t ]]
function strategyFromVariable(
    name: string,
    context: Context,
    contextArena: ArenaTree,
    resultArena: ArenaTree,
): Strategy {
    const index = context.findLastIndex(([key]) => key === name);
    if (index === -1) {
        throw new Error(`Variable "${name}" not found in context.`);
    }
    const bindingPath = contextBindingPath(context.length, index);
    return copycatStrategy(contextArena, resultArena, bindingPath);
}

export function copycatStrategy(
    contextArena: ArenaTree,
    resultArena: ArenaTree,
    bindingPath: ArenaPath = ["param"],
): Strategy {
    const side = bindingPath.at(-1);
    const initialCopyPath: CopyArenaPath = side === "left" || side === "right"
        ? [...bindingPath.slice(0, -1), side === "left" ? "pleft" : "pright"]
        : bindingPath;

    const copycatNodes = new Map<ArenaTree, ArenaTree>();
    mapCopycatNodes(contextArena, bindingPath, resultArena, ["result"], copycatNodes, false);

    return {
        contextArena,
        resultArena,
        respond(oddPlay) {
            if (oddPlay.length === 1) {
                return {
                    label: projectLabel(oddPlay[0].label, bindingPath.slice(1)),
                    node: resultArena,
                    copyPath: initialCopyPath,
                };
            }
            const lastMove = oddPlay[oddPlay.length - 1];
            const copycatNode = copycatNodes.get(lastMove.node);
            if (!copycatNode) {
                throw new Error(`No copycat counterpart for move at ${lastMove.node.path.join(".")}.`);
            }
            if (lastMove.back_edge === undefined) {
                throw new Error(`Expected non-initial opponent move at ${lastMove.node.path.join(".")} to have a back_edge.`);
            }
            return {
                label: lastMove.label,
                node: copycatNode,
                back_edge: lastMove.back_edge - 1,
                copyPath: lastMove.node.path,
            };
        },
    };
}

// [[ .. |- \x: T. t : T -> T1 ]]
function strategyFromLambda(typedLambdaTerm: lambdaTerm): Strategy {
    const recursiveTerm = recurseLambdaTerm(typedLambdaTerm);
    const bodyStrategy = strategyFromTerm(recursiveTerm);
    return curryStrategy(bodyStrategy, typedLambdaTerm.context.length > 0);
}

// [[ .. |- f a : T2 ]] = <[[ .. |- f ]], [[ .. |- a ]]> ; eval
function strategyFromApplication(typedApplicationTerm: applicationTerm): Strategy {
    const [calleeTerm, argTerm] = recurseApplication(typedApplicationTerm);
    const calleeStrategy = strategyFromTerm(calleeTerm);
    const argStrategy = strategyFromTerm(argTerm);
    const pairedStrategy = pairStrategy(calleeStrategy, argStrategy);
    const evalStrat = evalStrategyFromTypes(argTerm.type, typedApplicationTerm.type);
    return composeStrategy(pairedStrategy, evalStrat);
}

// [[ .. |- a + b : nat ]] = <<[[ .. |- a ]], [[ .. |- b ]]>>_l ; PLUS
function strategyFromAddition(typedAdditionTerm: additionTerm): Strategy {
    const [leftTerm, rightTerm] = recurseAddition(typedAdditionTerm);
    const leftStrategy = strategyFromTerm(leftTerm);
    const rightStrategy = strategyFromTerm(rightTerm);
    const pairedStrategy = pairStrategy(leftStrategy, rightStrategy);
    return composeStrategy(pairedStrategy, plusStrategy());
}

function cloneArenaTree(
    tree: ArenaTree,
    remapPath: (path: ArenaPath) => ArenaPath,
    toOriginal: Map<ArenaTree, ArenaTree>,
    fromOriginal: Map<ArenaTree, ArenaTree>,
): ArenaTree {
    const cloned: ArenaTree = {
        ...tree,
        path: remapPath(tree.path),
        ...(tree.children === undefined
            ? {}
            : { children: tree.children.map(child => cloneArenaTree(child, remapPath, toOriginal, fromOriginal)) }),
    };
    toOriginal.set(cloned, tree);
    fromOriginal.set(tree, cloned);
    return cloned;
}

// Currying: lifts `bodyStrategy` on A x B -> C (or B -> C when `!hasOuterContext`)
// to a curried strategy on A -> (B => C) (or 1 -> (B => C)), where:
//   A = outer context, B = lambda parameter, C = body result.
export function curryStrategy(bodyStrategy: Strategy, hasOuterContext: boolean): Strategy {
    // Translates arena paths from body arena (A x B -> C) to curried arena (A -> (B => C)):
    //   param.left...  (A) -> param...
    //   param.right... (B) -> result.param...  (or param... -> result.param... when closed)
    //   result...      (C) -> result.result...
    const remapArenaPath = (path: ArenaPath): ArenaPath => {
        const [root, side, ...rest] = path;
        if (root === "param") {
            if (!hasOuterContext) return ["result", ...path];
            if (side === "left") return ["param", ...rest];
            if (side === "right") return ["result", "param", ...rest];
        }
        if (root === "result") {
            return ["result", ...path];
        }
        return path;
    };

    const remapCopyPath = (path: CopyPath): CopyPath => {
        if ("left" in path) {
            const left = remapCopyPath(path.left);
            return "right" in path ? { left, right: remapCopyPath(path.right) } : { left };
        }
        if ("right" in path) {
            return { right: remapCopyPath(path.right) };
        }

        const arenaPath: ArenaPath[number][] = [];
        let selector: CopyPairComponent | undefined;
        for (const component of path) {
            if (component === "pleft" || component === "pright") {
                selector = component;
            } else {
                arenaPath.push(component);
            }
        }
        if (selector === undefined) {
            return remapArenaPath(arenaPath);
        }
        if (hasOuterContext && arenaPath.length === 1 && arenaPath[0] === "param") {
            return remapArenaPath(["param", selector === "pleft" ? "left" : "right"]);
        }
        return [...remapArenaPath(arenaPath), selector];
    };

    // Splits body context label (A x B, or just B when closed) into [A label, B label].
    const splitContextLabel = (label: Label): [Label, Label] => {
        if (!hasOuterContext) return [unitLabel, label];
        if (label.kind !== "pair") throw new Error("Expected a paired context label when currying");
        return [label.left, label.right];
    };

    // Bidirectional maps between cloned nodes in the curried arena A -> (B => C)
    // and their originals in the body arena A x B -> C (so `bodyStrategy` keeps its own nodes).
    const toBodyNode = new Map<ArenaTree, ArenaTree>();
    const fromBodyNode = new Map<ArenaTree, ArenaTree>();

    // Split body's context children (A x B) into A children (under `param`) and B children (under `result.param`).
    const [contextLabel, parameterLabel] = splitContextLabel(bodyStrategy.contextArena.label);
    const rawParamChildren = hasOuterContext
        ? bodyStrategy.contextArena.children?.filter(child => startsWith(child.path, ["param", "right"]))
        : bodyStrategy.contextArena.children;
    const rawCtxChildren = hasOuterContext
        ? bodyStrategy.contextArena.children?.filter(child => !startsWith(child.path, ["param", "right"]))
        : undefined;

    const newCtxChildren = rawCtxChildren?.map(child =>
        cloneArenaTree(child, remapArenaPath, toBodyNode, fromBodyNode),
    );
    const newParamChildren = rawParamChildren?.map(child =>
        cloneArenaTree(child, remapArenaPath, toBodyNode, fromBodyNode),
    ) ?? [];
    const newBodyResultArena = cloneArenaTree(bodyStrategy.resultArena, remapArenaPath, toBodyNode, fromBodyNode);

    // Curried context arena A (or 1 when closed).
    const newContextArena: ArenaTree = hasOuterContext
        ? {
            ...bodyStrategy.contextArena,
            label: contextLabel,
            children: newCtxChildren,
            aggregate: hasAnyNat(contextLabel) ? true : undefined,
        }
        : typeToArenaTree({ kind: "UnitType" }, "param");

    // Initial move of B inside B => C (`result.param`); Opponent plays this to invoke the lambda,
    // enabling both B's sub-moves and C's initial answer (`newBodyResultArena`).
    const rootParam: ArenaTree = {
        label: parameterLabel,
        children: [...newParamChildren, newBodyResultArena],
        path: ["result", "param"],
        op: "opponent",
        qa: "question",
        leaning: "right",
        aggregate: hasAnyNat(parameterLabel) ? true : undefined,
    };

    // Curried result arena B => C: initial closure value `*` at `result`, with `rootParam` (B) as its child.
    const newResultArena: ArenaTree = {
        label: unitLabel,
        qa: "answer",
        op: "proponent",
        path: ["result"],
        leaning: "left",
        children: [rootParam],
    };

    // Curried strategy on A -> (B => C).
    // Each `respond(oddPlay)` isolates one B => C call from `oddPlay`, translates it to
    // `bodyOddPlay` in A x B -> C, queries `bodyStrategy`, and translates the reply back to A -> (B => C).
    return {
        contextArena: newContextArena,
        resultArena: newResultArena,
        respond(oddPlay) {
            // Only A's initial move has arrived (no B call yet): reply in A -> (B => C) with
            // the closure value `*` at `result` (there is no A x B move for `bodyStrategy` yet).
            if (oddPlay.length === 1) {
                return { label: unitLabel, node: newResultArena };
            }

            // 1) Isolate call threads in A -> (B => C).
            // Opponent can invoke B => C multiple times (even re-entrantly), all sharing A at index 0.
            // `threadOf[i]` tracks which `rootParam` (initial B move) started the B => C call owning `oddPlay[i]`.
            const threadOf: (number | undefined)[] = new Array(oddPlay.length);
            for (let i = 2; i < oddPlay.length; i++) {
                const move = oddPlay[i];
                if (move.node === rootParam) {
                    // New call in B => C starts its own thread.
                    threadOf[i] = i;
                } else if (move.node.op === "opponent") {
                    if (move.back_edge === undefined) {
                        throw new Error(`Invalid curried play: opponent move at index ${i} (${move.node.path.join(".")}) has no back_edge.`);
                    }
                    const parentThread = threadOf[move.back_edge];
                    if (parentThread === undefined) {
                        throw new Error(`Invalid curried play: opponent move at index ${i} justifies index ${move.back_edge}, which belongs to no call thread.`);
                    }
                    threadOf[i] = parentThread;
                } else {
                    // A P-move into outer context A justifies index 0 (shared by all calls),
                    // so inherit the thread from the immediately preceding O-move instead of `back_edge`.
                    const prevThread = threadOf[i - 1];
                    if (prevThread === undefined) {
                        throw new Error(`Invalid curried play: proponent move at index ${i} has no preceding call thread.`);
                    }
                    threadOf[i] = prevThread;
                }
            }

            // Only the B => C call containing the latest O-move should respond.
            const activeThread = threadOf[oddPlay.length - 1];
            if (activeThread === undefined) {
                throw new Error(`Invalid curried play: latest move at index ${oddPlay.length - 1} belongs to no call thread.`);
            }

            // 2) Build index translation tables between the isolated thread in `oddPlay` (A -> (B => C))
            //    and its compacted play `bodyOddPlay` (A x B -> C):
            //    `threadIndices[k]` = index in `oddPlay` of body move `k` (with slot 0 = `activeThread`).
            //    `indexInThread`    = inverse map (`oddPlay` index -> `bodyOddPlay` index).
            const threadIndices: number[] = [];
            const indexInThread = new Map<number, number>();
            for (let i = activeThread; i < oddPlay.length; i++) {
                if (threadOf[i] === activeThread) {
                    indexInThread.set(i, threadIndices.length);
                    threadIndices.push(i);
                }
            }

            // 3) Translate the active thread from A -> (B => C) to `bodyOddPlay` in A x B -> C.
            // Index 0 in A x B -> C combines outer context A (`oddPlay[0]`) with this call's B (`oddPlay[activeThread]`).
            const initialBodyLabel: Label = hasOuterContext
                ? { kind: "pair", left: oddPlay[0].label, right: oddPlay[activeThread].label }
                : oddPlay[activeThread].label;

            const bodyOddPlay: Sequence = [
                { label: initialBodyLabel, node: bodyStrategy.contextArena },
            ];

            // Translate the remaining moves of the active thread into `bodyStrategy`'s arena nodes and indices.
            for (let k = 1; k < threadIndices.length; k++) {
                const moveIdx = threadIndices[k];
                const move = oddPlay[moveIdx];
                const bodyNode = toBodyNode.get(move.node);
                if (!bodyNode) {
                    throw new Error(`Curried node at index ${moveIdx} (${move.node.path.join(".")}) has no counterpart in body arena.`);
                }
                if (move.back_edge === undefined) {
                    throw new Error(`Invalid curried play: thread move at index ${moveIdx} (${move.node.path.join(".")}) has no back_edge.`);
                }

                let bodyBackEdge: number | undefined;
                if (move.back_edge === 0) {
                    // Move justified by outer A (`0` in A -> (B => C)) -> combined A x B (`0` in A x B -> C).
                    bodyBackEdge = 0;
                } else if (move.back_edge === activeThread) {
                    // Move justified by this call's initial B (`activeThread` in A -> (B => C)):
                    // - initial move of C (`bodyStrategy.resultArena`) is free (`undefined`) in A x B -> C;
                    // - moves inside B justify combined A x B (`0`) in A x B -> C.
                    bodyBackEdge = bodyNode === bodyStrategy.resultArena ? undefined : 0;
                } else {
                    // Move justified by a later move in this call -> its compacted index in `bodyOddPlay`.
                    bodyBackEdge = indexInThread.get(move.back_edge);
                    if (bodyBackEdge === undefined) {
                        throw new Error(`Invalid curried play: move at index ${moveIdx} justifies index ${move.back_edge} outside thread ${activeThread}.`);
                    }
                }

                bodyOddPlay.push({
                    label: move.label,
                    node: bodyNode,
                    back_edge: bodyBackEdge,
                });
            }

            // 4) Query `bodyStrategy` in A x B -> C and translate `bodyResponse` back to A -> (B => C).
            const bodyResponse = bodyStrategy.respond(bodyOddPlay);
            if (!bodyResponse) {
                return undefined;
            }

            const curriedNode = fromBodyNode.get(bodyResponse.node);
            if (!curriedNode) {
                throw new Error(`Body strategy returned node ${bodyResponse.node.path.join(".")} with no counterpart in curried arena.`);
            }

            // Invert step 3's justifier translation (A x B -> C back to A -> (B => C)):
            let curriedBackEdge: number | undefined;
            if (bodyResponse.back_edge === undefined) {
                // Free initial move of C in A x B -> C -> answers this call's initial B (`activeThread`).
                curriedBackEdge = activeThread;
            } else if (bodyResponse.back_edge === 0) {
                // Combined A x B (`0` in body) splits back into outer A (`0`, path under `param`)
                // vs. this call's B (`activeThread`, path under `result.param`).
                curriedBackEdge = curriedNode.path[0] === "param" ? 0 : activeThread;
            } else {
                // Later body move index -> its original index in `oddPlay`.
                curriedBackEdge = threadIndices[bodyResponse.back_edge];
            }
            if (curriedBackEdge === undefined) {
                throw new Error(`Body strategy returned out-of-range back_edge ${bodyResponse.back_edge} for thread of length ${threadIndices.length}.`);
            }

            return {
                label: bodyResponse.label,
                node: curriedNode,
                back_edge: curriedBackEdge,
                ...(bodyResponse.copyPath === undefined ? {} : { copyPath: remapCopyPath(bodyResponse.copyPath) }),
            };
        },
    };
}

// Partial left pairing: combines `first` on C -> A and `second` on C -> B
// into a strategy on C -> A x B, where:
//   C = shared context, A = left result component, B = right result component.
//
// Plays in C -> A x B proceed in 3 phases:
//   Phase 1: run `first` in C until it is ready to emit its initial answer iA in A.
//   Phase 2: run `second` in C until it is ready to emit its initial answer iB in B, then emit <iA, iB>.
//   Phase 3: interleave post-<iA, iB> moves between A (handled by `first`) and B (handled by `second`).
export function pairStrategy(first: Strategy, second: Strategy): Strategy {
    // Translates result paths from C -> A or C -> B into C -> A x B:
    //   result... -> result.left...  (for A)
    //   result... -> result.right... (for B)
    const remapResultPath = (side: "left" | "right") => (path: ArenaPath): ArenaPath => {
        const [, ...rest] = path;
        return ["result", side, ...rest];
    };

    const remapCopyPath = (path: CopyPath, side: "left" | "right"): CopyPath => {
        if ("left" in path) {
            const left = remapCopyPath(path.left, side);
            return "right" in path ? { left, right: remapCopyPath(path.right, side) } : { left };
        }
        if ("right" in path) {
            return { right: remapCopyPath(path.right, side) };
        }
        const last = path[path.length - 1];
        if (last === "pleft" || last === "pright") {
            const arenaPath = path.slice(0, -1) as ArenaPath;
            return arenaPath[0] === "result" ? ["result", side, ...arenaPath.slice(1), last] : path;
        }
        const arenaPath = path as ArenaPath;
        return arenaPath[0] === "result" ? ["result", side, ...arenaPath.slice(1)] : path;
    };

    // Bidirectional maps between cloned nodes in C -> A x B and the original nodes
    // of `first` (C -> A) and `second` (C -> B), so neither input strategy is mutated.
    const toFirstCtxNode = new Map<ArenaTree, ArenaTree>();
    const fromFirstCtxNode = new Map<ArenaTree, ArenaTree>();
    const pairedContextArena = cloneArenaTree(first.contextArena, path => path, toFirstCtxNode, fromFirstCtxNode);

    const toSecondCtxNode = mapSameArenas(pairedContextArena, second.contextArena);
    const fromSecondCtxNode = mapSameArenas(second.contextArena, pairedContextArena);

    const toFirstResultNode = new Map<ArenaTree, ArenaTree>();
    const fromFirstResultNode = new Map<ArenaTree, ArenaTree>();
    const firstResultChildren = (first.resultArena.children ?? []).map(child =>
        cloneArenaTree(child, remapResultPath("left"), toFirstResultNode, fromFirstResultNode),
    );

    const toSecondResultNode = new Map<ArenaTree, ArenaTree>();
    const fromSecondResultNode = new Map<ArenaTree, ArenaTree>();
    const secondResultChildren = (second.resultArena.children ?? []).map(child =>
        cloneArenaTree(child, remapResultPath("right"), toSecondResultNode, fromSecondResultNode),
    );

    // Paired result arena A x B: initial pair answer <iA, iB> at `result`, with A's and B's children underneath.
    const pairedResultArena: ArenaTree = {
        label: { kind: "pair", left: first.resultArena.label, right: second.resultArena.label },
        children: [...firstResultChildren, ...secondResultChildren],
        path: ["result"],
        qa: "answer",
        op: "proponent",
        aggregate: first.resultArena.aggregate || second.resultArena.aggregate ? true : undefined,
    };

    return {
        contextArena: pairedContextArena,
        resultArena: pairedResultArena,
        respond(oddPlay) {
            // Locate the paired initial move <iA, iB> in `oddPlay`, if it has already been played.
            const resultIdx = oddPlay.findIndex(move => move.node === pairedResultArena);
            const preEnd = resultIdx >= 0 ? resultIdx : oddPlay.length;

            // 1) Replay Phase 1 (`first` in C -> A) along the pre-<iA, iB> prefix of `oddPlay`.
            //    Because `first` is deterministic, the first odd prefix where `first` returns
            //    `first.resultArena` uniquely identifies `splitIdx` (the boundary between Phase 1 and Phase 2)
            //    as well as `firstInitial` (iA).
            const firstPrefix: Sequence = [{ label: oddPlay[0].label, node: first.contextArena }];
            let splitIdx = -1;
            let firstInitial: SequenceNode | undefined;

            for (let k = 1; ; k += 2) {
                const firstResponse = first.respond(firstPrefix);
                if (!firstResponse) {
                    if (resultIdx === -1 && k === preEnd) {
                        return undefined;
                    }
                    throw new Error(`First strategy stopped responding while replaying Phase 1 at index ${k}.`);
                }
                if (firstResponse.node === first.resultArena) {
                    splitIdx = k;
                    firstInitial = firstResponse;
                    break;
                }
                if (k === preEnd) {
                    // Still in Phase 1 (before <iA, iB>): translate `first`'s move in C to C -> A x B.
                    if (resultIdx !== -1) {
                        throw new Error(`Invalid paired play: <iA, iB> appeared at index ${resultIdx} before first strategy finished Phase 1.`);
                    }
                    const pairedNode = fromFirstCtxNode.get(firstResponse.node);
                    if (!pairedNode) {
                        throw new Error(`First strategy returned non-context node ${firstResponse.node.path.join(".")} before emitting its initial result move.`);
                    }
                    return {
                        label: firstResponse.label,
                        node: pairedNode,
                        back_edge: firstResponse.back_edge,
                        ...(firstResponse.copyPath === undefined
                            ? {}
                            : { copyPath: remapCopyPath(firstResponse.copyPath, "left") }),
                    };
                }
                if (k + 1 >= preEnd) {
                    throw new Error(`Invalid paired play: expected odd pre-result prefix length, got ${preEnd}.`);
                }
                const pMove = oddPlay[k];
                const oMove = oddPlay[k + 1];
                const firstPNode = toFirstCtxNode.get(pMove.node);
                const firstONode = toFirstCtxNode.get(oMove.node);
                if (!firstPNode || !firstONode) {
                    throw new Error(`Invalid paired play: Phase 1 moves at indices ${k}, ${k + 1} must be in context arena C.`);
                }
                firstPrefix.push(
                    { label: pMove.label, node: firstPNode, back_edge: pMove.back_edge },
                    { label: oMove.label, node: firstONode, back_edge: oMove.back_edge },
                );
            }

            // 2) Phase 2 (`second` in C -> B, before <iA, iB> has been played).
            //    Translate `oddPlay[0]` plus `oddPlay[splitIdx..]` from C -> A x B into `secondOddPlay` in C -> B.
            if (resultIdx === -1) {
                const secondIndices: number[] = [0];
                const indexInSecond = new Map<number, number>([[0, 0]]);
                const secondOddPlay: Sequence = [{ label: oddPlay[0].label, node: second.contextArena }];

                for (let i = splitIdx; i < oddPlay.length; i++) {
                    const move = oddPlay[i];
                    const secondNode = toSecondCtxNode.get(move.node);
                    if (!secondNode) {
                        throw new Error(`Invalid paired play: Phase 2 move at index ${i} (${move.node.path.join(".")}) is not in context arena C.`);
                    }
                    if (move.back_edge === undefined) {
                        throw new Error(`Invalid paired play: Phase 2 move at index ${i} (${move.node.path.join(".")}) has no back_edge.`);
                    }
                    const secondBackEdge = indexInSecond.get(move.back_edge);
                    if (secondBackEdge === undefined) {
                        throw new Error(`Invalid paired play: Phase 2 move at index ${i} justifies index ${move.back_edge} outside Phase 2.`);
                    }
                    indexInSecond.set(i, secondOddPlay.length);
                    secondIndices.push(i);
                    secondOddPlay.push({ label: move.label, node: secondNode, back_edge: secondBackEdge });
                }

                const secondResponse = second.respond(secondOddPlay);
                if (!secondResponse) {
                    return undefined;
                }

                if (secondResponse.node === second.resultArena) {
                    // Both `first` (A) and `second` (B) are ready with their initial moves: emit <iA, iB>.
                    const pairedCopyPath = pairCopyPaths(firstInitial.copyPath, secondResponse.copyPath);
                    return {
                        label: { kind: "pair", left: firstInitial.label, right: secondResponse.label },
                        node: pairedResultArena,
                        ...(pairedCopyPath === undefined ? {} : { copyPath: pairedCopyPath }),
                    };
                }

                // Still in Phase 2: translate `second`'s move in C from C -> B back to C -> A x B.
                const pairedNode = fromSecondCtxNode.get(secondResponse.node);
                if (!pairedNode) {
                    throw new Error(`Second strategy returned non-context node ${secondResponse.node.path.join(".")} before emitting its initial result move.`);
                }
                const pairedBackEdge = secondResponse.back_edge === undefined
                    ? undefined
                    : secondIndices[secondResponse.back_edge];
                if (secondResponse.back_edge !== undefined && pairedBackEdge === undefined) {
                    throw new Error(`Second strategy returned out-of-range back_edge ${secondResponse.back_edge} in Phase 2.`);
                }
                return {
                    label: secondResponse.label,
                    node: pairedNode,
                    back_edge: pairedBackEdge,
                    ...(secondResponse.copyPath === undefined
                        ? {}
                        : { copyPath: remapCopyPath(secondResponse.copyPath, "right") }),
                };
            }

            // 3) Phase 3 (after <iA, iB> at `resultIdx`): partition moves by owning strategy.
            //    Index 0 (initial C) and `resultIdx` (<iA, iB>) are shared by both sides.
            //    Pre-<iA, iB> moves split at `splitIdx` (`first` owns 1..splitIdx-1, `second` owns splitIdx..resultIdx-1).
            //    Post-<iA, iB> moves in A/B belong to `first`/`second`; O-moves in C follow `back_edge`
            //    (handling late callbacks into Phase 1/2), and P-moves in C inherit `owner[i - 1]`.
            const owner: ("first" | "second" | undefined)[] = new Array(oddPlay.length);
            for (let i = 1; i < splitIdx; i++) {
                owner[i] = "first";
            }
            for (let i = splitIdx; i < resultIdx; i++) {
                owner[i] = "second";
            }
            for (let i = resultIdx + 1; i < oddPlay.length; i++) {
                const move = oddPlay[i];
                if (toFirstResultNode.has(move.node)) {
                    owner[i] = "first";
                } else if (toSecondResultNode.has(move.node)) {
                    owner[i] = "second";
                } else if (move.node.op === "opponent") {
                    if (move.back_edge === undefined) {
                        throw new Error(`Invalid paired play: Phase 3 opponent move at index ${i} (${move.node.path.join(".")}) has no back_edge.`);
                    }
                    const parentOwner = owner[move.back_edge];
                    if (parentOwner === undefined) {
                        throw new Error(`Invalid paired play: Phase 3 opponent move at index ${i} justifies unowned index ${move.back_edge}.`);
                    }
                    owner[i] = parentOwner;
                } else {
                    const prevOwner = owner[i - 1];
                    if (prevOwner === undefined) {
                        throw new Error(`Invalid paired play: Phase 3 proponent move at index ${i} has no preceding owner.`);
                    }
                    owner[i] = prevOwner;
                }
            }

            // Only the component owning the latest O-move needs to respond; the other component is ignored for this turn.
            const activeSide = owner[oddPlay.length - 1];
            if (activeSide === undefined) {
                throw new Error(`Invalid paired play: latest move at index ${oddPlay.length - 1} has no owning component.`);
            }

            // Project `oddPlay` (C -> A x B) onto `activeSide`'s component play (`C -> A` or `C -> B`),
            // keeping index translation tables `sideIndices` and `indexInSide`.
            const isFirst = activeSide === "first";
            const sideStrategy = isFirst ? first : second;
            const sideCtxTo = isFirst ? toFirstCtxNode : toSecondCtxNode;
            const sideCtxFrom = isFirst ? fromFirstCtxNode : fromSecondCtxNode;
            const sideResTo = isFirst ? toFirstResultNode : toSecondResultNode;
            const sideResFrom = isFirst ? fromFirstResultNode : fromSecondResultNode;
            const side: "left" | "right" = isFirst ? "left" : "right";

            const sideIndices: number[] = [0];
            const indexInSide = new Map<number, number>([[0, 0]]);
            const sideOddPlay: Sequence = [{ label: oddPlay[0].label, node: sideStrategy.contextArena }];

            // Include this side's pre-<iA, iB> moves in C (Phase 1 for `first`, Phase 2 for `second`).
            const [preStart, preStop] = isFirst ? [1, splitIdx] : [splitIdx, resultIdx];
            for (let i = preStart; i < preStop; i++) {
                const move = oddPlay[i];
                const sideNode = sideCtxTo.get(move.node);
                if (!sideNode) {
                    throw new Error(`Invalid paired play: pre-result move at index ${i} (${move.node.path.join(".")}) is not in context arena C.`);
                }
                if (move.back_edge === undefined) {
                    throw new Error(`Invalid paired play: pre-result move at index ${i} (${move.node.path.join(".")}) has no back_edge.`);
                }
                const sideBackEdge = indexInSide.get(move.back_edge);
                if (sideBackEdge === undefined) {
                    throw new Error(`Invalid paired play: pre-result move at index ${i} justifies index ${move.back_edge} outside ${activeSide} component.`);
                }
                indexInSide.set(i, sideOddPlay.length);
                sideIndices.push(i);
                sideOddPlay.push({ label: move.label, node: sideNode, back_edge: sideBackEdge });
            }

            // Unwrap `<iA, iB>` at `resultIdx` into this side's free initial move (`iA` or `iB`).
            const pairedLabel = oddPlay[resultIdx].label;
            if (pairedLabel.kind !== "pair") {
                throw new Error(`Invalid paired play: expected pair label at <iA, iB> index ${resultIdx}, got ${pairedLabel.kind}.`);
            }
            indexInSide.set(resultIdx, sideOddPlay.length);
            sideIndices.push(resultIdx);
            sideOddPlay.push({
                label: isFirst ? pairedLabel.left : pairedLabel.right,
                node: sideStrategy.resultArena,
            });

            // Include post-<iA, iB> moves owned by `activeSide`.
            for (let i = resultIdx + 1; i < oddPlay.length; i++) {
                if (owner[i] !== activeSide) {
                    continue;
                }
                const move = oddPlay[i];
                const sideNode = sideCtxTo.get(move.node) ?? sideResTo.get(move.node);
                if (!sideNode) {
                    throw new Error(`Invalid paired play: Phase 3 move at index ${i} (${move.node.path.join(".")}) has no counterpart in ${activeSide} arena.`);
                }
                if (move.back_edge === undefined) {
                    throw new Error(`Invalid paired play: Phase 3 move at index ${i} (${move.node.path.join(".")}) has no back_edge.`);
                }
                const sideBackEdge = indexInSide.get(move.back_edge);
                if (sideBackEdge === undefined) {
                    throw new Error(`Invalid paired play: Phase 3 move at index ${i} justifies index ${move.back_edge} outside ${activeSide} component.`);
                }
                indexInSide.set(i, sideOddPlay.length);
                sideIndices.push(i);
                sideOddPlay.push({ label: move.label, node: sideNode, back_edge: sideBackEdge });
            }

            // Query `activeSide`'s strategy and translate its reply from C -> A (or C -> B) back to C -> A x B.
            const sideResponse = sideStrategy.respond(sideOddPlay);
            if (!sideResponse) {
                return undefined;
            }

            const pairedNode = sideCtxFrom.get(sideResponse.node) ?? sideResFrom.get(sideResponse.node);
            if (!pairedNode) {
                throw new Error(`${activeSide} strategy returned node ${sideResponse.node.path.join(".")} with no counterpart in paired arena.`);
            }

            const pairedBackEdge = sideResponse.back_edge === undefined
                ? undefined
                : sideIndices[sideResponse.back_edge];
            if (sideResponse.back_edge !== undefined && pairedBackEdge === undefined) {
                throw new Error(`${activeSide} strategy returned out-of-range back_edge ${sideResponse.back_edge} in Phase 3.`);
            }

            return {
                label: sideResponse.label,
                node: pairedNode,
                back_edge: pairedBackEdge,
                ...(sideResponse.copyPath === undefined
                    ? {}
                    : { copyPath: remapCopyPath(sideResponse.copyPath, side) }),
            };
        },
    };
}

export type DecomposedPairedSequence = {
    leftSequence: Sequence;
    leftToResultIndices: number[];
    rightSequence: Sequence;
    rightToResultIndices: number[];
};

// Projects a sequence of `pairStrategy(first, second)` back onto its constituent `first` (left)
// and `second` (right) sequences, recording for every projected move the index at which it appears
// in `pairedSequence`.
export function decomposePairedSequence(
    pairedSequence: Sequence,
    first: Strategy,
    second: Strategy,
    pairedStrategy: Strategy,
): DecomposedPairedSequence {
    if (pairedSequence.length === 0) {
        return {
            leftSequence: [],
            leftToResultIndices: [],
            rightSequence: [],
            rightToResultIndices: [],
        };
    }

    const toFirstCtxNode = mapSameArenas(pairedStrategy.contextArena, first.contextArena);
    const toSecondCtxNode = mapSameArenas(pairedStrategy.contextArena, second.contextArena);

    const indexByPath = (root: ArenaTree): Map<string, ArenaTree> => {
        const map = new Map<string, ArenaTree>();
        const visit = (node: ArenaTree) => {
            map.set(node.path.join("/"), node);
            node.children?.forEach(visit);
        };
        visit(root);
        return map;
    };
    const firstResultByPath = indexByPath(first.resultArena);
    const secondResultByPath = indexByPath(second.resultArena);
    const toFirstResultNode = new Map<ArenaTree, ArenaTree>();
    const toSecondResultNode = new Map<ArenaTree, ArenaTree>();
    const collectPairedResultNodes = (node: ArenaTree) => {
        if (node.path[0] === "result" && node.path[1] === "left") {
            const target = firstResultByPath.get(["result", ...node.path.slice(2)].join("/"));
            if (!target) {
                throw new Error(`No matching left result arena node for ${node.path.join(".")}.`);
            }
            toFirstResultNode.set(node, target);
        } else if (node.path[0] === "result" && node.path[1] === "right") {
            const target = secondResultByPath.get(["result", ...node.path.slice(2)].join("/"));
            if (!target) {
                throw new Error(`No matching right result arena node for ${node.path.join(".")}.`);
            }
            toSecondResultNode.set(node, target);
        }
        node.children?.forEach(collectPairedResultNodes);
    };
    pairedStrategy.resultArena.children?.forEach(collectPairedResultNodes);

    const unmapCopyPath = (path: CopyPath, side: "left" | "right"): CopyPath => {
        if ("left" in path) {
            const left = unmapCopyPath(path.left, side);
            return "right" in path ? { left, right: unmapCopyPath(path.right, side) } : { left };
        }
        if ("right" in path) {
            return { right: unmapCopyPath(path.right, side) };
        }
        const last = path[path.length - 1];
        if (last === "pleft" || last === "pright") {
            const arenaPath = path.slice(0, -1) as ArenaPath;
            return arenaPath[0] === "result" && arenaPath[1] === side
                ? ["result", ...arenaPath.slice(2), last]
                : path;
        }
        const arenaPath = path as ArenaPath;
        return arenaPath[0] === "result" && arenaPath[1] === side
            ? ["result", ...arenaPath.slice(2)]
            : path;
    };

    const resultIdx = pairedSequence.findIndex(move => move.node === pairedStrategy.resultArena);
    const preEnd = resultIdx >= 0 ? resultIdx : pairedSequence.length;

    const firstPrefix: Sequence = [{ label: pairedSequence[0].label, node: first.contextArena }];
    let splitIdx = preEnd;
    for (let k = 1; k <= preEnd; k += 2) {
        const resp = first.respond(firstPrefix);
        if (!resp) {
            splitIdx = preEnd;
            break;
        }
        if (resp.node === first.resultArena) {
            splitIdx = k;
            break;
        }
        if (k + 1 >= preEnd) {
            splitIdx = preEnd;
            break;
        }
        const pMove = pairedSequence[k];
        const oMove = pairedSequence[k + 1];
        const firstPNode = toFirstCtxNode.get(pMove.node);
        const firstONode = toFirstCtxNode.get(oMove.node);
        if (!firstPNode || !firstONode) {
            throw new Error(`Invalid paired play: Phase 1 move outside context arena C.`);
        }
        firstPrefix.push(
            { label: pMove.label, node: firstPNode, back_edge: pMove.back_edge },
            { label: oMove.label, node: firstONode, back_edge: oMove.back_edge },
        );
    }

    const owner: ("left" | "right" | undefined)[] = new Array(pairedSequence.length);
    for (let i = 1; i < splitIdx; i++) {
        owner[i] = "left";
    }
    for (let i = splitIdx; i < preEnd; i++) {
        owner[i] = "right";
    }
    if (resultIdx >= 0) {
        for (let i = resultIdx + 1; i < pairedSequence.length; i++) {
            const move = pairedSequence[i];
            if (toFirstResultNode.has(move.node)) {
                owner[i] = "left";
            } else if (toSecondResultNode.has(move.node)) {
                owner[i] = "right";
            } else if (move.node.op === "opponent") {
                owner[i] = move.back_edge === undefined ? undefined : owner[move.back_edge];
            } else {
                owner[i] = owner[i - 1];
            }
        }
    }

    const projectSide = (side: "left" | "right") => {
        const sideStrategy = side === "left" ? first : second;
        const sideCtxMap = side === "left" ? toFirstCtxNode : toSecondCtxNode;
        const sideResMap = side === "left" ? toFirstResultNode : toSecondResultNode;
        const sideSequence: Sequence = [];
        const toResultIndices: number[] = [];
        const resultToSideIdx = new Map<number, number>();

        for (let i = 0; i < pairedSequence.length; i++) {
            const isShared = i === 0 || i === resultIdx;
            if (!isShared && owner[i] !== side) {
                continue;
            }
            const move = pairedSequence[i];
            const sideNode = i === 0
                ? sideStrategy.contextArena
                : i === resultIdx
                    ? sideStrategy.resultArena
                    : (sideCtxMap.get(move.node) ?? sideResMap.get(move.node));
            if (!sideNode) {
                throw new Error(`Could not project move ${i} (${move.node.path.join(".")}) onto ${side} strategy.`);
            }

            let sideLabel = move.label;
            if (i === resultIdx) {
                if (move.label.kind !== "pair") {
                    throw new Error(`Expected pair label at paired result move index ${i}.`);
                }
                sideLabel = side === "left" ? move.label.left : move.label.right;
            }

            const sideBackEdge = move.back_edge === undefined
                ? undefined
                : resultToSideIdx.get(move.back_edge);

            let sideCopyPath: CopyPath | undefined;
            if (i === resultIdx) {
                if (move.copyPath !== undefined) {
                    sideCopyPath = side === "left"
                        ? ("left" in move.copyPath ? move.copyPath.left : undefined)
                        : ("right" in move.copyPath ? move.copyPath.right : undefined);
                }
            } else if (move.copyPath !== undefined) {
                sideCopyPath = unmapCopyPath(move.copyPath, side);
            }

            resultToSideIdx.set(i, sideSequence.length);
            toResultIndices.push(i);
            sideSequence.push({
                label: sideLabel,
                node: sideNode,
                ...(sideBackEdge === undefined ? {} : { back_edge: sideBackEdge }),
                ...(sideCopyPath === undefined ? {} : { copyPath: sideCopyPath }),
            });
        }

        return { sequence: sideSequence, toResultIndices };
    };

    const left = projectSide("left");
    const right = projectSide("right");
    return {
        leftSequence: left.sequence,
        leftToResultIndices: left.toResultIndices,
        rightSequence: right.sequence,
        rightToResultIndices: right.toResultIndices,
    };
}

// Builds the CBV evaluation strategy on (A => B) x A -> B from the argument and result types.
export function evalStrategyFromTypes(argumentType: Type, resultType: Type): Strategy {
    const contextType: Type = {
        kind: "ProductType",
        left: { kind: "FunctionType", parameter: argumentType, result: resultType },
        right: argumentType,
    };
    const contextArena = typeToArenaTree(contextType, "param");
    const resultArena = typeToArenaTree(resultType, "result");
    return evalStrategy(contextArena, resultArena);
}

export function evalSequencesFromTypes(argumentType: Type, resultType: Type): SequencesResult {
    return strategyToSequences(evalStrategyFromTypes(argumentType, resultType));
}

// CBV evaluation strategy on (A => B) x A -> B:
//   - Immediately applies the function (A => B) to the argument A by copying the initial A label
//     from `param` (right factor) to `param.left.param`.
//   - Thereafter plays deterministic copycat between the two copies of A
//     (`param.left.param...` <-> `param.right...`) and the two copies of B
//     (`param.left.result...` <-> `result...`).
export function evalStrategy(contextArena: ArenaTree, resultArena: ArenaTree): Strategy {
    const paramNode = contextArena.children?.find(
        child => child.path.length === 3 && startsWith(child.path, ["param", "left", "param"]),
    );
    if (!paramNode || contextArena.label.kind !== "pair") {
        throw new Error("Expected eval context arena of the form (A => B) x A.");
    }

    const copycatNodes = new Map<ArenaTree, ArenaTree>();
    mapCopycatNodes(contextArena, ["param", "left", "param"], contextArena, ["param", "right"], copycatNodes, false);
    mapCopycatNodes(contextArena, ["param", "left", "result"], resultArena, ["result"], copycatNodes, true);

    return {
        contextArena,
        resultArena,
        respond(oddPlay) {
            if (oddPlay.length === 0) {
                throw new Error("Expected a non-empty odd-length play in eval strategy.");
            }
            // Initial move: Opponent gives <*, a> in (A => B) x A; invoke A => B with argument `a`.
            if (oddPlay.length === 1) {
                const initLabel = oddPlay[0].label;
                if (initLabel.kind !== "pair") {
                    throw new Error(`Expected pair label for initial eval context move, got ${initLabel.kind}.`);
                }
                return {
                    label: initLabel.right,
                    node: paramNode,
                    back_edge: 0,
                };
            }

            // Copycat: every Proponent move at odd index `2k + 1` mirrors the immediately preceding
            // Opponent move at `2k`, so the copycat partner of `lastMove.back_edge` is `lastMove.back_edge - 1`
            // (except when copying `param.left.result` to the free initial answer `result`).
            const lastMove = oddPlay[oddPlay.length - 1];
            const copycatNode = copycatNodes.get(lastMove.node);
            if (!copycatNode) {
                throw new Error(`No eval copycat counterpart for move at ${lastMove.node.path.join(".")}.`);
            }
            if (lastMove.back_edge === undefined) {
                throw new Error(`Expected non-initial opponent move at ${lastMove.node.path.join(".")} to have a back_edge.`);
            }
            if (copycatNode === resultArena) {
                return {
                    label: lastMove.label,
                    node: resultArena,
                };
            }
            if (lastMove.back_edge < 1) {
                throw new Error(`Expected opponent move at ${lastMove.node.path.join(".")} to justify a proponent move at index >= 1, got ${lastMove.back_edge}.`);
            }
            return {
                label: lastMove.label,
                node: copycatNode,
                back_edge: lastMove.back_edge - 1,
            };
        },
    };
}

function addLabels(left: Label, right: Label): Label {
    const vars: NatVarLabel[] = [];
    let constant = 0;

    const collect = (label: Label): void => {
        switch (label.kind) {
            case "literal":
                constant += label.value;
                return;
            case "natVar":
                vars.push(label);
                return;
            case "add":
                collect(label.left);
                collect(label.right);
                return;
            default:
                throw new Error(`Expected numeric label in PLUS strategy, got ${label.kind}.`);
        }
    };

    collect(left);
    collect(right);

    if (vars.length === 0) {
        return { kind: "literal", value: constant };
    }
    let result: Label = vars[0];
    for (let i = 1; i < vars.length; i++) {
        result = { kind: "add", left: result, right: vars[i] };
    }
    if (constant !== 0) {
        result = { kind: "add", left: result, right: { kind: "literal", value: constant } };
    }
    return result;
}

// First-order addition strategy PLUS : Nat x Nat -> Nat.
// Responds to the initial pair move <m, n> with the initial answer m + n.
export function plusStrategy(): Strategy {
    const natType: Type = { kind: "NatType" };
    const contextArena = typeToArenaTree({ kind: "ProductType", left: natType, right: natType }, "param");
    const resultArena = typeToArenaTree(natType, "result");
    return {
        contextArena,
        resultArena,
        respond(oddPlay) {
            const initLabel = oddPlay[0].label;
            if (initLabel.kind !== "pair") {
                throw new Error(`Expected pair label for initial PLUS context move, got ${initLabel.kind}.`);
            }
            return {
                label: addLabels(initLabel.left, initLabel.right),
                node: resultArena,
            };
        },
    };
}

// Strategy composition: combines `first` on A -> B and `second` on B -> C
// into a strategy on A -> C by simulating parallel interaction across B and hiding B, where:
//   A = outer context (external), B = intermediate boundary (hidden), C = outer result (external).
//
// Because `oddPlay` in A -> C omits all B-moves, `respond(oddPlay)` simulates `first` and `second`
// playing against each other from move 0, using `oddPlay` as the script for the external Opponent.
export function composeStrategy(first: Strategy, second: Strategy): Strategy {
    // Drops copyPath references pointing into the hidden intermediate arena B
    // ("result" for `first`, "param" for `second`).
    const keepVisibleCopyPath = (path: CopyPath, hiddenRoot: "param" | "result"): CopyPath | undefined => {
        if ("left" in path || "right" in path) {
            const left = "left" in path ? keepVisibleCopyPath(path.left, hiddenRoot) : undefined;
            const right = "right" in path ? keepVisibleCopyPath(path.right, hiddenRoot) : undefined;
            return pairCopyPaths(left, right);
        }
        return path[0] === hiddenRoot ? undefined : path;
    };

    // Clone external arenas A (from `first`) and C (from `second`) so neither strategy is mutated.
    const toFirstA = new Map<ArenaTree, ArenaTree>();
    const fromFirstA = new Map<ArenaTree, ArenaTree>();
    const composedContextArena = cloneArenaTree(first.contextArena, path => path, toFirstA, fromFirstA);

    const toSecondC = new Map<ArenaTree, ArenaTree>();
    const fromSecondC = new Map<ArenaTree, ArenaTree>();
    const composedResultArena = cloneArenaTree(second.resultArena, path => path, toSecondC, fromSecondC);

    // Bidirectional mirror across the hidden boundary B:
    // `first.resultArena` (B in A -> B) <-> `second.contextArena` (B in B -> C).
    // A P-move by one strategy in B becomes an O-move for the other strategy across `bMirror`.
    const bMirror = new Map<ArenaTree, ArenaTree>();
    mapCopycatNodes(first.resultArena, ["result"], second.contextArena, ["param"], bMirror, true);

    return {
        contextArena: composedContextArena,
        resultArena: composedResultArena,
        respond(oddPlay) {
            if (oddPlay.length === 0 || oddPlay.length % 2 === 0) {
                throw new Error(`Expected a non-empty odd-length play in composed strategy, got length ${oddPlay.length}.`);
            }
            if (oddPlay[0].node !== composedContextArena) {
                throw new Error(`Invalid composed play: expected initial move at context arena A, got ${oddPlay[0].node.path.join(".")}.`);
            }

            // 1) Start the simulation from move 0 in A.
            //    Seed `firstPlay` (A -> B) with `oddPlay[0]` (initial O-move in A); `secondPlay` (B -> C)
            //    starts empty until `first` emits the initial B-move.
            const firstPlay: Sequence = [{ label: oddPlay[0].label, node: first.contextArena }];
            const secondPlay: Sequence = [];

            // Index translation maps between `oddPlay` (A -> C), `firstPlay` (A -> B), and `secondPlay` (B -> C):
            //   A moves: `firstIdxToExtIdx`    <-> `extIdxToFirstIdx`
            //   C moves: `secondIdxToExtIdx`   <-> `extIdxToSecondIdx`
            //   B moves: `firstIdxToSecondIdx` <-> `secondIdxToFirstIdx`
            const firstIdxToExtIdx = new Map<number, number>([[0, 0]]);
            const extIdxToFirstIdx = new Map<number, number>([[0, 0]]);
            const secondIdxToExtIdx = new Map<number, number>();
            const extIdxToSecondIdx = new Map<number, number>();
            const firstIdxToSecondIdx = new Map<number, number>();
            const secondIdxToFirstIdx = new Map<number, number>();

            // `nextExtIdx` is the index of the next external P-move in `oddPlay` we are replaying;
            // once `nextExtIdx === oddPlay.length`, the next external P-move is our actual reply.
            let nextExtIdx = 1;
            let turn: "first" | "second" = "first";

            // Feeds the external Opponent's scripted move `oddPlay[oExtIdx]` into whichever strategy
            // owns it (`firstPlay` for A, `secondPlay` for C) and returns whose turn is next.
            const feedExternalOpponentMove = (oExtIdx: number): "first" | "second" => {
                const oMove = oddPlay[oExtIdx];
                if (oMove.back_edge === undefined) {
                    throw new Error(`Invalid composed play: opponent move at index ${oExtIdx} (${oMove.node.path.join(".")}) has no back_edge.`);
                }
                const firstONode = toFirstA.get(oMove.node);
                if (firstONode) {
                    const firstBackEdge = extIdxToFirstIdx.get(oMove.back_edge);
                    if (firstBackEdge === undefined) {
                        throw new Error(`Invalid composed play: A-move at index ${oExtIdx} justifies index ${oMove.back_edge} outside A.`);
                    }
                    const firstIdx = firstPlay.length;
                    firstPlay.push({ label: oMove.label, node: firstONode, back_edge: firstBackEdge });
                    firstIdxToExtIdx.set(firstIdx, oExtIdx);
                    extIdxToFirstIdx.set(oExtIdx, firstIdx);
                    return "first";
                }
                const secondONode = toSecondC.get(oMove.node);
                if (secondONode) {
                    const secondBackEdge = extIdxToSecondIdx.get(oMove.back_edge);
                    if (secondBackEdge === undefined) {
                        throw new Error(`Invalid composed play: C-move at index ${oExtIdx} justifies index ${oMove.back_edge} outside C.`);
                    }
                    const secondIdx = secondPlay.length;
                    secondPlay.push({ label: oMove.label, node: secondONode, back_edge: secondBackEdge });
                    secondIdxToExtIdx.set(secondIdx, oExtIdx);
                    extIdxToSecondIdx.set(oExtIdx, secondIdx);
                    return "second";
                }
                throw new Error(`Invalid composed play: opponent move at index ${oExtIdx} (${oMove.node.path.join(".")}) belongs to neither A nor C.`);
            };

            // 2) Step the simulation: ask the active strategy (`first` or `second`) for its next P-move.
            //    - Hidden move in B: forward straight to the other strategy as an O-move and flip `turn`.
            //    - Visible move in A or C: return it if we reached the tip of `oddPlay`, otherwise replay
            //      past `oddPlay[nextExtIdx]` and feed the external Opponent's reply `oddPlay[nextExtIdx + 1]`.
            while (true) {
                if (turn === "first") {
                    const resp = first.respond(firstPlay);
                    if (!resp) {
                        if (nextExtIdx === oddPlay.length) {
                            return undefined;
                        }
                        throw new Error(`First strategy stopped responding while replaying composed play before index ${nextExtIdx}.`);
                    }

                    const extANode = fromFirstA.get(resp.node);
                    if (extANode) {
                        // 2a) Visible move in A (from `first`): translate node & back_edge to A -> C.
                        if (resp.back_edge === undefined) {
                            throw new Error(`First strategy returned non-initial A-move ${resp.node.path.join(".")} with no back_edge.`);
                        }
                        const extBackEdge = firstIdxToExtIdx.get(resp.back_edge);
                        if (extBackEdge === undefined) {
                            throw new Error(`First strategy returned A-move ${resp.node.path.join(".")} justifying non-A index ${resp.back_edge}.`);
                        }
                        const visibleCopyPath = resp.copyPath === undefined
                            ? undefined
                            : keepVisibleCopyPath(resp.copyPath, "result");
                        const extMove: SequenceNode = {
                            label: resp.label,
                            node: extANode,
                            back_edge: extBackEdge,
                            ...(visibleCopyPath === undefined ? {} : { copyPath: visibleCopyPath }),
                        };

                        // Reached the tip of `oddPlay`: this move is our response to the final O-move.
                        if (nextExtIdx === oddPlay.length) {
                            return extMove;
                        }

                        // Still replaying history: verify against `oddPlay[nextExtIdx]`, record in `firstPlay`,
                        // then feed the external Opponent's next move `oddPlay[nextExtIdx + 1]` and advance.
                        const recordedP = oddPlay[nextExtIdx];
                        if (recordedP.node !== extANode || recordedP.back_edge !== extBackEdge) {
                            throw new Error(`Composed play mismatch at index ${nextExtIdx}: expected A-move ${extANode.path.join(".")} (back_edge ${extBackEdge}), got ${recordedP.node.path.join(".")} (back_edge ${recordedP.back_edge}).`);
                        }
                        const firstIdx = firstPlay.length;
                        firstPlay.push(resp);
                        firstIdxToExtIdx.set(firstIdx, nextExtIdx);
                        extIdxToFirstIdx.set(nextExtIdx, firstIdx);

                        turn = feedExternalOpponentMove(nextExtIdx + 1);
                        nextExtIdx += 2;
                        continue;
                    }

                    // 2b) Hidden move in B (from `first`): do not touch `oddPlay`.
                    //     Mirror into `second`'s B arena, translate its back_edge, append as P in `firstPlay`
                    //     and as O in `secondPlay`, and hand `turn` to `second`.
                    const secondBNode = bMirror.get(resp.node);
                    if (!secondBNode) {
                        throw new Error(`First strategy returned node ${resp.node.path.join(".")} outside both A and B.`);
                    }
                    let secondBackEdge: number | undefined;
                    if (resp.node === first.resultArena) {
                        // `first`'s free initial B-answer starts `secondPlay` at index 0 (no back_edge).
                        if (secondPlay.length !== 0) {
                            throw new Error("First strategy emitted its initial B-move more than once during composition.");
                        }
                        if (resp.back_edge !== undefined) {
                            throw new Error(`Expected initial B-move from first strategy to have no back_edge, got ${resp.back_edge}.`);
                        }
                        secondBackEdge = undefined;
                    } else {
                        if (resp.back_edge === undefined) {
                            throw new Error(`First strategy returned non-initial B-move ${resp.node.path.join(".")} with no back_edge.`);
                        }
                        secondBackEdge = firstIdxToSecondIdx.get(resp.back_edge);
                        if (secondBackEdge === undefined) {
                            throw new Error(`First strategy returned B-move ${resp.node.path.join(".")} justifying non-B index ${resp.back_edge}.`);
                        }
                    }

                    const firstIdx = firstPlay.length;
                    const secondIdx = secondPlay.length;
                    firstPlay.push(resp);
                    secondPlay.push({
                        label: resp.label,
                        node: secondBNode,
                        ...(secondBackEdge === undefined ? {} : { back_edge: secondBackEdge }),
                    });
                    firstIdxToSecondIdx.set(firstIdx, secondIdx);
                    secondIdxToFirstIdx.set(secondIdx, firstIdx);
                    turn = "second";
                } else {
                    const resp = second.respond(secondPlay);
                    if (!resp) {
                        if (nextExtIdx === oddPlay.length) {
                            return undefined;
                        }
                        throw new Error(`Second strategy stopped responding while replaying composed play before index ${nextExtIdx}.`);
                    }

                    const extCNode = fromSecondC.get(resp.node);
                    if (extCNode) {
                        // 2c) Visible move in C (from `second`): translate node & back_edge to A -> C.
                        let extBackEdge: number | undefined;
                        if (resp.node === second.resultArena) {
                            if (resp.back_edge !== undefined) {
                                throw new Error(`Expected initial C-move from second strategy to have no back_edge, got ${resp.back_edge}.`);
                            }
                            extBackEdge = undefined;
                        } else {
                            if (resp.back_edge === undefined) {
                                throw new Error(`Second strategy returned non-initial C-move ${resp.node.path.join(".")} with no back_edge.`);
                            }
                            extBackEdge = secondIdxToExtIdx.get(resp.back_edge);
                            if (extBackEdge === undefined) {
                                throw new Error(`Second strategy returned C-move ${resp.node.path.join(".")} justifying non-C index ${resp.back_edge}.`);
                            }
                        }
                        const visibleCopyPath = resp.copyPath === undefined
                            ? undefined
                            : keepVisibleCopyPath(resp.copyPath, "param");
                        const extMove: SequenceNode = {
                            label: resp.label,
                            node: extCNode,
                            ...(extBackEdge === undefined ? {} : { back_edge: extBackEdge }),
                            ...(visibleCopyPath === undefined ? {} : { copyPath: visibleCopyPath }),
                        };

                        // Reached the tip of `oddPlay`: this move is our response to the final O-move.
                        if (nextExtIdx === oddPlay.length) {
                            return extMove;
                        }

                        // Still replaying history: verify against `oddPlay[nextExtIdx]`, record in `secondPlay`,
                        // then feed the external Opponent's next move `oddPlay[nextExtIdx + 1]` and advance.
                        const recordedP = oddPlay[nextExtIdx];
                        if (recordedP.node !== extCNode || recordedP.back_edge !== extBackEdge) {
                            throw new Error(`Composed play mismatch at index ${nextExtIdx}: expected C-move ${extCNode.path.join(".")} (back_edge ${extBackEdge}), got ${recordedP.node.path.join(".")} (back_edge ${recordedP.back_edge}).`);
                        }
                        const secondIdx = secondPlay.length;
                        secondPlay.push(resp);
                        secondIdxToExtIdx.set(secondIdx, nextExtIdx);
                        extIdxToSecondIdx.set(nextExtIdx, secondIdx);

                        turn = feedExternalOpponentMove(nextExtIdx + 1);
                        nextExtIdx += 2;
                        continue;
                    }

                    // 2d) Hidden move in B (from `second`): do not touch `oddPlay`.
                    //     Mirror into `first`'s B arena, translate its back_edge, append as P in `secondPlay`
                    //     and as O in `firstPlay`, and hand `turn` back to `first`.
                    const firstBNode = bMirror.get(resp.node);
                    if (!firstBNode) {
                        throw new Error(`Second strategy returned node ${resp.node.path.join(".")} outside both B and C.`);
                    }
                    if (resp.back_edge === undefined) {
                        throw new Error(`Second strategy returned B-move ${resp.node.path.join(".")} with no back_edge.`);
                    }
                    const firstBackEdge = secondIdxToFirstIdx.get(resp.back_edge);
                    if (firstBackEdge === undefined) {
                        throw new Error(`Second strategy returned B-move ${resp.node.path.join(".")} justifying non-B index ${resp.back_edge}.`);
                    }

                    const secondIdx = secondPlay.length;
                    const firstIdx = firstPlay.length;
                    secondPlay.push(resp);
                    firstPlay.push({ label: resp.label, node: firstBNode, back_edge: firstBackEdge });
                    firstIdxToSecondIdx.set(firstIdx, secondIdx);
                    secondIdxToFirstIdx.set(secondIdx, firstIdx);
                    turn = "first";
                }
            }
        },
    };
}

export type DecomposedComposedSequence = {
    interactionLength: number;
    firstSequence: Sequence;
    firstToInteractionIndices: number[];
    secondSequence: Sequence;
    secondToInteractionIndices: number[];
    resultToInteractionIndices: number[];
};

// Replays an even-length sequence of `composeStrategy(first, second)` through the parallel
// interaction across the hidden intermediate arena B, returning the matched `first` (A -> B)
// and `second` (B -> C) sequences after forwarding labels across B, together with
// the shared interaction-timeline step index for every move in `first`, `second`, and `composedSequence`.
export function decomposeComposedSequence(
    composedSequence: Sequence,
    first: Strategy,
    second: Strategy,
    composedStrategy: Strategy,
): DecomposedComposedSequence {
    if (composedSequence.length === 0) {
        return {
            interactionLength: 0,
            firstSequence: [],
            firstToInteractionIndices: [],
            secondSequence: [],
            secondToInteractionIndices: [],
            resultToInteractionIndices: [],
        };
    }
    if (composedSequence.length % 2 !== 0) {
        throw new Error(`Expected an even-length composed sequence, got length ${composedSequence.length}.`);
    }

    const toFirstA = mapSameArenas(composedStrategy.contextArena, first.contextArena);
    const fromFirstA = mapSameArenas(first.contextArena, composedStrategy.contextArena);
    const toSecondC = mapSameArenas(composedStrategy.resultArena, second.resultArena);
    const fromSecondC = mapSameArenas(second.resultArena, composedStrategy.resultArena);

    const bMirror = new Map<ArenaTree, ArenaTree>();
    mapCopycatNodes(first.resultArena, ["result"], second.contextArena, ["param"], bMirror, true);

    const firstPlay: Sequence = [{ label: composedSequence[0].label, node: first.contextArena }];
    const secondPlay: Sequence = [];

    const firstToInteractionIndices: number[] = [0];
    const secondToInteractionIndices: number[] = [];
    const resultToInteractionIndices: number[] = [0];

    const firstIdxToExtIdx = new Map<number, number>([[0, 0]]);
    const extIdxToFirstIdx = new Map<number, number>([[0, 0]]);
    const secondIdxToExtIdx = new Map<number, number>();
    const extIdxToSecondIdx = new Map<number, number>();
    const firstIdxToSecondIdx = new Map<number, number>();
    const secondIdxToFirstIdx = new Map<number, number>();

    let interactionStep = 1;
    let nextExtIdx = 1;
    let turn: "first" | "second" = "first";

    const feedExternalOpponentMove = (oExtIdx: number): "first" | "second" => {
        const oMove = composedSequence[oExtIdx];
        if (oMove.back_edge === undefined) {
            throw new Error(`Invalid composed sequence: opponent move at index ${oExtIdx} (${oMove.node.path.join(".")}) has no back_edge.`);
        }
        const step = interactionStep++;
        resultToInteractionIndices.push(step);

        const firstONode = toFirstA.get(oMove.node);
        if (firstONode) {
            const firstBackEdge = extIdxToFirstIdx.get(oMove.back_edge);
            if (firstBackEdge === undefined) {
                throw new Error(`Invalid composed sequence: A-move at index ${oExtIdx} justifies index ${oMove.back_edge} outside A.`);
            }
            const firstIdx = firstPlay.length;
            firstPlay.push({ label: oMove.label, node: firstONode, back_edge: firstBackEdge });
            firstToInteractionIndices.push(step);
            firstIdxToExtIdx.set(firstIdx, oExtIdx);
            extIdxToFirstIdx.set(oExtIdx, firstIdx);
            return "first";
        }
        const secondONode = toSecondC.get(oMove.node);
        if (secondONode) {
            const secondBackEdge = extIdxToSecondIdx.get(oMove.back_edge);
            if (secondBackEdge === undefined) {
                throw new Error(`Invalid composed sequence: C-move at index ${oExtIdx} justifies index ${oMove.back_edge} outside C.`);
            }
            const secondIdx = secondPlay.length;
            secondPlay.push({ label: oMove.label, node: secondONode, back_edge: secondBackEdge });
            secondToInteractionIndices.push(step);
            secondIdxToExtIdx.set(secondIdx, oExtIdx);
            extIdxToSecondIdx.set(oExtIdx, secondIdx);
            return "second";
        }
        throw new Error(`Invalid composed sequence: opponent move at index ${oExtIdx} (${oMove.node.path.join(".")}) belongs to neither A nor C.`);
    };

    while (true) {
        if (turn === "first") {
            const resp = first.respond(firstPlay);
            if (!resp) {
                throw new Error(`First strategy stopped responding while decomposing composed sequence before index ${nextExtIdx}.`);
            }

            const extANode = fromFirstA.get(resp.node);
            if (extANode) {
                const step = interactionStep++;
                const firstIdx = firstPlay.length;
                firstPlay.push(resp);
                firstToInteractionIndices.push(step);
                resultToInteractionIndices.push(step);
                firstIdxToExtIdx.set(firstIdx, nextExtIdx);
                extIdxToFirstIdx.set(nextExtIdx, firstIdx);

                if (nextExtIdx + 1 >= composedSequence.length) {
                    break;
                }
                turn = feedExternalOpponentMove(nextExtIdx + 1);
                nextExtIdx += 2;
                continue;
            }

            const secondBNode = bMirror.get(resp.node);
            if (!secondBNode) {
                throw new Error(`First strategy returned node ${resp.node.path.join(".")} outside both A and B.`);
            }
            let secondBackEdge: number | undefined;
            if (resp.node === first.resultArena) {
                secondBackEdge = undefined;
            } else {
                if (resp.back_edge === undefined) {
                    throw new Error(`First strategy returned non-initial B-move ${resp.node.path.join(".")} with no back_edge.`);
                }
                secondBackEdge = firstIdxToSecondIdx.get(resp.back_edge);
                if (secondBackEdge === undefined) {
                    throw new Error(`First strategy returned B-move ${resp.node.path.join(".")} justifying non-B index ${resp.back_edge}.`);
                }
            }

            const step = interactionStep++;
            const firstIdx = firstPlay.length;
            const secondIdx = secondPlay.length;
            firstPlay.push(resp);
            secondPlay.push({
                label: resp.label,
                node: secondBNode,
                ...(secondBackEdge === undefined ? {} : { back_edge: secondBackEdge }),
            });
            firstToInteractionIndices.push(step);
            secondToInteractionIndices.push(step);
            firstIdxToSecondIdx.set(firstIdx, secondIdx);
            secondIdxToFirstIdx.set(secondIdx, firstIdx);
            turn = "second";
        } else {
            const resp = second.respond(secondPlay);
            if (!resp) {
                throw new Error(`Second strategy stopped responding while decomposing composed sequence before index ${nextExtIdx}.`);
            }

            const extCNode = fromSecondC.get(resp.node);
            if (extCNode) {
                const step = interactionStep++;
                const secondIdx = secondPlay.length;
                secondPlay.push(resp);
                secondToInteractionIndices.push(step);
                resultToInteractionIndices.push(step);
                secondIdxToExtIdx.set(secondIdx, nextExtIdx);
                extIdxToSecondIdx.set(nextExtIdx, secondIdx);

                if (nextExtIdx + 1 >= composedSequence.length) {
                    break;
                }
                turn = feedExternalOpponentMove(nextExtIdx + 1);
                nextExtIdx += 2;
                continue;
            }

            const firstBNode = bMirror.get(resp.node);
            if (!firstBNode) {
                throw new Error(`Second strategy returned node ${resp.node.path.join(".")} outside both B and C.`);
            }
            if (resp.back_edge === undefined) {
                throw new Error(`Second strategy returned B-move ${resp.node.path.join(".")} with no back_edge.`);
            }
            const firstBackEdge = secondIdxToFirstIdx.get(resp.back_edge);
            if (firstBackEdge === undefined) {
                throw new Error(`Second strategy returned B-move ${resp.node.path.join(".")} justifying non-B index ${resp.back_edge}.`);
            }

            const step = interactionStep++;
            const secondIdx = secondPlay.length;
            const firstIdx = firstPlay.length;
            secondPlay.push(resp);
            firstPlay.push({ label: resp.label, node: firstBNode, back_edge: firstBackEdge });
            secondToInteractionIndices.push(step);
            firstToInteractionIndices.push(step);
            firstIdxToSecondIdx.set(firstIdx, secondIdx);
            secondIdxToFirstIdx.set(secondIdx, firstIdx);
            turn = "first";
        }
    }

    return {
        interactionLength: interactionStep,
        firstSequence: firstPlay,
        firstToInteractionIndices,
        secondSequence: secondPlay,
        secondToInteractionIndices,
        resultToInteractionIndices,
    };
}

function freshenLabel(label: Label): Label {
    switch (label.kind) {
        case "unit":
        case "literal":
            return label;
        case "natVar":
            return { kind: "natVar", index: newVar() };
        case "pair":
            return {
                kind: "pair",
                left: freshenLabel(label.left),
                right: freshenLabel(label.right),
            };
        case "add":
            return {
                kind: "add",
                left: freshenLabel(label.left),
                right: freshenLabel(label.right),
            };
        default:
            return assertNever(label);
    }
}

// Plays a strategy to generate an even-prefix-closed set of sequences.
export function strategyToSequences(strategy: Strategy): SequencesResult {
    const { contextArena, resultArena } = strategy;
    // Start with initial O-move from context arena.
    const initState = initLegalityState([{ label: contextArena.label, node: contextArena }]);
    if (!initState) {
        throw new Error("Invalid initial strategy sequence.");
    }

    const { sequences, add } = collectUniqueSequences();

    function explore(
        oddState: LegalityState,
        visitedOpponentQuestions: ReadonlySet<ArenaTree>,
        seenOpponentNodes: ReadonlySet<ArenaTree>,
    ): void {
        // Get strategy response to odd sequence (ending in O-move)
        const response = strategy.respond(oddState.sequence);
        if (!response) {
            return;
        }

        const evenState = tryAppendLegalMove(oddState, response);
        if (!evenState) {
            throw new Error(`Illegal proponent response for ${response.node.path.join(".")}.`);
        }

        // Add even sequence to collection;
        // in the end, we'll have an even-prefix-closed set of sequences.
        add(evenState.sequence);

        // Now we'll try all possible legal O-moves from the current sequence.
        const oView = evenState.oViewAt[evenState.sequence.length - 1];
        for (const parentIdx of oView) {
            // Go through every move in the O-view, choose a parent move, and add a move entailed by it.
            const parentMove = evenState.sequence[parentIdx];
            if (parentMove.node.op !== "proponent") {
                continue;
            }
            for (const child of parentMove.node.children ?? []) {
                if (child.op !== "opponent") {
                    continue;
                }
                // We cap Opponent questions to avoid producing infinite sequences.
                if (child.qa === "question" && visitedOpponentQuestions.has(child)) {
                    continue;
                }
                // Don't reuse an already-used opponent label with a previous varIndex!
                // TODO: update if conditionals are added.
                const label = seenOpponentNodes.has(child) ? freshenLabel(child.label) : child.label;
                const nextOddState = tryAppendLegalMove(evenState, {
                    label,
                    node: child,
                    back_edge: parentIdx,
                });
                if (!nextOddState) {
                    continue;
                }

                const nextVisitedQuestions = child.qa === "question"
                    ? new Set(visitedOpponentQuestions).add(child)
                    : visitedOpponentQuestions;
                const nextSeenNodes = seenOpponentNodes.has(child)
                    ? seenOpponentNodes
                    : new Set(seenOpponentNodes).add(child);
                explore(nextOddState, nextVisitedQuestions, nextSeenNodes);
            }
        }
    }

    explore(initState, new Set(), new Set([contextArena]));

    return {
        sequences,
        contextArena,
        resultArena,
    };
}

export function pairCopyPaths(copyPath1: CopyPath | undefined, copyPath2: CopyPath | undefined): CopyPath | undefined {
    if (copyPath1 === undefined) {
        return copyPath2 === undefined ? undefined : { right: copyPath2 };
    }
    return copyPath2 === undefined ? { left: copyPath1 } : { left: copyPath1, right: copyPath2 };
}

export function hasAnyNat(label: Label): boolean {
    return label.kind === "natVar" ||
        ((label.kind === "pair" || label.kind === "add") && (hasAnyNat(label.left) || hasAnyNat(label.right)));
}

export function projectLabel(label: Label, path: ArenaPath): Label {
    for (const component of path) {
        if (label.kind !== "pair" || (component !== "left" && component !== "right")) {
            throw new Error("Expected a pair label when projecting a context binding");
        }
        label = label[component];
    }
    return label;
}

export function startsWith(path: ArenaPath, prefix: ArenaPath): boolean {
    if (prefix.length > path.length) return false;
    for (let i = 0; i < prefix.length; i++) {
        if (path[i] !== prefix[i]) return false;
    }
    return true;
}

export function mapCopycatNodes(
    firstRoot: ArenaTree,
    firstPrefix: ArenaPath,
    secondRoot: ArenaTree,
    secondPrefix: ArenaPath,
    copycatNodes: Map<ArenaTree, ArenaTree>,
    includeExact: boolean,
): void {
    const collect = (root: ArenaTree, prefix: ArenaPath) => {
        const nodes = new Map<string, ArenaTree>();
        function visit(node: ArenaTree) {
            if (startsWith(node.path, prefix) && (includeExact || node.path.length > prefix.length)) {
                nodes.set(node.path.slice(prefix.length).join(","), node);
            }
            node.children?.forEach(visit);
        }
        visit(root);
        return nodes;
    };

    const firstNodes = collect(firstRoot, firstPrefix);
    const secondNodes = collect(secondRoot, secondPrefix);
    if (firstNodes.size !== secondNodes.size) {
        throw new Error("Mismatched arena subtrees when mapping copycat nodes.");
    }
    for (const [key, firstNode] of firstNodes) {
        const secondNode = secondNodes.get(key);
        if (!secondNode) {
            throw new Error(`No matching copycat arena node for ${firstNode.path.join(".")}.`);
        }
        copycatNodes.set(firstNode, secondNode);
        copycatNodes.set(secondNode, firstNode);
    }
}

export function allInterleavings(from: ArenaTree, to: ArenaTree): Sequence[] {
    const first = {
        label: from.label,
        node: from,
    };
    const fakeTo: ArenaTree = {
        label: unitLabel,
        children: [to],
        op: "opponent",
        qa: "question",
        path: []
    }
    return dedupeSequences(allInterleavingsWorker([from, fakeTo], [], [first]));
}

function allInterleavingsWorker(
    lastNodes: ArenaTree[],
    questionStack: number[],
    acc: Sequence, // Non-empty
): Sequence[] {
    const lastTurn = acc[acc.length - 1].node.op;
    const result = [];
    for (let i = 0; i < lastNodes.length; i++) {
        const lastNode = lastNodes[i];
        const lastIdx = acc.findIndex(seqNode => seqNode.node === lastNode);
        for (const child of lastNode.children ?? []) {
            if (child.op === lastTurn) { // Players alternate
                continue;
            }
            const newQuestionStack = [...questionStack];
            if (child.qa === "answer") {
                const qIdx = questionStack.indexOf(lastIdx);
                if (qIdx != -1) {
                    if (qIdx < questionStack.length - 1) {
                        continue; // Well-bracketing
                    }
                    newQuestionStack.pop();
                }
            }
            const newNode: SequenceNode = {
                label: child.label,
                node: child,
                back_edge: lastIdx === -1 ? undefined : lastIdx,
            };

            const newAcc = [...acc, newNode];
            if (child.qa === "question") {
                newQuestionStack.push(newAcc.length - 1);
            }

            const oldChildren = lastNode.children!;
            const newLastNodeChildren = oldChildren.filter(c => c !== child);
            let newLastNodes;
            if (newLastNodeChildren.length === 0) {
                newLastNodes = lastNodes.toSpliced(i, 1, child);
            } else {
                newLastNodes = [...lastNodes, child];
            }
            lastNodes[i].children = newLastNodeChildren;
            result.push(...allInterleavingsWorker(newLastNodes, newQuestionStack, newAcc));
            if (child.qa === "question") {
                newQuestionStack.pop();
            }
            lastNodes[i].children = oldChildren;
        }
    }
    if (result.length === 0) {
        for (const lastNode of lastNodes) {
            if (lastNode.children && lastNode.children.length > 0) {
                return []; // Non-maximal: we made a non-optimal choice earlier
            }
        }
        return [acc];
    }
    return result;
}

// === Strategy Trees ===

// A StrategyTree extends ArenaTree with per-occurrence play metadata so it can represent
// deaggregated concrete or copied moves, repeated arena subtrees, unplayed arena context, and back edges,
// while remaining directly compatible with D3 arena layout and background-region helpers.
export type StrategyTree = Omit<ArenaTree, "children"> & {
    children?: StrategyTree[];
    sequenceIndex?: number; // 0-based index in the maximal sequence; undefined for unplayed arena context
    backEdge?: number;      // Sequence index of the justifying move; undefined for roots & unplayed nodes
    copyPath?: CopyPath;    // Copycat source path from the sequence move, if any
    deaggregated?: true;    // True when a concrete or copied value was separated from an aggregate arena node
    // Maps each copied (non-free) natVar in `label` to the `sequenceIndex` of its original occurrence.
    boundVars?: ReadonlyMap<VarIndex, number>;
};

export type StrategySequenceTrees = {
    sequence: Sequence;
    fromArena: Arena;
    toArena: Arena;
    contextTrees: StrategyTree[];
    resultTrees: StrategyTree[];
};

function sameArenaPath(first: ArenaPath, second: ArenaPath): boolean {
    if (first.length !== second.length) return false;
    for (let i = 0; i < first.length; i++) {
        if (first[i] !== second[i]) return false;
    }
    return true;
}

// True iff `label` contains at least one free (non-copied) `natVar`.
function hasFreeNat(label: Label, boundVars: ReadonlyMap<VarIndex, number>): boolean {
    switch (label.kind) {
        case "unit":
        case "literal":
            return false;
        case "natVar":
            return !boundVars.has(label.index);
        case "pair":
        case "add":
            return hasFreeNat(label.left, boundVars) || hasFreeNat(label.right, boundVars);
        default:
            return assertNever(label);
    }
}

// True iff `playedLabel` selects a strictly more specific value than `arenaLabel` —
// either a concrete literal (`5`), a bound/copied variable (`n_0`), or a sum (`n_0 + 1`)
// where the arena has a free `Nat`.
function isMoreSpecific(
    playedLabel: Label,
    arenaLabel: Label,
    boundVars: ReadonlyMap<VarIndex, number>,
): boolean {
    if (arenaLabel.kind === "natVar") {
        return playedLabel.kind === "literal" ||
            playedLabel.kind === "add" ||
            (playedLabel.kind === "natVar" && boundVars.has(playedLabel.index));
    }
    if (playedLabel.kind === "pair" && arenaLabel.kind === "pair") {
        return isMoreSpecific(playedLabel.left, arenaLabel.left, boundVars) ||
            isMoreSpecific(playedLabel.right, arenaLabel.right, boundVars);
    }
    return false;
}

function collectLabelVars(label: Label, vars: Set<VarIndex>): void {
    switch (label.kind) {
        case "unit":
        case "literal":
            return;
        case "natVar":
            vars.add(label.index);
            return;
        case "pair":
        case "add":
            collectLabelVars(label.left, vars);
            collectLabelVars(label.right, vars);
            return;
        default:
            assertNever(label);
    }
}

// Ensures unplayed arena nodes never share a variable index with played moves or other unplayed nodes.
function freshenUnusedLabel(label: Label, usedVars: Set<VarIndex>): Label {
    switch (label.kind) {
        case "unit":
        case "literal":
            return label;
        case "natVar": {
            const index = usedVars.has(label.index) ? newVar() : label.index;
            usedVars.add(index);
            return index === label.index ? label : { kind: "natVar", index };
        }
        case "pair":
            return {
                kind: "pair",
                left: freshenUnusedLabel(label.left, usedVars),
                right: freshenUnusedLabel(label.right, usedVars),
            };
        case "add":
            return {
                kind: "add",
                left: freshenUnusedLabel(label.left, usedVars),
                right: freshenUnusedLabel(label.right, usedVars),
            };
        default:
            return assertNever(label);
    }
}

function cloneUnplayedSubtree(arenaNode: ArenaTree, usedVars: Set<VarIndex>): StrategyTree {
    const label = freshenUnusedLabel(arenaNode.label, usedVars);
    const children = arenaNode.children?.map(child => cloneUnplayedSubtree(child, usedVars));
    return {
        ...arenaNode,
        label,
        aggregate: hasAnyNat(label) ? true : undefined,
        ...(children === undefined ? {} : { children }),
    };
}

function countPlayedNodes(trees: readonly StrategyTree[]): number {
    let count = 0;
    const visit = (node: StrategyTree) => {
        if (node.sequenceIndex !== undefined) count++;
        node.children?.forEach(visit);
    };
    trees.forEach(visit);
    return count;
}

// Builds context and result StrategyTree forests for a single sequence:
// - Aggregate vs. copied variables: only the first chronological occurrence of a `natVar` is free
//   (aggregate); subsequent occurrences copying it are bound (non-aggregate) and recorded in `boundVars`.
// - Deaggregation: when a played move specializes an aggregate `Nat` slot (with a literal or a copied
//   variable), it is separated from an unplayed aggregate remainder node `n`.
// - Repetition: when a sequence plays the same arena node multiple times under the same justifier
//   (e.g., calling a function twice), each occurrence gets its own subtree instance.
// - Unplayed context: arena branches not visited in the sequence remain as unplayed nodes.
export function sequenceToStrategyTrees(
    sequence: Sequence,
    contextArena: ArenaTree,
    resultArena: ArenaTree,
): { sequence: Sequence; contextTrees: StrategyTree[]; resultTrees: StrategyTree[] } {
    const usedVars = new Set<VarIndex>();
    const varBinder = new Map<VarIndex, number>();
    const boundVarsByMove: Map<VarIndex, number>[] = sequence.map((move, moveIndex) => {
        const moveVars = new Set<VarIndex>();
        collectLabelVars(move.label, moveVars);
        const bound = new Map<VarIndex, number>();
        for (const index of moveVars) {
            usedVars.add(index);
            const binder = varBinder.get(index);
            if (binder !== undefined) {
                bound.set(index, binder);
            } else {
                varBinder.set(index, moveIndex);
            }
        }
        return bound;
    });

    const matchesArenaNode = (move: SequenceNode, arenaNode: ArenaTree): boolean =>
        move.node === arenaNode || sameArenaPath(move.node.path, arenaNode.path);

    const buildPlayedNode = (moveIndex: number, arenaNode: ArenaTree): StrategyTree => {
        const move = sequence[moveIndex];
        const boundVars = boundVarsByMove[moveIndex];
        const deaggregated = isMoreSpecific(move.label, arenaNode.label, boundVars) ? true : undefined;
        const aggregate = hasFreeNat(move.label, boundVars) ? true : undefined;

        const children: StrategyTree[] = [];
        for (const arenaChild of arenaNode.children ?? []) {
            const matchingIndices: number[] = [];
            for (let i = moveIndex + 1; i < sequence.length; i++) {
                const candidate = sequence[i];
                if (candidate.back_edge === moveIndex && matchesArenaNode(candidate, arenaChild)) {
                    matchingIndices.push(i);
                }
            }

            if (matchingIndices.length === 0) {
                children.push(cloneUnplayedSubtree(arenaChild, usedVars));
            } else {
                for (const childIdx of matchingIndices) {
                    children.push(buildPlayedNode(childIdx, arenaChild));
                    if (isMoreSpecific(sequence[childIdx].label, arenaChild.label, boundVarsByMove[childIdx])) {
                        children.push(cloneUnplayedSubtree(arenaChild, usedVars));
                    }
                }
            }
        }

        return {
            ...arenaNode,
            label: move.label,
            aggregate,
            sequenceIndex: moveIndex,
            ...(move.back_edge === undefined ? {} : { backEdge: move.back_edge }),
            ...(move.copyPath === undefined ? {} : { copyPath: move.copyPath }),
            ...(deaggregated ? { deaggregated } : {}),
            ...(boundVars.size > 0 ? { boundVars } : {}),
            ...(children.length === 0 ? {} : { children }),
        };
    };

    const buildRootForest = (rootArena: ArenaTree): StrategyTree[] => {
        const rootIndices: number[] = [];
        for (let i = 0; i < sequence.length; i++) {
            const candidate = sequence[i];
            if (candidate.back_edge === undefined && matchesArenaNode(candidate, rootArena)) {
                rootIndices.push(i);
            }
        }
        if (rootIndices.length === 0) {
            return [cloneUnplayedSubtree(rootArena, usedVars)];
        }
        const trees: StrategyTree[] = [];
        for (const rootIdx of rootIndices) {
            trees.push(buildPlayedNode(rootIdx, rootArena));
            if (isMoreSpecific(sequence[rootIdx].label, rootArena.label, boundVarsByMove[rootIdx])) {
                trees.push(cloneUnplayedSubtree(rootArena, usedVars));
            }
        }
        return trees;
    };

    const contextTrees = buildRootForest(contextArena);
    const resultTrees = buildRootForest(resultArena);
    const placedCount = countPlayedNodes(contextTrees) + countPlayedNodes(resultTrees);
    if (placedCount !== sequence.length) {
        throw new Error(`Expected ${sequence.length} played moves in strategy trees, but placed ${placedCount}.`);
    }

    return { sequence, contextTrees, resultTrees };
}

export function strategyTreesFromSequences(
    result: SequencesResult,
    fromArena: Arena,
    toArena: Arena,
): StrategySequenceTrees[] {
    return maximalSequences(result.sequences).map(sequence => ({
        ...sequenceToStrategyTrees(sequence, result.contextArena, result.resultArena),
        fromArena,
        toArena,
    }));
}

export function strategyTreesFromTerm(typedTerm: TypedTerm): StrategySequenceTrees[] {
    const { from, to } = getArenas(typedTerm);
    return strategyTreesFromSequences(sequencesFromTerm(typedTerm), from, to);
}

export function strategyTreesFromEval(argumentType: Type, resultType: Type): StrategySequenceTrees[] {
    const { from, to } = evalArenas(argumentType, resultType);
    return strategyTreesFromSequences(evalSequencesFromTypes(argumentType, resultType), from, to);
}

// === Strategy Vis ===

type StrategyLayoutNode = StrategyTree & { spacer?: true };

const emptyStrategyTree: StrategyLayoutNode = {
    label: unitLabel,
    spacer: true,
    path: [],
    qa: "answer",
    op: "proponent",
};

type PositionedSequenceNode = Pick<SequenceNode, "label" | "back_edge"> &
    Pick<ArenaTree, "qa" | "op"> & { x: number; y: number };

export type PositionedStrategyNode = {
    x: number;
    y: number;
    side: "context" | "result";
    data: StrategyTree;
};

export type PositionedStrategyRegion = {
    path: ArenaPath;
    x: number;
    y: number;
    width: number;
    height: number;
};

export type RoutedStrategyEdge = RoutedEdgeGeometry & {
    source: PositionedStrategyNode;
    target: PositionedStrategyNode;
    kind: "back" | "forward";
};

export type StrategyPanelRowAlignment = {
    // Target panel-relative `y` coordinate for each played move `sequenceIndex` (0 .. sequence.length - 1).
    playedNodeYs: readonly number[];
    // Shared panel-relative row `y` coordinates from the aligned reference panel, for consistent row dividers.
    sharedRowYs?: readonly number[];
};

export type StrategyPanelLayout = {
    nodes: PositionedStrategyNode[];
    regions: PositionedStrategyRegion[];
    headerTokens: HeaderToken[];
    rowDividerYs: number[];
    edges: RoutedStrategyEdge[];
    backEdges: RoutedStrategyEdge[];
    unplayedEdges: RoutedStrategyEdge[];
    minX: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
};

function strategyNodeRadius(node: StrategyTree): number {
    return node.sequenceIndex === undefined ? visConfig.unplayedNodeRadius : visConfig.nodeRadius;
}

function strategyInnerRadius(node: StrategyTree): number {
    return node.sequenceIndex === undefined ? visConfig.unplayedInnerRadius : visConfig.innerRadius;
}

function strategyRegionPadding(node: StrategyTree): number {
    const padMargin = visConfig.regionPadding - visConfig.nodeRadius;
    return strategyNodeRadius(node) + padMargin;
}

function strategyRegionHalfWidth(node: StrategyTree): number {
    return strategyRegionPadding(node) + visConfig.regionBottomOutset;
}

function routeStrategyEdge(
    source: PositionedStrategyNode,
    target: PositionedStrategyNode,
    kind: "back" | "forward",
    obstacles: readonly PositionedStrategyNode[],
): RoutedStrategyEdge {
    return {
        source,
        target,
        kind,
        ...routeGraphEdge(source, target, obstacles, strategyNodeRadius),
    };
}

// Computes 2D coordinates for a single sequence's context and result strategy trees:
// - Horizontal (`x`) positions align directly under each component of the arena syntax header
//   (`from → to`), with deaggregated played/unplayed pairs grouped together inside their arena column
//   and function `*` moves centered under their `⇒` operator.
// - Vertical (`y`) positions encode the linear sequence order: each played move `i` sits at least
//   `orderStep` below move `i - 1` (strictly one played node per row), clear of its parent and any
//   overlapping node/region above it.
// - Unplayed nodes align beside their paired played sibling (or `nodeSizeY` below their parent) and
//   retain forward arena edges.
export function layoutStrategySequenceTrees(
    entry: StrategySequenceTrees,
    paths: ArenaPathIndex,
    rowAlignment?: StrategyPanelRowAlignment,
): StrategyPanelLayout {
    const {
        regionPadding,
        regionTopPeak,
        regionBottomOutset,
        regionMinGap,
        nodeSizeY,
        orderStep,
        treeGap,
        unplayedPairGap,
    } = visConfig;
    const horizPad = regionPadding + regionBottomOutset;

    const buildHierarchy = (roots: readonly StrategyTree[]) => {
        const rootInput: StrategyLayoutNode = roots.length === 1
            ? roots[0]
            : { ...emptyStrategyTree, children: [...roots] };
        const hierarchy = d3.hierarchy<StrategyLayoutNode>(rootInput, node => node.children ?? []);
        const laidOut = d3.tree<StrategyLayoutNode>()(hierarchy);
        const layoutNodes = laidOut.descendants();
        const realNodes = layoutNodes.filter(node => !node.data.spacer);
        return { laidOut, layoutNodes, realNodes };
    };

    const ctx = buildHierarchy(entry.contextTrees);
    const res = buildHierarchy(entry.resultTrees);

    const hasRegion = (path: ArenaPath): boolean =>
        getArenaColorStops(path, paths).some(stop => stop.color !== "transparent");
    const horizHalf = (node: StrategyTree): number =>
        hasRegion(node.path) ? strategyRegionHalfWidth(node) : strategyNodeRadius(node);
    const topExtent = (node: StrategyTree): number =>
        hasRegion(node.path) ? strategyRegionPadding(node) + regionTopPeak : strategyNodeRadius(node);
    const bottomExtent = (node: StrategyTree): number =>
        hasRegion(node.path) ? strategyRegionPadding(node) + 1 : strategyNodeRadius(node);

    // 1) Identify same-row groups: pair deaggregated played nodes with their unplayed remainders,
    //    and recursively pair played children with the corresponding unplayed children of remainders.
    type LayoutNode = d3.HierarchyPointNode<StrategyLayoutNode>;
    const groupLeader = new Map<LayoutNode, LayoutNode>();
    const groupMembers = new Map<LayoutNode, LayoutNode[]>();
    for (const node of [...ctx.realNodes, ...res.realNodes]) {
        groupLeader.set(node, node);
        groupMembers.set(node, [node]);
    }

    const mergeIntoGroup = (target: LayoutNode, member: LayoutNode) => {
        const leader = groupLeader.get(target)!;
        const oldLeader = groupLeader.get(member)!;
        if (leader === oldLeader) return;
        const oldMembers = groupMembers.get(oldLeader)!;
        const targetMembers = groupMembers.get(leader)!;
        for (const item of oldMembers) {
            groupLeader.set(item, leader);
            targetMembers.push(item);
        }
        groupMembers.delete(oldLeader);
    };

    const pairSubtrees = (playedParent: LayoutNode, unplayedParent: LayoutNode) => {
        const playedKids = (playedParent.children ?? []).filter(c => !c.data.spacer && c.data.sequenceIndex !== undefined);
        const unplayedKids = (unplayedParent.children ?? []).filter(c => !c.data.spacer && c.data.sequenceIndex === undefined);
        const pairedPlayed = new Set<LayoutNode>();
        for (const uc of unplayedKids) {
            const pc = playedKids.find(candidate => !pairedPlayed.has(candidate) && sameArenaPath(candidate.data.path, uc.data.path));
            if (pc) {
                pairedPlayed.add(pc);
                mergeIntoGroup(pc, uc);
                pairSubtrees(pc, uc);
            }
        }
    };

    for (const forestNodes of [ctx.layoutNodes, res.layoutNodes]) {
        for (const node of forestNodes) {
            const kids = (node.children ?? []).filter(c => !c.data.spacer);
            for (let i = 0; i < kids.length - 1; i++) {
                const curr = kids[i];
                const next = kids[i + 1];
                if (
                    curr.data.sequenceIndex !== undefined &&
                    next.data.sequenceIndex === undefined &&
                    sameArenaPath(curr.data.path, next.data.path)
                ) {
                    mergeIntoGroup(curr, next);
                    pairSubtrees(curr, next);
                }
            }
        }
    }

    // Index row-groups by arena path key (preserving pre-order).
    const groupsByPath = new Map<string, LayoutNode[][]>();
    for (const members of groupMembers.values()) {
        const key = members[0].data.path.join("/");
        const list = groupsByPath.get(key);
        if (list) {
            list.push(members);
        } else {
            groupsByPath.set(key, [members]);
        }
    }

    const measureRowGroup = (members: readonly LayoutNode[]) => {
        const rel: number[] = [0];
        for (let i = 1; i < members.length; i++) {
            rel.push(rel[i - 1] + strategyNodeRadius(members[i - 1].data) + strategyNodeRadius(members[i].data) + unplayedPairGap);
        }
        const leftExtent = -horizHalf(members[0].data);
        const rightExtent = rel[rel.length - 1] + horizHalf(members[members.length - 1].data);
        return {
            rel,
            width: rightExtent - leftExtent,
            centerOffset: (leftExtent + rightExtent) / 2,
        };
    };

    const placeRowGroupsAt = (groups: readonly LayoutNode[][], cx: number): { nodes: LayoutNode[]; maxWidth: number } => {
        const positioned: LayoutNode[] = [];
        let maxWidth = 0;
        for (const members of groups) {
            const { rel, width, centerOffset } = measureRowGroup(members);
            maxWidth = Math.max(maxWidth, width);
            for (let i = 0; i < members.length; i++) {
                members[i].x = cx + rel[i] - centerOffset;
                positioned.push(members[i]);
            }
        }
        return { nodes: positioned, maxWidth };
    };

    // 2) Recursively lay out the arena syntax header tokens and node x-positions so every arena
    //    component aligns directly above the column of nodes belonging to it.
    const placeColumn = (columnPaths: readonly ArenaPath[], cx: number) => {
        const columnGroups: LayoutNode[][] = [];
        for (const colPath of columnPaths) {
            const groups = groupsByPath.get(colPath.join("/"));
            if (groups) columnGroups.push(...groups);
        }
        return placeRowGroupsAt(columnGroups, cx);
    };
    const shiftNodeX = (node: LayoutNode, dx: number) => { node.x += dx; };

    const fromBlock = layoutArenaColumns(entry.fromArena, ["param"], paths, placeColumn, shiftNodeX);
    const toBlock = layoutArenaColumns(entry.toArena, ["result"], paths, placeColumn, shiftNodeX);

    const toArrowW = estimateHeaderTokenWidth("\u2192", false);
    const toShift = Math.max(
        fromBlock.nodeMaxX + treeGap - toBlock.nodeMinX,
        fromBlock.textMaxX + toArrowW + 20 - toBlock.textMinX,
    );
    shiftArenaBlock(toBlock, toShift, shiftNodeX);

    const arrowMidX = (fromBlock.nodeMaxX + toBlock.nodeMinX) / 2;
    const arrowMinX = fromBlock.textMaxX + toArrowW / 2 + 10;
    const arrowMaxX = toBlock.textMinX - toArrowW / 2 - 10;
    const arrowX = arrowMinX <= arrowMaxX
        ? Math.max(arrowMinX, Math.min(arrowMaxX, arrowMidX))
        : (arrowMinX + arrowMaxX) / 2;

    const headerTokens: HeaderToken[] = [
        ...fromBlock.tokens,
        { text: "\u2192", x: arrowX, width: toArrowW },
        ...toBlock.tokens,
    ];

    // Normalize panel x so the left edge of all nodes/header starts at 0.
    const initialMinX = Math.min(
        fromBlock.nodeMinX,
        toBlock.nodeMinX,
        fromBlock.textMinX,
        toBlock.textMinX,
    );
    for (const token of headerTokens) token.x -= initialMinX;
    for (const node of [...ctx.realNodes, ...res.realNodes]) node.x -= initialMinX;

    // 3) Assign vertical coordinates encoding linear sequence order using finalized x positions.
    const playedBySeqIdx = new Map<number, LayoutNode>();
    for (const node of [...ctx.realNodes, ...res.realNodes]) {
        if (node.data.sequenceIndex !== undefined) {
            playedBySeqIdx.set(node.data.sequenceIndex, node);
        }
    }

    const placedNodes: LayoutNode[] = [];
    const overlapsHorizontally = (a: LayoutNode, b: LayoutNode): boolean =>
        Math.abs(a.x - b.x) < horizHalf(a.data) + horizHalf(b.data) + regionMinGap - 0.5;
    const minVerticalSep = (upper: StrategyTree, lower: StrategyTree): number =>
        bottomExtent(upper) + topExtent(lower) + regionMinGap;

    // 3a) Place played moves in sequence order (0 .. n - 1):
    //     strictly one played node per row with zero vertical overlap (nodes or regions),
    //     clear of its justifying parent and any earlier node/region overlapping horizontally.
    for (let seqIdx = 0; seqIdx < entry.sequence.length; seqIdx++) {
        const node = playedBySeqIdx.get(seqIdx);
        if (!node) continue;

        let y = 0;
        if (seqIdx > 0) {
            const prevPlayed = playedBySeqIdx.get(seqIdx - 1)!;
            y = prevPlayed.y + Math.max(orderStep, minVerticalSep(prevPlayed.data, node.data));
        }

        if (node.parent && !node.parent.data.spacer) {
            y = Math.max(y, node.parent.y + nodeSizeY);
        }

        const members = groupMembers.get(node) ?? [node];
        for (const member of members) {
            for (const prev of placedNodes) {
                if (overlapsHorizontally(prev, member)) {
                    y = Math.max(y, prev.y + Math.max(nodeSizeY, minVerticalSep(prev.data, member.data)));
                }
            }
        }

        const targetY = rowAlignment?.playedNodeYs[seqIdx];
        if (targetY !== undefined) {
            y = Math.max(y, targetY);
        }

        node.y = y;
        placedNodes.push(node);
    }

    // 3b) Place unplayed nodes top-down: paired unplayed nodes share their played partner's row;
    //     unpaired unplayed nodes sit `nodeSizeY` below their parent, clear of any other-row node.
    const placeUnplayed = (forestNodes: readonly LayoutNode[]) => {
        const lastPlayedY = entry.sequence.length > 0
            ? (playedBySeqIdx.get(entry.sequence.length - 1)?.y ?? 0)
            : 0;

        for (const node of forestNodes) {
            if (node.data.spacer || node.data.sequenceIndex !== undefined) {
                continue;
            }
            const leader = groupLeader.get(node)!;
            if (leader !== node && leader.data.sequenceIndex !== undefined) {
                node.y = leader.y;
                placedNodes.push(node);
                continue;
            }

            let candidateY = (!node.parent || node.parent.data.spacer)
                ? lastPlayedY + orderStep
                : node.parent.y + nodeSizeY;

            while (
                placedNodes.some(other => {
                    const sharesGroup = groupLeader.get(other) === leader;
                    if (sharesGroup || !overlapsHorizontally(other, node)) {
                        return false;
                    }
                    const requiredSep = other.y <= candidateY
                        ? minVerticalSep(other.data, node.data)
                        : minVerticalSep(node.data, other.data);
                    return Math.abs(other.y - candidateY) < requiredSep - 0.5;
                })
            ) {
                candidateY += nodeSizeY;
            }

            node.y = candidateY;
            placedNodes.push(node);
        }
    };

    placeUnplayed(ctx.layoutNodes);
    placeUnplayed(res.layoutNodes);

    // 4) Compute arena background regions from finalized (x, y) positions using each node's radius-based padding.
    const regions: PositionedStrategyRegion[] = [
        ...getArenaBackgroundRegions(ctx.layoutNodes, strategyRegionPadding, paths),
        ...getArenaBackgroundRegions(res.layoutNodes, strategyRegionPadding, paths),
    ];

    const nodes: PositionedStrategyNode[] = [];
    const nodeMap = new Map<LayoutNode, PositionedStrategyNode>();
    for (const [side, realNodes] of [["context", ctx.realNodes], ["result", res.realNodes]] as const) {
        for (const node of realNodes) {
            const positioned: PositionedStrategyNode = { x: node.x, y: node.y, side, data: node.data };
            nodeMap.set(node, positioned);
            nodes.push(positioned);
        }
    }

    // 5) Route all tree edges as forward edges (parent -> child):
    //    - Played child (has `backEdge`): displayed as a forward justification edge at full opacity.
    //    - Unplayed child: displayed as a forward arena edge at reduced opacity.
    const edges: RoutedStrategyEdge[] = [];
    for (const laidOut of [ctx.laidOut, res.laidOut]) {
        for (const link of laidOut.links()) {
            if (link.source.data.spacer || link.target.data.spacer) {
                continue;
            }
            const parentNode = nodeMap.get(link.source);
            const childNode = nodeMap.get(link.target);
            if (!parentNode || !childNode) continue;
            const obstacles = nodes.filter(other => other !== parentNode && other !== childNode);
            if (link.target.data.backEdge !== undefined) {
                edges.push(routeStrategyEdge(parentNode, childNode, "back", obstacles));
            } else {
                edges.push(routeStrategyEdge(parentNode, childNode, "forward", obstacles));
            }
        }
    }

    const backEdges = edges.filter(edge => edge.kind === "back");
    const unplayedEdges = edges.filter(edge => edge.kind === "forward");

    const edgePad = 12;
    const minX = Math.min(
        d3.min(nodes, node => node.x - horizHalf(node.data)) ?? 0,
        d3.min(headerTokens, token => token.x - token.width / 2) ?? Infinity,
        d3.min(edges, edge => edge.minX - edgePad) ?? Infinity,
    );
    const maxX = Math.max(
        d3.max(nodes, node => node.x + horizHalf(node.data)) ?? horizPad * 2,
        d3.max(headerTokens, token => token.x + token.width / 2) ?? -Infinity,
        d3.max(edges, edge => edge.maxX + edgePad) ?? -Infinity,
    );
    const maxY = d3.max(nodes, node => node.y + bottomExtent(node.data)) ?? regionPadding;

    // Place a horizontal separator centered in the gap between every pair of consecutive rows.
    const localRowYs = [...new Set(nodes.map(node => node.y))];
    const maxLocalRowY = localRowYs.length > 0 ? Math.max(...localRowYs) : 0;
    const rowYs = rowAlignment?.sharedRowYs
        ? [...new Set([
            ...localRowYs,
            ...rowAlignment.sharedRowYs.filter(y => y <= maxLocalRowY + 0.5),
        ])].sort((a, b) => a - b)
        : localRowYs.sort((a, b) => a - b);
    const rowDividerYs: number[] = [];
    for (let i = 0; i < rowYs.length - 1; i++) {
        rowDividerYs.push((rowYs[i] + rowYs[i + 1] + 1 - regionTopPeak) / 2);
    }

    return {
        nodes,
        regions,
        headerTokens,
        rowDividerYs,
        edges,
        backEdges,
        unplayedEdges,
        minX,
        maxX,
        maxY,
        width: Math.max(horizPad * 2, maxX - minX),
        height: maxY + regionPadding + regionTopPeak,
    };
}

export type PositionedHeaderToken = HeaderToken & { y: number };

export type StrategyRowDivider = {
    x1: number;
    x2: number;
    y: number;
};

export type StackedStrategyPanel = {
    headerY: number;
    topY: number;
    bottomY: number;
    headerTokens: PositionedHeaderToken[];
    rowDividers: StrategyRowDivider[];
    nodes: PositionedStrategyNode[];
    regions: PositionedStrategyRegion[];
};

export type StrategyLayout = {
    panels: StackedStrategyPanel[];
    nodes: PositionedStrategyNode[];
    regions: PositionedStrategyRegion[];
    headerTokens: PositionedHeaderToken[];
    typeColon?: { x: number; y: number };
    arenaSyntaxTitleY?: number;
    strategySequencesTitleY?: number;
    rowDividers: StrategyRowDivider[];
    backEdges: RoutedStrategyEdge[];
    unplayedEdges: RoutedStrategyEdge[];
    width: number;
    height: number;
};

// Stacks maximal strategy sequence panels vertically, using each sequence's arena syntax header
// to introduce and separate it from the previous sequence.
export function layoutStrategyTrees(
    sequenceTrees: readonly StrategySequenceTrees[],
    paths: ArenaPathIndex,
    showLegend = true,
    panelTopYs?: readonly number[],
    graphRowOffset = 0,
    panelRowAlignments?: readonly StrategyPanelRowAlignment[],
): StrategyLayout {
    const {
        regionPadding,
        regionTopPeak,
        orderStep,
        margin,
        sequenceGap,
        headerBoxHeight,
        headerGap,
        sectionTitleFontSize,
        legendHeight,
    } = visConfig;
    const legendWidth = 320;
    const colonHeight = 20;
    const titleHeight = sectionTitleFontSize + 2;
    const colonToTitleGap = 2;
    const titleBottomGap = 4;
    const sectionGap = 8;
    const graphTitleGap = 6;
    const graphOffsetY = graphRowOffset * orderStep;

    const rawPanels = sequenceTrees.map((entry, idx) =>
        layoutStrategySequenceTrees(entry, paths, panelRowAlignments?.[idx]),
    );
    const sharedMinX = rawPanels.length > 0 ? Math.min(...rawPanels.map(panel => panel.minX)) : 0;
    const dx = margin - sharedMinX;

    const panels: StackedStrategyPanel[] = [];
    const nodes: PositionedStrategyNode[] = [];
    const regions: PositionedStrategyRegion[] = [];
    const headerTokens: PositionedHeaderToken[] = [];
    const rowDividers: StrategyRowDivider[] = [];
    const backEdges: RoutedStrategyEdge[] = [];
    const unplayedEdges: RoutedStrategyEdge[] = [];

    const hasHeader = rawPanels.length > 0 && rawPanels[0].headerTokens.length > 0;
    const colonY = colonHeight / 2;
    const arenaSyntaxTitleTop = colonHeight + colonToTitleGap;
    const arenaSyntaxTitleY = hasHeader ? arenaSyntaxTitleTop + titleHeight / 2 : undefined;
    let strategySequencesTitleY: number | undefined;
    let cursorY: number = hasHeader ? arenaSyntaxTitleTop + titleHeight + titleBottomGap : margin;
    let maxRight = 0;

    for (let i = 0; i < rawPanels.length; i++) {
        if (i > 0) {
            cursorY += sequenceGap;
        }
        if (panelTopYs && panelTopYs[i] !== undefined) {
            cursorY = Math.max(cursorY, panelTopYs[i]);
        }
        const panel = rawPanels[i];
        const headerY = cursorY + headerBoxHeight / 2;
        let topOffset: number;
        if (i === 0 && hasHeader) {
            const seqTitleTop = cursorY + headerBoxHeight + sectionGap;
            strategySequencesTitleY = seqTitleTop + titleHeight / 2;
            topOffset = seqTitleTop + titleHeight + graphTitleGap + regionPadding + regionTopPeak + graphOffsetY;
        } else {
            topOffset = cursorY + headerBoxHeight + headerGap + regionPadding + regionTopPeak + graphOffsetY;
        }

        const panelHeaderTokens: PositionedHeaderToken[] = panel.headerTokens.map(token => ({
            ...token,
            x: token.x + dx,
            y: headerY,
        }));
        headerTokens.push(...panelHeaderTokens);

        const panelRowDividers: StrategyRowDivider[] = panel.rowDividerYs.map(y => ({
            x1: panel.minX + dx,
            x2: panel.maxX + dx,
            y: y + topOffset,
        }));
        rowDividers.push(...panelRowDividers);

        const shiftedNodes = new Map<PositionedStrategyNode, PositionedStrategyNode>();
        const panelNodes: PositionedStrategyNode[] = [];
        for (const node of panel.nodes) {
            const shifted: PositionedStrategyNode = {
                ...node,
                x: node.x + dx,
                y: node.y + topOffset,
            };
            shiftedNodes.set(node, shifted);
            panelNodes.push(shifted);
            nodes.push(shifted);
        }

        const panelRegions: PositionedStrategyRegion[] = [];
        for (const region of panel.regions) {
            const shifted: PositionedStrategyRegion = {
                ...region,
                x: region.x + dx,
                y: region.y + topOffset,
            };
            panelRegions.push(shifted);
            regions.push(shifted);
        }

        for (const edge of panel.edges) {
            const shiftedPoints: EdgePoint[] = edge.points.map(([x, y]) => [x + dx, y + topOffset]);
            const shiftedEdge: RoutedStrategyEdge = {
                ...edge,
                source: shiftedNodes.get(edge.source)!,
                target: shiftedNodes.get(edge.target)!,
                points: shiftedPoints,
                d: arenaEdgeLine(shiftedPoints) ?? "",
                minX: edge.minX + dx,
                maxX: edge.maxX + dx,
            };
            if (edge.kind === "back") {
                backEdges.push(shiftedEdge);
            } else {
                unplayedEdges.push(shiftedEdge);
            }
        }

        const bottomY = topOffset + panel.maxY;
        panels.push({
            headerY,
            topY: cursorY,
            bottomY,
            headerTokens: panelHeaderTokens,
            rowDividers: panelRowDividers,
            nodes: panelNodes,
            regions: panelRegions,
        });

        cursorY = bottomY;
        maxRight = Math.max(maxRight, panel.maxX + dx);
    }

    let typeColon: { x: number; y: number } | undefined;
    if (hasHeader) {
        const firstTokens = panels[0].headerTokens;
        const headerMinX = Math.min(...firstTokens.map(token => token.x - token.width / 2));
        const headerMaxX = Math.max(...firstTokens.map(token => token.x + token.width / 2));
        typeColon = { x: (headerMinX + headerMaxX) / 2, y: colonY };
    }

    const width = Math.max(showLegend ? legendWidth + margin * 2 : margin * 2, maxRight + margin);
    const height = Math.max(160, cursorY + margin) + (showLegend ? legendHeight : 0);

    return {
        panels,
        nodes,
        regions,
        headerTokens,
        ...(typeColon ? { typeColon } : {}),
        ...(arenaSyntaxTitleY === undefined ? {} : { arenaSyntaxTitleY }),
        ...(strategySequencesTitleY === undefined ? {} : { strategySequencesTitleY }),
        rowDividers,
        backEdges,
        unplayedEdges,
        width,
        height,
    };
}

export function computeAlignedPanelTopYs(layouts: readonly StrategyLayout[]): number[] {
    const maxPanels = layouts.reduce((max, layout) => Math.max(max, layout.panels.length), 0);
    if (maxPanels === 0) return [];

    const topYs: number[] = [];
    for (let i = 0; i < maxPanels; i++) {
        if (i === 0) {
            let firstTop = 0;
            for (const layout of layouts) {
                const panel = layout.panels[0];
                if (panel) firstTop = Math.max(firstTop, panel.topY);
            }
            topYs.push(firstTop);
        } else {
            let prevMaxHeight = 0;
            for (const layout of layouts) {
                const prevPanel = layout.panels[i - 1];
                if (prevPanel) {
                    prevMaxHeight = Math.max(prevMaxHeight, prevPanel.bottomY - prevPanel.topY);
                }
            }
            topYs.push(topYs[i - 1] + prevMaxHeight + visConfig.sequenceGap);
        }
    }
    return topYs;
}

let nextStrategyVisualizationId = 1;

export function visStrategy(
    typedTerm: TypedTerm,
    paths?: ArenaPathIndex,
    panelTopYs?: readonly number[],
) {
    const [from, to] = arenaStrings(typedTerm);
    const resolvedPaths = paths ?? indexArenaStringPaths([...from, ...to]);
    const sequenceTrees = strategyTreesFromTerm(typedTerm);
    return visStrategyTrees(sequenceTrees, resolvedPaths, "Strategy sequences", true, panelTopYs);
}

export function visEvalStrategy(argumentType: Type, resultType: Type, paths?: ArenaPathIndex) {
    const [from, to] = evalArenaStrings(argumentType, resultType);
    const resolvedPaths = paths ?? indexArenaStringPaths([...from, ...to]);
    const sequenceTrees = strategyTreesFromEval(argumentType, resultType);
    return visStrategyTrees(sequenceTrees, resolvedPaths, "Eval strategy sequences");
}

export function visStrategyTrees(
    sequenceTrees: readonly StrategySequenceTrees[],
    paths: ArenaPathIndex,
    ariaLabel = "Strategy sequences",
    showLegend = true,
    panelTopYs?: readonly number[],
    graphRowOffset = 0,
    panelRowAlignments?: readonly StrategyPanelRowAlignment[],
) {
    const {
        fontSize,
        unplayedFontSize,
        headerFontSize,
        sectionTitleFontSize,
        margin,
        edgeStrokeWidth,
        nodeStrokeWidth,
        rowDividerStrokeWidth,
        rowDividerDashArray,
        rowDividerOpacity,
        arrowMarkerSize,
        legendHeight,
        legendFontSize,
        unplayedOpacity,
        playerColors,
    } = visConfig;
    const fontFamily = getComputedStyle(document.body).fontFamily;

    const {
        panels,
        nodes: allNodes,
        regions: allRegions,
        headerTokens: allHeaderTokens,
        typeColon,
        arenaSyntaxTitleY,
        strategySequencesTitleY,
        rowDividers: allRowDividers,
        backEdges: allBackEdges,
        unplayedEdges: allUnplayedEdges,
        width,
        height,
    } = layoutStrategyTrees(sequenceTrees, paths, showLegend, panelTopYs, graphRowOffset, panelRowAlignments);

    const nodeDisplayVarMaps = new Map<PositionedStrategyNode, Map<VarIndex, number>>();
    const nodePanelIndices = new Map<PositionedStrategyNode, number>();
    panels.forEach((panel, panelIndex) => {
        const varMap = buildDisplayVarMap(
            [...panel.nodes]
                .sort((a, b) => a.y - b.y || a.x - b.x)
                .map(node => node.data.label),
        );
        for (const node of panel.nodes) {
            nodeDisplayVarMaps.set(node, varMap);
            nodePanelIndices.set(node, panelIndex);
        }
    });

    const svg = d3.create("svg")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", ariaLabel)
        .style("max-width", "none")
        .style("height", "auto");

    const visualizationId = nextStrategyVisualizationId++;
    const gradientPrefix = `strategy-background-${visualizationId}`;
    const arrowMarkerId = `strategy-edge-arrow-${visualizationId}`;
    const defs = svg.append("defs");

    const gradients = defs
        .selectAll("linearGradient")
        .data(allRegions)
        .join("linearGradient")
        .attr("id", (_, index) => `${gradientPrefix}-${index}`)
        .attr("x1", "0%")
        .attr("y1", "0%")
        .attr("x2", "100%")
        .attr("y2", "0%");
    gradients.selectAll("stop")
        .data(region => getArenaColorStops(region.path, paths))
        .join("stop")
        .attr("offset", stop => stop.offset)
        .attr("stop-color", stop => stop.color);

    defs.append("marker")
        .attr("id", arrowMarkerId)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 9)
        .attr("refY", 0)
        .attr("markerWidth", arrowMarkerSize)
        .attr("markerHeight", arrowMarkerSize)
        .attr("markerUnits", "userSpaceOnUse")
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-4L10,0L0,4Z")
        .attr("fill", "#000");

    if (typeColon) {
        svg.append("text")
            .attr("class", "strategy-type-colon")
            .attr("x", typeColon.x)
            .attr("y", typeColon.y)
            .attr("dominant-baseline", "central")
            .attr("text-anchor", "middle")
            .attr("font-family", fontFamily)
            .attr("font-size", headerFontSize)
            .attr("font-weight", "normal")
            .attr("font-style", "normal")
            .text(":");
    }

    if (arenaSyntaxTitleY !== undefined || strategySequencesTitleY !== undefined) {
        const sectionTitles = svg.append("g")
            .attr("class", "vis-svg-section-titles")
            .attr("font-family", fontFamily)
            .attr("font-size", sectionTitleFontSize)
            .attr("font-weight", "bold")
            .attr("fill", "currentColor");

        if (arenaSyntaxTitleY !== undefined) {
            sectionTitles.append("text")
                .attr("x", 0)
                .attr("y", arenaSyntaxTitleY)
                .attr("dominant-baseline", "central")
                .attr("text-anchor", "start")
                .text("Arena syntax");
        }

        if (strategySequencesTitleY !== undefined) {
            sectionTitles.append("text")
                .attr("x", 0)
                .attr("y", strategySequencesTitleY)
                .attr("dominant-baseline", "central")
                .attr("text-anchor", "start")
                .text("Strategy sequences");
        }
    }

    renderArenaHeaderTokens(svg, allHeaderTokens, paths, token => token.y, fontFamily, "strategy-headers", "strategy-header-token");

    if (allRowDividers.length > 0) {
        svg.append("g")
            .attr("class", "strategy-row-dividers")
            .attr("pointer-events", "none")
            .selectAll("line")
            .data(allRowDividers)
            .join("line")
            .attr("x1", divider => divider.x1)
            .attr("x2", divider => divider.x2)
            .attr("y1", divider => divider.y)
            .attr("y2", divider => divider.y)
            .attr("stroke", "#000")
            .attr("stroke-opacity", rowDividerOpacity)
            .attr("stroke-width", rowDividerStrokeWidth)
            .attr("stroke-dasharray", rowDividerDashArray)
            .attr("shape-rendering", "crispEdges");
    }

    svg.append("g")
        .attr("class", "arena-backgrounds")
        .attr("pointer-events", "none")
        .selectAll("path")
        .data(allRegions)
        .join("path")
        .attr("data-arena-path", region => JSON.stringify(region.path))
        .attr("d", region => arenaRegionPath(region))
        .attr("fill", (_, index) => `url(#${gradientPrefix}-${index})`)
        .style("mix-blend-mode", "multiply");

    svg.append("g")
        .attr("class", "strategy-unplayed-edges")
        .attr("opacity", unplayedOpacity)
        .selectAll("path")
        .data(allUnplayedEdges)
        .join("path")
        .attr("d", edge => arenaEdgeLine(edge.points))
        .attr("fill", "none")
        .attr("stroke", "#000")
        .attr("stroke-width", edgeStrokeWidth)
        .attr("marker-end", `url(#${arrowMarkerId})`);

    svg.append("g")
        .attr("class", "strategy-back-edges")
        .selectAll("path")
        .data(allBackEdges)
        .join("path")
        .attr("d", edge => arenaEdgeLine(edge.points))
        .attr("fill", "none")
        .attr("stroke", "#000")
        .attr("stroke-width", edgeStrokeWidth)
        .attr("marker-end", `url(#${arrowMarkerId})`);

    const nodes = svg.append("g")
        .attr("class", "strategy-nodes")
        .selectAll<SVGGElement, PositionedStrategyNode>("g")
        .data(allNodes)
        .join("g")
        .attr("class", node => node.data.sequenceIndex === undefined ? "strategy-node unplayed" : "strategy-node played")
        .attr("data-arena-path", node => JSON.stringify(node.data.path))
        .attr("data-sequence-index", node => node.data.sequenceIndex === undefined ? null : String(node.data.sequenceIndex))
        .attr("opacity", node => node.data.sequenceIndex === undefined ? unplayedOpacity : 1)
        .attr("transform", node => `translate(${node.x},${node.y})`);

    nodes.filter(node => node.data.qa === "answer")
        .append("circle")
        .attr("r", node => strategyNodeRadius(node.data));
    nodes.filter(node => node.data.qa === "question")
        .append("rect")
        .attr("x", node => -strategyNodeRadius(node.data))
        .attr("y", node => -strategyNodeRadius(node.data))
        .attr("width", node => strategyNodeRadius(node.data) * 2)
        .attr("height", node => strategyNodeRadius(node.data) * 2);

    const aggregateNodes = nodes.filter(node => node.data.aggregate === true);
    aggregateNodes.filter(node => node.data.qa === "answer")
        .append("circle")
        .attr("class", "aggregate-outline")
        .attr("r", node => strategyInnerRadius(node.data));
    aggregateNodes.filter(node => node.data.qa === "question")
        .append("rect")
        .attr("class", "aggregate-outline")
        .attr("x", node => -strategyInnerRadius(node.data))
        .attr("y", node => -strategyInnerRadius(node.data))
        .attr("width", node => strategyInnerRadius(node.data) * 2)
        .attr("height", node => strategyInnerRadius(node.data) * 2);

    nodes.selectAll<SVGCircleElement | SVGRectElement, PositionedStrategyNode>("circle, rect")
        .attr("fill", "none")
        .attr("stroke", node => playerColors[node.data.op])
        .attr("stroke-width", nodeStrokeWidth);

    nodes.append("text")
        .attr("y", 0)
        .attr("dominant-baseline", "middle")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", node => node.data.sequenceIndex === undefined ? unplayedFontSize : fontSize)
        .each(function (node) {
            renderNodeLabelText(
                d3.select(this),
                node.data.label,
                nodeDisplayVarMaps.get(node),
                nodePanelIndices.get(node) ?? 0,
            );
        });

    bindLinkedVarHighlights(svg);

    // == Legend ==
    if (showLegend) {
        const legend = svg.append("g")
            .attr("class", "arena-legend")
            .attr("transform", `translate(${margin},${height - legendHeight + 16})`)
            .attr("font-family", fontFamily)
            .attr("font-size", legendFontSize);

        legend.append("rect")
            .attr("x", 0)
            .attr("y", -5)
            .attr("width", 10)
            .attr("height", 10);
        legend.append("circle")
            .attr("cx", 103)
            .attr("r", 5);
        for (const radius of [6, 3]) {
            legend.append("circle")
                .attr("cx", 196)
                .attr("r", radius);
            legend.append("rect")
                .attr("x", 216 - radius)
                .attr("y", -radius)
                .attr("width", radius * 2)
                .attr("height", radius * 2);
        }
        legend.selectAll("rect, circle")
            .attr("fill", "none")
            .attr("stroke", "#555")
            .attr("stroke-width", 2);
        legend.selectAll("text")
            .data([
                { x: 16, label: "Questions" },
                { x: 114, label: "Answers" },
                { x: 230, label: "Aggregate" },
            ])
            .join("text")
            .attr("x", entry => entry.x)
            .attr("dominant-baseline", "middle")
            .text(entry => entry.label);

        const playerLegend = legend.selectAll("g.player-key")
            .data<ArenaTree["op"]>(["proponent", "opponent"])
            .join("g")
            .attr("class", "player-key")
            .attr("transform", (_, index) => `translate(${index * 98},22)`);
        playerLegend.append("circle")
            .attr("cx", 5)
            .attr("r", 5)
            .attr("fill", "none")
            .attr("stroke", player => playerColors[player])
            .attr("stroke-width", 2);
        playerLegend.append("text")
            .attr("x", 16)
            .attr("dominant-baseline", "middle")
            .text(player => player === "proponent" ? "Proponent" : "Opponent");

        const unplayedLegend = legend.append("g")
            .attr("class", "unplayed-key")
            .attr("transform", "translate(196,22)");
        unplayedLegend.append("circle")
            .attr("cx", 5)
            .attr("r", 3.5)
            .attr("fill", "none")
            .attr("stroke", "#555")
            .attr("stroke-width", 2)
            .attr("opacity", unplayedOpacity);
        unplayedLegend.append("text")
            .attr("x", 16)
            .attr("dominant-baseline", "middle")
            .text("Unplayed");
    }

    return svg.node()!;
}

export function visSequences(
    sequences: readonly Sequence[],
    ariaLabel = "Strategy sequences",
    orientation: "horizontal" | "vertical" = "horizontal",
) {
    const vertical = orientation === "vertical";
    const nodeRadius = 28;
    const moveGap = 112;
    const trackGap = 132;
    const margin = nodeRadius + 24;
    const maxSequenceLength = d3.max(sequences, sequence => sequence.length) ?? 0;
    const moveExtent = margin * 2 + Math.max(0, maxSequenceLength - 1) * moveGap;
    const width = vertical ? Math.max(1, sequences.length) * trackGap : Math.max(320, moveExtent);
    const height = Math.max(160, vertical ? moveExtent : margin * 2 + Math.max(0, sequences.length - 1) * trackGap);
    const playerColors: Record<ArenaTree["op"], string> = {
        proponent: "#0072b2",
        opponent: "#d55e00",
    };
    const svg = d3.create("svg")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", ariaLabel)
        .style("max-width", vertical ? "none" : "100%")
        .style("height", "auto");

    if (vertical && sequences.length > 1) {
        const dividerInset = margin - nodeRadius;
        svg.append("g")
            .attr("class", "strategy-track-dividers")
            .selectAll("line")
            .data(d3.range(1, sequences.length))
            .join("line")
            .attr("x1", track => track * trackGap)
            .attr("x2", track => track * trackGap)
            .attr("y1", dividerInset)
            .attr("y2", height - dividerInset)
                .attr("stroke", "#000")
            .attr("stroke-width", 1)
            .attr("shape-rendering", "crispEdges");
    }

    const arrowMarkerId = `strategy-edge-arrow-${nextStrategyVisualizationId++}`;
    const defs = svg.append("defs");
    defs.append("marker")
        .attr("id", arrowMarkerId)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 9)
        .attr("refY", 0)
        .attr("markerWidth", 10)
        .attr("markerHeight", 10)
        .attr("markerUnits", "userSpaceOnUse")
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-4L10,0L0,4Z")
        .attr("fill", "#555");

    const positionedSequences: PositionedSequenceNode[][] = sequences.map((sequence, track) => sequence.map((move, index) => ({
        label: move.label,
        back_edge: move.back_edge,
        qa: move.node.qa,
        op: move.node.op,
        x: vertical ? (track + 0.5) * trackGap : margin + index * moveGap,
        y: margin + (vertical ? index * moveGap : track * trackGap),
    })));
    const sequenceDisplayVarMaps = new Map<PositionedSequenceNode, Map<VarIndex, number>>();
    const sequenceIndices = new Map<PositionedSequenceNode, number>();
    positionedSequences.forEach((sequence, seqIndex) => {
        const varMap = buildDisplayVarMap(sequence.map(move => move.label));
        for (const move of sequence) {
            sequenceDisplayVarMaps.set(move, varMap);
            sequenceIndices.set(move, seqIndex);
        }
    });
    const backEdges = positionedSequences.flatMap(sequence =>
        sequence.flatMap(node => {
            const justifier = node.back_edge === undefined ? undefined : sequence[node.back_edge];
            return justifier ? [{ source: justifier, target: node }] : [];
        })
    );

    svg.append("g")
        .attr("class", "strategy-back-edges")
        .selectAll("path")
        .data(backEdges)
        .join("path")
        .attr("d", ({ source, target }) => {
            const sourcePosition = vertical ? source.y : source.x;
            const targetPosition = vertical ? target.y : target.x;
            const trackPosition = vertical ? source.x : source.y;
            const direction = sourcePosition >= targetPosition ? -1 : 1;
            const start = sourcePosition - direction * nodeRadius * 0.7;
            const end = targetPosition + direction * nodeRadius * 0.7;
            const control = trackPosition - trackGap * 0.38;
            const point = (position: number, track: number) => vertical ? `${track},${position}` : `${position},${track}`;
            return `M${point(start, trackPosition)}C${point(start, control)} ${point(end, control)} ${point(end, trackPosition)}`;
        })
        .attr("fill", "none")
        .attr("stroke", "#555")
        .attr("stroke-width", 2)
        .attr("stroke-dasharray", "5 4")
        .attr("marker-end", `url(#${arrowMarkerId})`);

    const nodes = svg.append("g")
        .attr("class", "strategy-nodes")
        .selectAll<SVGGElement, PositionedSequenceNode>("g")
        .data(positionedSequences.flat())
        .join("g")
        .attr("transform", node => `translate(${node.x},${node.y})`);

    nodes.filter(node => node.qa === "answer")
        .append("circle")
        .attr("r", nodeRadius);
    nodes.filter(node => node.qa === "question")
        .append("rect")
        .attr("x", -nodeRadius)
        .attr("y", -nodeRadius)
        .attr("width", nodeRadius * 2)
        .attr("height", nodeRadius * 2);
    nodes.selectAll<SVGCircleElement | SVGRectElement, PositionedSequenceNode>("circle, rect")
        .attr("fill", "white")
        .attr("stroke", node => playerColors[node.op])
        .attr("stroke-width", visConfig.nodeStrokeWidth);
    nodes.append("text")
        .attr("dominant-baseline", "middle")
        .attr("text-anchor", "middle")
        .attr("font-family", getComputedStyle(document.body).fontFamily)
        .attr("font-size", visConfig.fontSize)
        .each(function (move) {
            renderNodeLabelText(
                d3.select(this),
                move.label,
                sequenceDisplayVarMaps.get(move),
                sequenceIndices.get(move) ?? 0,
            );
        });

    bindLinkedVarHighlights(svg);

    return svg.node()!;
}

