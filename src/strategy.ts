import type { TermNode, TypeNode, TypingJudgment, ContextNode, FunctionType, ProductType } from "./parser.ts";
import * as d3 from "d3";
import {
    type ArenaTree, type Arena, type ArenaPath, type ArenaString, type Component, type Label,
    arenaFromType, arenaToTree, unitLabel, arenaToStringAndTree, getLabelParts, typeToStringParts,
    type LiteralValue,
    type VarIndex,
    type PairLabel,
    type TypeString,
} from "./arena.ts";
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

function typesAreEqual(t1: Type, t2: Type): CheckResult {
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

export function typingJudgmentToTypedTerm(judgment: TypingJudgment): TypedTerm {
    const [context, term] = judgmentToContextAndTerm(judgment);
    const type = typeCheck(context, term);
    if (type.kind === "error") {
        throw new Error(type.message);
    }
    return { context: context, contextType: contextNodeToType(judgment.context), term, type: type.type };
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

// === Strategy strings ===

function contextToStringParts(context: Context): TypeString {
    if (context.length === 0) return [{ string: "\u{00B7}", path: ["param"] }];

    return context.flatMap(([variable, type], index) => [
        { string: `${index === 0 ? "" : ", "}${variable}: ` },
        ...typeToStringParts(type, contextBindingPath(context.length, index)),
    ]);
}

export function typingJudgmentToStringParts(judgment: TypingJudgment, source: string): TypeString {
    const { bindings } = judgment.context;
    const parts: TypeString[number][] = [];
    let offset = 0;
    for (const [index, [, type]] of bindings.entries()) {
        const { sourceStart, sourceString } = type;
        if (sourceStart === undefined || sourceString === undefined) continue;
        const path = contextBindingPath(bindings.length, index);
        parts.push({ string: source.slice(offset, sourceStart) }, ...typeToStringParts(type, path));
        offset = sourceStart + sourceString.length;
    }
    parts.push({ string: source.slice(offset) });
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

export function sequencesFromTerm(typedTerm: TypedTerm): SequencesResult {
    const term = typedTerm.term;
    switch (term.kind) {
        case "NumberLiteral": {
            const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
            return {
                sequences:sequencesFromLiteral(term.value, contextArenaTree, resultArenaTree),
                contextArena: contextArenaTree,
                resultArena: resultArenaTree
            };
        }
        case "UnitLiteral": {
            const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
            return {
                sequences: sequencesFromUnit(contextArenaTree, resultArenaTree),
                contextArena: contextArenaTree,
                resultArena: resultArenaTree
            };
        }
        case "Variable": {
            const { contextArenaTree, resultArenaTree } = arenaTreesFromTerm(typedTerm);
            return {
                sequences: sequencesFromVariable(term.name, typedTerm.context, contextArenaTree, resultArenaTree),
                contextArena: contextArenaTree,
                resultArena: resultArenaTree
            };
        }
        case "Lambda":
            return sequencesFromLambda(typedTerm as lambdaTerm);
        case "Application":
            return sequencesFromApplication(typedTerm as applicationTerm);
    }
    throw new Error("TODO");
}

export type applicationTerm = TypedTerm & { term: { kind: "Application" } };

function sequencesFromApplication(typedTerm: applicationTerm): SequencesResult {
    const [lambdaTerm, argTerm] = recurseApplication(typedTerm);
    const lambdaResult = sequencesFromTerm(lambdaTerm);
    const argResult = sequencesFromTerm(argTerm);
    const pairedResult = pairSequences(lambdaResult, argResult);
    const evalResult = evalSequencesFromTypes(argTerm.type, typedTerm.type);
    const composedSeqs = composeSequences(pairedResult.sequences, evalResult.sequences);
    return {
        sequences: composedSeqs,
        contextArena: pairedResult.contextArena,
        resultArena: evalResult.resultArena,
    };
}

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
    }
    const argTypedTerm = {
        context,
        contextType: typedApplicationTerm.contextType,
        term: argTerm,
        type: argType,
    };
    return [lambdaTypedTerm, argTypedTerm];
}

// Project sequence onto a subsequence by selecting only the moves in the right component, as described by the prefix.
// `pickFirst` indicates whether to always include the first move, regardless of its path.
export function projectSequence(seq: Sequence, prefix: ArenaPath, pickFirst?: boolean): Sequence {
    const result = [];
    let skippedCount = 0;
    const skipped = [];
    const included = [];
    for (let i = 0; i < seq.length; i++) {
        const move = seq[i];
        skipped.push(skippedCount);
        if (startsWith(move.node.path, prefix) || (pickFirst && i === 0)) {
            let back_edge;
            if (move.back_edge !== undefined && included[move.back_edge]) {
                back_edge = move.back_edge - skipped[move.back_edge];
            }
            const path = pickFirst && i === 0 ? [] : move.node.path.slice(prefix.length);
            const newMove = { ...move, node: { ...move.node, path }, back_edge };
            result.push(newMove);
            included.push(true);
        } else {
            skippedCount++;
            included.push(false);
        }
    }
    return result;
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

// C -> A, C -> B ---> C -> A x B
export function pairSequences(firstResult: SequencesResult, secondResult: SequencesResult): SequencesResult {
    // 1. Remap context of argResult onto lambda result context arena;
    const ctxMap = mapSameArenas(secondResult.contextArena, firstResult.contextArena);
    // 2. Pair the two result arenas;
    const firstArena = firstResult.resultArena;
    const secondArena = secondResult.resultArena;
    const firstChildren = firstArena.children ?? [];
    const secondChildren = secondArena.children ?? [];
    firstChildren.forEach(child => {
        updatePath(child, path => {
            const [_result, ...rest] = path;
            return ["result", "left", ...rest];
        });
    });
    secondChildren.forEach(child => {
        updatePath(child, path => {
            const [_result, ...rest] = path;
            return ["result", "right", ...rest];
        });
    });
    const pairedArena: ArenaTree = {
        label: { kind: "pair", left: firstArena.label, right: secondArena.label },
        children: [...firstChildren, ...secondChildren],
        path: ["result"],
        qa: "answer",
        op: "proponent",
        aggregate: firstArena.aggregate || secondArena.aggregate ? true : undefined,
    }

    // 3. Pair sequences;
    const { sequences, add } = collectUniqueSequences();

    for (const seq1 of firstResult.sequences) {
        if (seq1.length === 0 || !seq1.some(move => move.node.path[0] === "result")) {
            add(seq1);
            continue;
        }
        for (const seq2 of secondResult.sequences) {
            // Apply 1.
            const newSeq2 = seq2.map(seqNode => {
                if (seqNode.node.path[0] === "param") {
                    return { ...seqNode, node: ctxMap.get(seqNode.node)! };
                }
                return seqNode;
            });
            pairSequence(seq1, newSeq2, pairedArena).forEach(add);
        }
    }

    return {
        sequences,
        contextArena: firstResult.contextArena,
        resultArena: pairedArena,
    };
}

// We return the empty array if the two sequences cannot be paired;
// two sequences can be paired if their initial context moves match.
//  C -> A, C -> B ---> C -> A x B
export function pairSequence(seq1: Sequence, seq2: Sequence, pairedArena: ArenaTree): Sequence[] {
    if (seq1.length === 0 || seq2.length === 0) {
        return [];
    }

    // Only initial context move needs to match;
    const contextInitResult = matchLabel(seq1[0].label, seq2[0].label);
    if (!contextInitResult.ok) {
        return [];
    }
    const solution = solveConstraints(contextInitResult.constraints);
    if (!solution) {
        return [];
    }

    const newSeq: Sequence = [seq1[0]];
    const map1 = new Map<number, number>([[0, 0]]);
    const map2 = new Map<number, number>([[0, 0]]);
    const first1Idx = seq1.findIndex(move => move.node.path[0] === "result");
    const first2Idx = seq2.findIndex(move => move.node.path[0] === "result");
    const first1 = first1Idx >= 0 ? seq1[first1Idx] : undefined;
    const first2 = first2Idx >= 0 ? seq2[first2Idx] : undefined;

    let seq1OnlyCount = 0;
    for (let i = 1; i < seq1.length; i++) {
        const move1 = seq1[i];
        if (move1 === first1) {
            break;
        }
        map1.set(i, newSeq.length);
        newSeq.push(move1);
        seq1OnlyCount++;
    }

    if (!first1) { // Partial!
        return initLegalityState(newSeq) ? [substSequenceWorker(newSeq, solution)] : [];
    }

    for (let i = 1; i < seq2.length; i++) {
        const move2 = seq2[i];
        if (move2 === first2) {
            break;
        }
        let newMove = move2;
        if (move2.back_edge !== undefined && move2.back_edge > 0) {
            newMove = { ...move2, back_edge: move2.back_edge + seq1OnlyCount };
        }
        map2.set(i, newSeq.length);
        newSeq.push(newMove);
    }

    if (!first2) { // Partial!
        if (first1Idx !== seq1.length - 1) {
            return [];
        }
        return initLegalityState(newSeq) ? [substSequenceWorker(newSeq, solution)] : [];
    }

    map1.set(first1Idx, newSeq.length);
    map2.set(first2Idx, newSeq.length);
    newSeq.push({
        label: { kind: "pair", left: first1.label, right: first2.label },
        node: pairedArena,
        copyPath: pairCopyPaths(first1.copyPath, first2.copyPath),
    });

    const prefixState = initLegalityState(newSeq);
    if (!prefixState) {
        return [];
    }

    // Interleave the rest, respecting the switching condition for tensors:
    // switching between components of product occurs on O moves
    const chunks1: [number, number][] = [];
    let lastStart = first1Idx + 1;
    for (let i = first1Idx + 2; i < seq1.length; i++) {
        if (seq1[i].node.op === "opponent" && seq1[i].node.path[0] === "result") {
            chunks1.push([lastStart, i]);
            lastStart = i;
        }
    }
    if (lastStart < seq1.length) chunks1.push([lastStart, seq1.length]);

    const chunks2: [number, number][] = [];
    lastStart = first2Idx + 1;
    for (let i = first2Idx + 2; i < seq2.length; i++) {
        if (seq2[i].node.op === "opponent" && seq2[i].node.path[0] === "result") {
            chunks2.push([lastStart, i]);
            lastStart = i;
        }
    }
    if (lastStart < seq2.length) chunks2.push([lastStart, seq2.length]);

    const isCompleteEnd = (seq: Sequence) => {
        const last = seq[seq.length - 1];
        return last.node.op === "proponent" && last.node.path[0] === "result";
    };
    const tail1 = chunks1.length > 0 && !isCompleteEnd(seq1) ? chunks1.pop() : undefined;
    const tail2 = chunks2.length > 0 && !isCompleteEnd(seq2) ? chunks2.pop() : undefined;
    if (tail1 && tail2) {
        return [];
    }

    const tryAppendChunk = (
        state: LegalityState,
        seq: Sequence,
        indexMap: ReadonlyMap<number, number>,
        [start, end]: [number, number],
    ) => {
        let nextState = state;
        const nextMap = new Map(indexMap);
        for (let i = start; i < end; i++) {
            const move = seq[i];
            let newMove = move;
            if (move.back_edge !== undefined) {
                const newBackEdge = nextMap.get(move.back_edge);
                if (newBackEdge === undefined) {
                    return undefined;
                }
                newMove = { ...move, back_edge: newBackEdge };
            }
            const appended = tryAppendLegalMove(nextState, newMove);
            if (!appended) {
                return undefined;
            }
            nextMap.set(i, nextState.sequence.length);
            nextState = appended;
        }
        return { state: nextState, indexMap: nextMap };
    };

    const { sequences: result, add } = collectUniqueSequences();

    // Interleave all possible chunks that end right before an O-move in the tensor component,
    // and filter out interleavings that are invalid, i.e. break well-bracketing or visibility constraints.
    const interleaveDfs = (
        firstCount: number,
        secondCount: number,
        state: LegalityState,
        curMap1: ReadonlyMap<number, number>,
        curMap2: ReadonlyMap<number, number>,
    ) => {
        if (firstCount === chunks1.length && secondCount === chunks2.length) {
            let finalState: LegalityState | undefined = state;
            if (tail1) {
                finalState = tryAppendChunk(state, seq1, curMap1, tail1)?.state;
            } else if (tail2) {
                finalState = tryAppendChunk(state, seq2, curMap2, tail2)?.state;
            }
            if (finalState) {
                add(substSequenceWorker(finalState.sequence, solution));
            }
            return;
        }

        if (firstCount < chunks1.length) {
            const next1 = tryAppendChunk(state, seq1, curMap1, chunks1[firstCount]);
            if (next1) {
                interleaveDfs(firstCount + 1, secondCount, next1.state, next1.indexMap, curMap2);
            }
        }

        if (secondCount < chunks2.length) {
            const next2 = tryAppendChunk(state, seq2, curMap2, chunks2[secondCount]);
            if (next2) {
                interleaveDfs(firstCount, secondCount + 1, next2.state, curMap1, next2.indexMap);
            }
        }
    };

    interleaveDfs(0, 0, prefixState, map1, map2);
    return result;
}

export function evalSequencesFromTypes(argumentType: Type, resultType: Type): SequencesResult {
    const contextType: Type = {
        kind: "ProductType",
        left: { kind: "FunctionType", parameter: argumentType, result: resultType },
        right: argumentType,
    };
    const contextArena = typeToArenaTree(contextType, "param");
    const resultArena = typeToArenaTree(resultType, "result");
    return {
        sequences: evalSequences(contextArena, resultArena),
        contextArena,
        resultArena,
    };
}

// Context arena: (A => B) x A
// Result arena: B
function evalSequences(contextArena: ArenaTree, resultArena: ArenaTree): Sequence[] {
    const paramNode = contextArena.children?.find(
        child => child.path.length === 3 && startsWith(child.path, ["param", "left", "param"]),
    );
    if (!paramNode || contextArena.label.kind !== "pair") {
        throw new Error("Expected eval context arena of the form (A => B) x A.");
    }

    const initialMatch = matchLabel(paramNode.label, contextArena.label.right);
    if (!initialMatch.ok) {
        throw new Error("Eval argument and parameter labels do not match.");
    }

    const initState = initLegalityState([
        { label: contextArena.label, node: contextArena },
        { label: paramNode.label, node: paramNode, back_edge: 0 },
    ]);
    if (!initState) {
        throw new Error("Invalid initial eval sequence.");
    }

    const copycatNodes = new Map<ArenaTree, ArenaTree>();
    mapCopycatNodes(contextArena, ["param", "left", "param"], contextArena, ["param", "right"], copycatNodes, false);
    mapCopycatNodes(contextArena, ["param", "left", "result"], resultArena, ["result"], copycatNodes, true);

    const copycatMoveIndices = new Map<number, number>([[0, 1], [1, 0]]);
    const visited = new Set<ArenaTree>([contextArena, paramNode]);
    return dedupeSequences(copycatWorker(initState, copycatNodes, copycatMoveIndices, visited, initialMatch.constraints, resultArena, false));
}

// A -> B ; B -> C
function composeSequences(seqs1: Sequence[], seqs2: Sequence[]): Sequence[] {
    const { sequences: composed, add } = collectUniqueSequences();
    for (const seq1 of seqs1) {
        const B0 = projectSequence(seq1, ["result"]);
        if (B0.length === 0) {
            add(seq1);
            continue;
        }
        for (const seq2 of seqs2) {
            const B1 = projectSequence(seq2, ["param"]);
            const BResult = subsequencesMatch(B0, B1);
            if (!BResult.ok) {
                continue;
            }

            const result: Sequence = [];
            const firstIndices = new Map<number, number>();
            const secondIndices = new Map<number, number>();
            const appendMove = (move: SequenceNode, index: number, indices: Map<number, number>) => {
                const back_edge = move.back_edge === undefined ? undefined : indices.get(move.back_edge);
                indices.set(index, result.length);
                result.push({ ...move, back_edge });
            };
            let i = 0;
            let j = 0;
            while (i < seq1.length || j < seq2.length) {
                if (i < seq1.length && seq1[i].node.path[0] === "param") { // A
                    appendMove(seq1[i], i, firstIndices);
                    i++;
                    continue;
                }
                if (j < seq2.length && seq2[j].node.path[0] === "result") { // C
                    appendMove(seq2[j], j, secondIndices);
                    j++;
                    continue;
                }
                // Both at B
                i++;
                j++;
            }

            const substituted = substSequence(result, BResult.constraints);
            if (substituted) {
                add(substituted);
            }
        }
    }
    return composed;
}

export function pairCopyPaths(copyPath1: CopyPath | undefined, copyPath2: CopyPath | undefined): CopyPath | undefined {
    if (copyPath1 === undefined) {
        return copyPath2 === undefined ? undefined : { right: copyPath2 };
    }
    return copyPath2 === undefined ? { left: copyPath1 } : { left: copyPath1, right: copyPath2 };
}

export type Constraint = { kind: "value", k: [VarIndex, LiteralValue] } |
    { kind: "var", k: [VarIndex, VarIndex] };

export function valueConstraint(varIndex: VarIndex, literalValue: LiteralValue): Constraint {
    return { kind: "value", k: [varIndex, literalValue] };
}

export function varConstraint(varIndex1: VarIndex, varIndex2: VarIndex): Constraint {
    return { kind: "var", k: [varIndex1, varIndex2] };
}

export type Substitution = Map<VarIndex, Extract<Label, { kind: "natVar" | "literal" }>>;

export function solveConstraints(constraints: readonly Constraint[]): Substitution | undefined {
    const parents = new Map<VarIndex, VarIndex>();

    function findRepresentative(index: VarIndex): VarIndex {
        const firstParent = parents.get(index);
        if (firstParent === undefined) {
            parents.set(index, index);
            return index;
        }
        let parent: VarIndex = firstParent;
        while (parent !== index) {
            const grandparent = parents.get(parent)!;
            parents.set(index, grandparent);
            index = parent;
            parent = grandparent;
        }
        return index;
    }

    for (const constraint of constraints) {
        const left = findRepresentative(constraint.k[0]);
        if (constraint.kind === "var") {
            const right = findRepresentative(constraint.k[1]);
            parents.set(right, left);
        }
    }

    const literals = new Map<VarIndex, LiteralValue>();
    for (const constraint of constraints) {
        if (constraint.kind !== "value") continue;
        const [index, value] = constraint.k;
        const representative = findRepresentative(index);
        const previous = literals.get(representative);
        if (previous !== undefined && previous !== value) return undefined;
        literals.set(representative, value);
    }

    const substitution: Substitution = new Map();
    for (const index of parents.keys()) {
        const representative = findRepresentative(index);
        const value = literals.get(representative);
        substitution.set(index, value === undefined
            ? { kind: "natVar", index: representative }
            : { kind: "literal", value });
    }
    return substitution;
}

export type MatchResult = { ok: true, constraints: Constraint[] } |  { ok: false }

export function matchLabel(first: Label, second: Label): MatchResult {
    switch (first.kind) {
        case "unit":
            if (second.kind === "unit") {
                return { ok: true, constraints: [] };
            }
            return { ok: false };
        case "natVar":
            if (second.kind === "natVar") {
                return { ok: true, constraints: [varConstraint(first.index, second.index)] };
            }
            if (second.kind == "literal") {
                return { ok: true, constraints: [valueConstraint(first.index, second.value)] };
            }
            return { ok: false };
        case "literal":
            if (second.kind === "natVar") {
                return { ok: true, constraints: [valueConstraint(second.index, first.value)] };
            }
            if (second.kind == "literal" && first.value === second.value) {
                return { ok: true, constraints: [] };
            }
            return { ok: false };
        case "pair":
            if (second.kind !== "pair") {
                return { ok: false };
            }
            const firstResult = matchLabel(first.left, second.left);
            if (!firstResult.ok) {
                return firstResult;
            }
            const secondResult = matchLabel(first.right, second.right);
            if (!secondResult.ok) {
                return secondResult;
            }
            return { ok: true, constraints: [...firstResult.constraints, ...secondResult.constraints] };
        default:
            return assertNever(first);
    }
}

function matchCopyPath(copyPath1: CopyPath | undefined, copyPath2: CopyPath | undefined): boolean {
    if (copyPath1 === undefined || copyPath2 === undefined) {
        return copyPath1 === copyPath2;
    }
    if ("left" in copyPath1 || "left" in copyPath2) {
        return "left" in copyPath1 && "left" in copyPath2 &&
            matchCopyPath(copyPath1.left, copyPath2.left) &&
            matchCopyPath(
                "right" in copyPath1 ? copyPath1.right : undefined,
                "right" in copyPath2 ? copyPath2.right : undefined,
            );
    }
    if ("right" in copyPath1 || "right" in copyPath2) {
        return "right" in copyPath1 && "right" in copyPath2 && matchCopyPath(copyPath1.right, copyPath2.right);
    }
    return copyPath1.length === copyPath2.length &&
        copyPath1.every((component, index) => component === copyPath2[index]);
}

export type lambdaTerm = TypedTerm & { term: { kind: "Lambda" } };

// [[ .. |- \x: T. t]]
function sequencesFromLambda(typedLambdaTerm: lambdaTerm): SequencesResult {
    const recursiveTerm = recurseLambdaTerm(typedLambdaTerm);
    const recursiveResult = sequencesFromTerm(recursiveTerm);
    return currySequences(recursiveResult, typedLambdaTerm.context.length > 0);
}

// [[ .. |- \x: T. t : T -> T1]] --> [[ .. x: T |- t : T1]]
export function recurseLambdaTerm(typedLambdaTerm: lambdaTerm): TypedTerm {
    const newTerm = typedLambdaTerm.term.body;
    const newType = (typedLambdaTerm.type as FunctionType).result;
    const newContext: Context = [...typedLambdaTerm.context, [typedLambdaTerm.term.parameter, typedLambdaTerm.term.parameterType]];
    const newContextType = contextToType(newContext);
    return { context: newContext, contextType: newContextType, term: newTerm, type: newType };
}

function currySequences(recursiveResult: SequencesResult, hasOuterContext: boolean): SequencesResult {
    const { sequences, contextArena, resultArena } = recursiveResult;
    return currySequencesWorker(sequences, contextArena, resultArena, hasOuterContext);
}

// NOTE: updates paths *in place*
export function updatePath(arenaTree: ArenaTree, updater: (path: ArenaPath) => ArenaPath): void {
    const newPath = updater(arenaTree.path);
    arenaTree.path = newPath;
    arenaTree.children?.forEach(child => updatePath(child, updater));
}

// [[ .. |- \x: T. t : T -> T1]] --> [[ .. x: T |- t : T1]]
function currySequencesWorker(seqs: Sequence[], contextArenaTree: ArenaTree, resultArenaTree: ArenaTree, hasOuterContext: boolean): SequencesResult {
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
            return remapArenaPath(["param", selector === "pleft" ? "left" : "right"]); // TODO?: would be cleaner to also consider this case in remapArenaPath?
        }
        return [...remapArenaPath(arenaPath), selector];
    };

    const splitContextLabel = (label: Label): [Label, Label] => {
        if (!hasOuterContext) return [unitLabel, label];
        if (label.kind !== "pair") throw new Error("Expected a paired context label when currying");
        return [label.left, label.right];
    };
    const [contextLabel, parameterLabel] = splitContextLabel(contextArenaTree.label);
    const parameterChildren = hasOuterContext
        ? contextArenaTree.children?.filter(child => startsWith(child.path, ["param", "right"]))
        : contextArenaTree.children;
    const newCtxChildren = hasOuterContext
        ? contextArenaTree.children?.filter(child => !startsWith(child.path, ["param", "right"]))
        : undefined;
    newCtxChildren?.forEach(child => updatePath(child, remapArenaPath));

    const newContextArenaTree: ArenaTree = hasOuterContext ? {
        ...contextArenaTree,
        label: contextLabel,
        children: newCtxChildren,
        aggregate: hasAnyNat(contextLabel) ? true : undefined,
    } : typeToArenaTree({ kind: "UnitType" }, "param");

    const oldResultArenaTree = resultArenaTree;
    updatePath(oldResultArenaTree, remapArenaPath);
    parameterChildren?.forEach(child => updatePath(child, remapArenaPath));

    const rootParam: ArenaTree = {
        label: parameterLabel,
        children: [...(parameterChildren ?? []), oldResultArenaTree],

        path: ["result", "param"],

        op: "opponent",
        qa: "question",

        leaning: "right",
        aggregate: hasAnyNat(parameterLabel) ? true : undefined,
    }
    const newResultArenaTree: ArenaTree = {
        label: unitLabel,
        qa: "answer",
        op: "proponent",
        path: ["result"],
        leaning: "left",
        children: [rootParam],
    };

    const newSeqs = seqs.flatMap(seq => {
        const [initialContext, initialParameter] = splitContextLabel(seq[0].label);
        const newFirst: SequenceNode = {
            label: initialContext,
            node: newContextArenaTree,
            // Cannot have copy ids here
        };

        if (seq.length === 1) {
            return [[newFirst]];
        }

        const newSecond: SequenceNode = {
            label: unitLabel,
            node: newResultArenaTree,
        };

        const newThird: SequenceNode = {
            label: initialParameter,
            node: rootParam,
            back_edge: 1, // newSecond
        };

        const prefix = [newFirst, newSecond, newThird];
        const parameterIndex = prefix.length - 1;
        const newSeq = seq.slice(1).map(move => {
            const { back_edge: oldPointer, copyPath } = move;
            let back_edge = parameterIndex;
            if (oldPointer === 0 && move.node.path[0] === "param") {
                back_edge = 0;
            } else if (oldPointer !== undefined && oldPointer !== 0) {
                back_edge = oldPointer + parameterIndex;
            }
            return {
                ...move,
                back_edge,
                ...(copyPath === undefined ? {} : { copyPath: remapCopyPath(copyPath) }),
            };
        });
        return [[newFirst, newSecond], [...prefix, ...newSeq]];
    });

    return {
        sequences: dedupeSequences(newSeqs),
        contextArena: newContextArenaTree,
        resultArena: newResultArenaTree,
    };
}

// [[ .. x: t .. |- x ]]
function sequencesFromVariable(
    name: string,
    context: Context,
    contextArenaTree: ArenaTree,
    resultArenaTree: ArenaTree,
): Sequence[] {
    const index = context.findLastIndex(([key, _]) => key === name);
    const projection: projectionInfo = {
        bindingPath: contextBindingPath(context.length, index),
    };
    const originalSequences = copycatSequences(contextArenaTree, resultArenaTree, projection);
    return originalSequences;
}

export function hasAnyNat(label: Label): boolean {
    return label.kind === "natVar" || (label.kind === "pair" && (hasAnyNat(label.left) || hasAnyNat(label.right)));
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

function copycatSequences(contextArenaTree: ArenaTree, resultArenaTree: ArenaTree, projection?: projectionInfo): Sequence[] {
    const bindingPath: ArenaPath = projection?.bindingPath ?? ["param"];
    const projectedLabel = projectLabel(contextArenaTree.label, bindingPath.slice(1));
    const initialMatch = matchLabel(resultArenaTree.label, projectedLabel);
    if (!initialMatch.ok) {
        throw new Error("No matching move found in the other arena.");
    }

    const side = bindingPath.at(-1);
    const copyPath: CopyArenaPath = side === "left" || side === "right"
        ? [...bindingPath.slice(0, -1), side === "left" ? "pleft" : "pright"]
        : bindingPath;

    const initState = initLegalityState([
        { label: contextArenaTree.label, node: contextArenaTree },
        { label: resultArenaTree.label, node: resultArenaTree, copyPath },
    ]);
    if (!initState) {
        throw new Error("Invalid initial copycat sequence.");
    }

    const copycatNodes = new Map<ArenaTree, ArenaTree>();
    mapCopycatNodes(contextArenaTree, bindingPath, resultArenaTree, ["result"], copycatNodes, false);

    const copycatMoveIndices = new Map<number, number>([[0, 1], [1, 0]]);
    const visited = new Set<ArenaTree>([contextArenaTree, resultArenaTree]);
    return dedupeSequences(copycatWorker(initState, copycatNodes, copycatMoveIndices, visited, initialMatch.constraints, resultArenaTree, true));
}

// // Return a narrowed version of the original sequence that matches the subsequence.
// // Assumes *same* arena tree references were used for both sequences.
// // This does not handle partiality.
// function updateIfSubsequence(original: Sequence, subseq: Sequence): Sequence | undefined {
//     let subIdx = 0;
//     const substs = [];
//     for (let i = 0; i < original.length; i++) {
//         if (original[i].node === subseq[subIdx].node) {
//             const matchResult = matchLabel(original[i].label, subseq[subIdx].label);
//             if (!matchResult.ok) {
//                 return undefined;
//             }
//             substs.push(...matchResult.constraints);
//             subIdx++;
//         }
//     }
//     if (subIdx !== subseq.length) {
//         return undefined;
//     }
//     const result = substSequence(original, substs);
//     return result;
// }

export function subsequencesMatch(seq1: Sequence, seq2: Sequence): MatchResult {
    if (seq2.length !== seq1.length) return { ok: false };
    const substs = [];
    for (let i = 0; i < seq2.length; i++) {
        if (!matchNode(seq1[i].node, seq2[i].node)) return { ok: false };
        if (seq1[i].back_edge !== seq2[i].back_edge) return { ok: false };
        const matchResult = matchLabel(seq1[i].label, seq2[i].label);
        if (!matchResult.ok) return { ok: false };
        substs.push(...matchResult.constraints);
    }
    return { ok: true, constraints: substs };
}

function matchNode(node1: ArenaTree, node2: ArenaTree): boolean {
    const path1 = node1.path.join(",");
    const path2 = node2.path.join(",");
    return path1 === path2 && matchLabel(node1.label, node2.label).ok; // This shouldn't return constraints!
}


export function substSequence(seq1: Sequence, substs: Constraint[]): Sequence | undefined {
    const solution = solveConstraints(substs);
    if (!solution) return undefined;
    return substSequenceWorker(seq1, solution);
}

export function substSequenceWorker(seq1: Sequence, solution: Substitution): Sequence {
    const result = [];
    for (const node of seq1) {
        result.push({ ... node, label: substLabel(node.label, solution) });
    }
    return result;
}

export function substLabel(label: Label, subst: Substitution): Label {
    switch (label.kind) {
        case "unit":
        case "literal":
            return label;
        case "natVar":
            return subst.get(label.index) ?? label;
        case "pair":
            return {
                kind: "pair",
                left: substLabel(label.left, subst),
                right: substLabel(label.right, subst),
            };
        default:
            return assertNever(label);
    }
}

type projectionInfo = {
    bindingPath: ArenaPath;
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

function copycatWorker(
    state: LegalityState,
    copycatNodes: ReadonlyMap<ArenaTree, ArenaTree>,
    copycatMoveIndices: ReadonlyMap<number, number>,
    visited: ReadonlySet<ArenaTree>,
    constraints: readonly Constraint[],
    resultArena: ArenaTree,
    recordCopyPath: boolean,
): Sequence[] {
    const current = substSequence(state.sequence, [...constraints]);
    if (!current) {
        throw new Error("No valid substitution found for sequence.");
    }
    const results: Sequence[] = [current];
    const oView = state.oViewAt[state.oViewAt.length - 1];

    for (const parentIdx of oView) {
        const parentMove = state.sequence[parentIdx];
        if (parentMove.node.op !== "proponent") {
            continue;
        }
        for (const child of parentMove.node.children ?? []) {
            if (child.op !== "opponent" || visited.has(child)) {
                continue;
            }
            const afterO = tryAppendLegalMove(state, {
                label: child.label,
                node: child,
                back_edge: parentIdx,
            });
            if (!afterO) {
                continue;
            }

            const copycatNode = copycatNodes.get(child);
            if (!copycatNode || visited.has(copycatNode)) {
                throw new Error(`No matching copycat move found for ${child.path.join(".")}.`);
            }
            const matchResult = matchLabel(copycatNode.label, child.label);
            if (!matchResult.ok) {
                throw new Error(`Copycat labels do not match for ${child.path.join(".")} and ${copycatNode.path.join(".")}.`);
            }
            const pBackEdge = copycatNode === resultArena ? undefined : copycatMoveIndices.get(parentIdx);
            const pMove: SequenceNode = {
                label: copycatNode.label,
                node: copycatNode,
                back_edge: pBackEdge,
                ...(recordCopyPath ? { copyPath: child.path } : {}),
            };
            const afterP = tryAppendLegalMove(afterO, pMove);
            if (!afterP) {
                throw new Error(`Illegal copycat response for ${child.path.join(".")} -> ${copycatNode.path.join(".")}.`);
            }

            const oIdx = state.sequence.length;
            const pIdx = oIdx + 1;
            const nextCopycatMoveIndices = new Map(copycatMoveIndices);
            nextCopycatMoveIndices.set(oIdx, pIdx);
            nextCopycatMoveIndices.set(pIdx, oIdx);
            const nextVisited = new Set(visited);
            nextVisited.add(child);
            nextVisited.add(copycatNode);

            results.push(...copycatWorker(
                afterP,
                copycatNodes,
                nextCopycatMoveIndices,
                nextVisited,
                [...constraints, ...matchResult.constraints],
                resultArena,
                recordCopyPath,
            ));
        }
    }

    return results;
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


// [[|- n]]
function sequencesFromLiteral(value: number, contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): Sequence[] {
    const seq: Sequence = [];
    seq.push({ label: contextArenaTree.label, node: contextArenaTree });
    seq.push({ label: { kind: "literal", value }, node: resultArenaTree }); // TODO: this will require deaggregation
    return [seq];
}

// [[|- ()]]
function sequencesFromUnit(contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): Sequence[] {
    const seq: Sequence = [];
    seq.push({ label: contextArenaTree.label, node: contextArenaTree });
    seq.push({ label: unitLabel, node: resultArenaTree });
    return [seq];
}

// // TODO: use below so that we take ArenaTree as base, and extend it with additional properties for strategy representation
// type ExtensibleTree<T> = T & { children?: ExtensibleTree<T>[] };

// type ArenaETree = ExtensibleTree<{ label: string; aggregate?: true }>;

// function blahERASETHIS(a: ArenaETree) {
//     switch (a.label) {
//         case "someLabel": // replace with actual label cases
//             // handle the case
//             break;
//     }
//     a.children?.forEach(blahERASETHIS);
// }

type PositionedSequenceNode = Pick<SequenceNode, "label" | "back_edge"> &
    Pick<ArenaTree, "qa" | "op"> & { x: number; y: number };

let nextStrategyVisualizationId = 1;

export function visStrategy(typedTerm: TypedTerm) {
    const { sequences } = sequencesFromTerm(typedTerm);
    return visSequences(maximalSequences(sequences), "Strategy sequences", "vertical");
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
    const backEdges = positionedSequences.flatMap(sequence =>
        sequence.flatMap(node => {
            const target = node.back_edge === undefined ? undefined : sequence[node.back_edge];
            return target ? [{ source: node, target }] : [];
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
        .attr("stroke-width", 2);
    nodes.append("text")
        .attr("dominant-baseline", "middle")
        .attr("text-anchor", "middle")
        .attr("font-family", getComputedStyle(document.body).fontFamily)
        .attr("font-size", 16)
        .selectAll("tspan")
        .data(move => getLabelParts(move.label))
        .join("tspan")
        .attr("baseline-shift", part => part.subscript ? "sub" : "baseline")
        .attr("font-size", part => part.subscript ? "70%" : null)
        .text(part => part.text);

    return svg.node()!;
}

