import type { TermNode, TypeNode, TypingJudgment, ContextNode, FunctionType } from "./parser.ts";
import * as d3 from "d3";
import {
    type ArenaTree, type Arena, type ArenaPath, type Component, type Label,
    arenaFromType, arenaToTree, unitLabel, arenaToStringAndTree, labelToString,
    LiteralValue,
    VarIndex,
} from "./arena.ts";
import { assertNever } from "./utils.ts";
import { th } from "zod/v4/locales/index.js";


type Type = TypeNode;
type Context = [string, Type][];
type Term = TermNode;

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

function contextToType(context: Context): Type {
    return context.reduce<Type>(
        (contextType, [, type]) => ({ kind: "ProductType", left: contextType, right: type }),
    { kind: "UnitType" });
}

type TypedTerm = {
    context: Context;
    contextType: Type;
    term: Term;
    type: Type;
}

// === Type checking ===

type Result = {
    kind: "error";
    message: string;
} | {
    kind: "ok";
    type: Type;
};

function getFromContext(context: Context, name: string): Type | undefined {
    for (let i = context.length - 1; i >= 0; i--) {
        const [key, type] = context[i];
        if (key === name) return type;
    }
    return undefined;
}

function typeCheck(context: Context, term: Term): Result {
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
                if (calleeType.type.parameter.kind === argumentType.type.kind) {
                    return { kind: "ok", type: calleeType.type.result };
                } else {
                    return { kind: "error", message: `Expected argument of type ${calleeType.type.parameter.kind}, got ${argumentType.type.kind}` };
                }
            } else {
                return { kind: "error", message: `Expected a function, got ${calleeType.type.kind}` };
            }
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

function typeToString(type: Type): string {
    switch (type.kind) {
        case "NatType":
            return "nat";
        case "UnitType":
            return "unit";
        case "FunctionType":
            return `(${typeToString(type.parameter)} -> ${typeToString(type.result)})`;
        case "ProductType":
            return `(${typeToString(type.left)} x ${typeToString(type.right)})`;
    }
}

// TODO: should return string parts for types w/ id and all
function contextToString(context: Context): string {
    return context.map(([variable, type]) => `${variable}: ${typeToString(type)}`).join(", ");
}

function termToString(term: Term): string {
    switch (term.kind) {
        case "NumberLiteral":
            return term.value.toString();
        case "Variable":
            return term.name;
        case "Application":
            return `(${termToString(term.callee)} ${termToString(term.argument)})`;
        case "Lambda":
            return `(λ${term.parameter}: ${typeToString(term.parameterType)}. ${termToString(term.body)})`;
        case "UnitLiteral":
            return "()";
        case "Addition":
            return `(${termToString(term.left)} + ${termToString(term.right)})`;
        default:
            return assertNever(term);
    }
}

export function typedTermToStrategyString(typedTerm: TypedTerm): string {
    return `\u{27E6} ${contextToString(typedTerm.context)} \u{22A2} ${termToString(typedTerm.term)} : ${typeToString(typedTerm.type)} \u{27E7}`;
}

export function typedTermToRecursiveStrategyString(typedTerm: TypedTerm): string {
    throw new Error("TODO");
}

// TEMPORARY: Should return arena strings
export function arenaStrings(typedTerm: TypedTerm): [string, string] {
    const arenas = getArenas(typedTerm);
    return [
        arenaToStringAndTree(arenas.from).arenaString.map(part => part.string).join(""),
        arenaToStringAndTree(arenas.to).arenaString.map(part => part.string).join("")];
}

type CopyPairComponent = "pleft" | "pright";
type CopyArenaPath = ArenaPath | readonly [...ArenaPath, CopyPairComponent];

type CopyPath = CopyArenaPath | { left: CopyPath } | { right: CopyPath } | { left: CopyPath, right: CopyPath };

type SequenceNode = {
    label: Label;
    copyPath?: CopyPath; // Copycat: this move is actually from the arena specified by path
    node: ArenaTree;
    back_edge?: number; // Needed for displaying the back edges
};

type Sequence = SequenceNode[];

type SequencesResult = {
    sequences: Sequence[];
    contextArena: ArenaTree;
    resultArena: ArenaTree;
};

function typeToArenaTree(type: Type, kind: "param" | "result"): ArenaTree {
    const arena = arenaFromType(type);
    return arenaToTree(arena, kind === "param" ? ["param"] : ["result"], kind === "param" ? "opponent" : "proponent");
}

export function arenaTreesFromTerm(typedTerm: TypedTerm): { contextArenaTree: ArenaTree; resultArenaTree: ArenaTree } {
    const contextArenaTree = typeToArenaTree(typedTerm.contextType, "param");
    const resultArenaTree = typeToArenaTree(typedTerm.type, "result");
    return { contextArenaTree, resultArenaTree };
}

function sequencesFromTerm(typedTerm: TypedTerm): SequencesResult {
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
    }
    throw new Error("TODO");
}

function composeSequences(seq1: Sequence, seq2: Sequence): Sequence | undefined {
    // Steps:
    // - See if project(seq1, "result") matches project(seq2, "param")
    //   * matching involves unification and remapping of labels
    //   * also matching nodes from different arena tree objects that correspond to the same arena tree
    // - If they match, the result is SOMETHING of project(seq1, "param") and project(seq2, "result")
    //   * in what order?
    //   * back edges??
    return undefined;
}

function projectSequence(seq: Sequence, prefix: ArenaPath, pickFirst?: boolean): Sequence | undefined {
    const result = [];
    let skippedCount = 0;
    const skipped = [];
    const included = [];
    for (let i = 0; i < seq.length; i++) {
        const move = seq[i];
        skipped.push(skippedCount);
        if (startsWith(move.node.path, prefix) || (pickFirst && i === 0)) {
            let back_edge;
            if (move.back_edge && included[move.back_edge]) {
                back_edge = move.back_edge - skipped[move.back_edge];
            }
            const newMove = { ...move, back_edge };
            result.push(newMove);
            included.push(true);
        } else {
            skippedCount++;
            included.push(false);
        }
    }
    return result;
}

// TODO: we'll also need to handle updating the arenas from C -> A and C -> B to
// C -> A x B
// We return undefined if the two sequences cannot be paired;
// two sequences can be paired if their initial context moves match.
//  Transforms C -> A, C -> B ---> C -> A x B
function pairSequences(seq1: Sequence, seq2: Sequence): Sequence | undefined {
    // TODO HERE: re-do this; only initial context move matters
    const contextRemapping = combineContexts(seq1, seq2);
    if (!contextRemapping) {
        return undefined;
    }
    const newSeq: Sequence = [seq1[0]];
    const oldSeq1 = seq1;
    const oldSeq2 = seq2;
    seq1 = seq1.slice(1);
    seq2 = seq2.slice(1);
    const alreadyThere: Set<ArenaTree> = new Set();
    const first1 = seq1.find(move => move.node.path[0] === "result");
    const first2 = seq2.find(move => move.node.path[0] === "result");
    if (!first1 || !first2) { // One of the seqs is partial!
        return newSeq;
    }
    // TODO: need to adjust backpointers all throughout
    // Pair first1, first2... need to construct new node for tree;
    const newFirst: ArenaTree = {
        label: { kind: "pair", left: first1.node.label, right: first2.node.label },
        children: [...(first1.node.children ?? []), ...(first2.node.children ?? [])],

        path: ["result"],

        qa: "answer",
        op: "proponent",

        aggregate: first1.node.aggregate || first2.node.aggregate ? true : undefined,
    }

    for (const move1 of seq1) {
        if (move1 === first1) {
            break;
        }
        // TODO: adjust move, backpointers
        newSeq.push(move1);
    }

    for (const move2 of seq2) {
        if (move2 === first2) {
            break;
        }
        // TODO: adjust move, node w/ remapping, backpointers
        newSeq.push(move2);
    }

    newSeq.push({
        label: { kind: "pair", left: first1.label, right: first2.label },
        node: newFirst,
        back_edge: 0,

        copyPath: pairCopyPaths(first1.copyPath, first2.copyPath),
    })
    
    // NOW: interleaving.
    // To implement interleaving, we have to keep track of where we are in the tree and in each sequence.
}

// Context arena: (A => B) x A
// Result arena: B
function evalSequences(contextArena: ArenaTree, resultArena: ArenaTree): Sequence[] {
    const allSeqs = allInterleavings(contextArena, resultArena);
    const evalSeqs = [];
    for (const seq of allSeqs) {
        const projectedA1 = projectSequence(seq, ["param", "right"], true);
        const projectedA0 = projectSequence(seq, ["param", "left", "param"]);
        const projectedB1 = projectSequence(seq, ["result"]);
        const projectedB0 = projectSequence(seq, ["param", "left", "result"]);
        const substs = [];
        // TODO HERE: see if the projections match; need to have special handling for initial move in projectedA1 vs initial in A0;
    }
}

// type EvalArenaKind = "A0" | "B0" | "A1" | "B1";

// type LastEvalMove = {
//     [kind in EvalArenaKind]: number | undefined;
// }

// type EvalArenas = {
//     [kind in EvalArenaKind]: ArenaTree;
// }

function pairCopyPaths(copyPath1: CopyPath | undefined, copyPath2: CopyPath | undefined): CopyPath | undefined {
    if (copyPath1 === undefined) {
        return copyPath2 === undefined ? undefined : { right: copyPath2 };
    }
    return copyPath2 === undefined ? { left: copyPath1 } : { left: copyPath1, right: copyPath2 };
}

type Remapping = Map<ArenaTree, ArenaTree>;

// Return undefined if we can't combine contexts;
function combineContexts(seq1: Sequence, seq2: Sequence): Remapping | undefined {
    const pathToSeq: Map<string, Sequence> = new Map();
    for (const move1 of seq1) {
        if (move1.node.path[0] === "result") {
            continue;
        }
        const key = move1.node.path.join("-");
        const seq = pathToSeq.get(key) || [];
        seq.push(move1);
        pathToSeq.set(key, seq);
    }
    const pathCounter: Map<string, number> = new Map();
    const remapping: Remapping = new Map();
    // Here we would check if the moves in seq and move2 are compatible
    // and update the remapping accordingly.
    for (const move2 of seq2) {
        if (move2.node.path[0] === "result") {
            continue;
        }
        const key = move2.node.path.join("-");
        const seq = pathToSeq.get(key);
        if (!seq) {
            continue; // No intersection with seq1 for this path
        }
        // TODO: if same arena reused for context, then could simplify node matching here?
        const order = pathCounter.get(key) || 0;
        pathCounter.set(key, order + 1);
        if (order >= seq.length) {
            return undefined; // TODO?: what really should we do here? is this actually ok?
        }
        const move1 = seq[order];
        if (!(matchLabel(move1.label, move2.label).ok)) {
            return undefined; // Labels do not match
            // TODO: sequence node label subtyping...
        }
        if (!matchCopyPath(move1.copyPath, move2.copyPath)) {
            return undefined; // Copy paths do not match
        }
        remapping.set(move2.node, move1.node);
    }
    return remapping;
}

type Constraint = { kind: "value", k: [VarIndex, LiteralValue] } |
    { kind: "var", k: [VarIndex, VarIndex] };

function valueConstraint(varIndex: VarIndex, literalValue: LiteralValue): Constraint {
    return { kind: "value", k: [varIndex, literalValue] };
}

function varConstraint(varIndex1: VarIndex, varIndex2: VarIndex): Constraint {
    return { kind: "var", k: [varIndex1, varIndex2] };
}

type Substitution = Map<VarIndex, Extract<Label, { kind: "natVar" | "literal" }>>;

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

type MatchResult = { ok: true, constraints: Constraint[] } |  { ok: false }

function matchLabel(first: Label, second: Label): MatchResult {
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

type lambdaTerm = TypedTerm & { term: { kind: "Lambda" } };

// [[ .. |- \x: T. t]]
function sequencesFromLambda(typedLambdaTerm: lambdaTerm): SequencesResult {
    const recursiveTerm = recurseLambdaTerm(typedLambdaTerm);
    const recursiveResult = sequencesFromTerm(recursiveTerm);
    return currySequences(recursiveResult);
}

// [[ .. |- \x: T. t : T -> T1]] --> [[ .. x: T |- t : T1]]
function recurseLambdaTerm(typedLambdaTerm: lambdaTerm): TypedTerm {
    const newTerm = typedLambdaTerm.term.body;
    const newType = (typedLambdaTerm.type as FunctionType).result;
    const newContext: Context = [...typedLambdaTerm.context, [typedLambdaTerm.term.parameter, typedLambdaTerm.term.parameterType]];
    const newContextType = contextToType(newContext);
    return { context: newContext, contextType: newContextType, term: newTerm, type: newType };
}

function currySequences(recursiveResult: SequencesResult): SequencesResult {
    const { sequences, contextArena, resultArena } = recursiveResult;
    return currySequencesWorker(sequences, contextArena, resultArena);
}

// NOTE: updates paths *in place*
function updatePath(arenaTree: ArenaTree, updater: (path: ArenaPath) => ArenaPath): void {
    const newPath = updater(arenaTree.path);
    arenaTree.path = newPath;
    arenaTree.children?.forEach(child => updatePath(child, updater));
}

// [[ .. |- \x: T. t : T -> T1]] --> [[ .. x: T |- t : T1]]
function currySequencesWorker(seqs: Sequence[], contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): SequencesResult {
    const remapArenaPath = (path: ArenaPath): ArenaPath => {
        const [root, side, ...rest] = path;
        if (root === "param" && side === "left") {
            return ["param", ...rest];
        }
        if (root === "param" && side === "right") {
            return ["result", "param", ...rest];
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
        if (arenaPath.length === 1 && arenaPath[0] === "param") {
            return remapArenaPath(["param", selector === "pleft" ? "left" : "right"]); // TODO?: would be cleaner to also consider this case in remapArenaPath?
        }
        return [...remapArenaPath(arenaPath), selector];
    };

    if (contextArenaTree.label.kind !== "pair") {
        throw new Error("Expected a paired context label when currying");
    }
    const { left: contextLabel, right: parameterLabel } = contextArenaTree.label;
    const rightChildren = contextArenaTree.children?.filter(child => startsWith(child.path, ["param", "right"]));
    const newCtxChildren = contextArenaTree.children?.filter(child => !startsWith(child.path, ["param", "right"]));
    newCtxChildren?.forEach(child => updatePath(child, remapArenaPath));

    const newContextArenaTree = {
        ...contextArenaTree,
        label: contextLabel,
        children: newCtxChildren,
        aggregate: hasAnyNat(contextLabel) ? true : undefined,
    } as const;

    const oldResultArenaTree = resultArenaTree;
    updatePath(oldResultArenaTree, remapArenaPath);
    rightChildren?.forEach(child => updatePath(child, remapArenaPath));

    const rootParam: ArenaTree = {
        label: parameterLabel,
        children: [oldResultArenaTree],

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

    const newSeqs = seqs.map(seq => {
        const newFirst: SequenceNode = {
            label: contextLabel,
            node: newContextArenaTree,
            // Cannot have copy ids here
        };

        if (seq.length === 1) {
            return [newFirst];
        }

        const newSecond: SequenceNode = {
            label: unitLabel,
            node: newResultArenaTree,
        };

        const newThird: SequenceNode = {
            label: parameterLabel,
            node: rootParam,
            back_edge: 1, // newSecond
        };

        const newSeq = seq.slice(1).map(node => node.copyPath === undefined
            ? node
            : { ...node, copyPath: remapCopyPath(node.copyPath) });
        newSeq[0] = {
            ...newSeq[0],
            back_edge: 2, // newThird
        }

        const result = [newFirst, newSecond, newThird, ...newSeq];
        return result;
    });

    return {
        sequences: newSeqs,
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
        pairPath: ["param", ...Array<"left">(context.length - index - 1).fill("left")],
    };
    const originalSequences = copycatSequences(contextArenaTree, resultArenaTree, projection);
    return originalSequences;
}

function hasAnyNat(label: Label): boolean {
    return label.kind === "natVar" || (label.kind === "pair" && (hasAnyNat(label.left) || hasAnyNat(label.right)));
}

function projectLabel(label: Label, path: ArenaPath): Label {
    for (const component of path) {
        if (label.kind !== "pair" || (component !== "left" && component !== "right")) {
            throw new Error("Expected a pair label when projecting a context binding");
        }
        label = label[component];
    }
    return label;
}

function copycatSequences(contextArenaTree: ArenaTree, resultArenaTree: ArenaTree, projection?: projectionInfo): Sequence[] {
    const seq: Sequence = [];
    // Fake node representing the initial move in the arenas.
    const from: ArenaTree = { label: unitLabel, children: [contextArenaTree], op: "proponent", qa: "question", path: [] };
    const to: ArenaTree = { label: unitLabel, children: [resultArenaTree], op: "opponent", qa: "question", path: [] };
    const arenas: CopycatArenas = { from, to };
    const lastMove: LastCopycatMove = { from: undefined, to: undefined };
    const simplifiedSequences = copycatWorker(arenas, "from", seq, lastMove, projection);
    if (projection) {
        const withInterleavings = [];
        const interleavings = allInterleavings(contextArenaTree, resultArenaTree);
        for (const interleaving of interleavings) {
            for (const seq of simplifiedSequences) {
                const newSeq = updateIfSubsequence(interleaving, seq);
                if (newSeq) {
                    withInterleavings.push(newSeq);
                }
            }
        }
        return withInterleavings;
    }
    return simplifiedSequences;
}

// Return a narrowed version of the original sequence that matches the subsequence.
// Assumes *same* arena tree references were used for both sequences.
// This does not handle partiality.
function updateIfSubsequence(original: Sequence, subseq: Sequence): Sequence | undefined {
    let subIdx = 0;
    const substs = [];
    for (let i = 0; i < original.length; i++) {
        if (original[i].node === subseq[subIdx].node) {
            const matchResult = matchLabel(original[i].label, subseq[subIdx].label);
            if (!matchResult.ok) {
                return undefined;
            }
            substs.push(...matchResult.constraints);
            subIdx++;
        }
    }
    if (subIdx !== subseq.length) {
        return undefined;
    }
    const result = substSequence(original, substs);
    return result;
}

function subsequencesMatch(seq1: Sequence, seq2: Sequence): MatchResult {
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
    return path1 === path2 && matchLabel(node1.label, node2.label).ok;
}

function substSequence(seq1: Sequence, substs: Constraint[]): Sequence | undefined {
    const solution = solveConstraints(substs);
    if (!solution) return undefined;
    const result = [];
    for (const node of seq1) {
        result.push({ ... node, label: substLabel(node.label, solution) });
    }
    return result;
}

function substLabel(label: Label, subst: Substitution): Label {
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

type CopycatArenaKind = "to" | "from";
type LastCopycatMove = {
    [kind in CopycatArenaKind]: number | undefined;
}
type CopycatArenas = {
    [kind in CopycatArenaKind]: ArenaTree;
}

type projectionInfo = {
    pairPath: ArenaPath;
}

function startsWith(path: ArenaPath, prefix: ArenaPath): boolean {
    if (prefix.length > path.length) return false;
    for (let i = 0; i < prefix.length; i++) {
        if (path[i] !== prefix[i]) return false;
    }
    return true;
}

function copycatWorker(
    arenas: CopycatArenas,
    arenaKind: "to" | "from",
    seq: Sequence,
    lastMove: LastCopycatMove,
    projection?: projectionInfo, // Set if projection.
): Sequence[] {
    if (seq.length % 2 === 0) { // Even: Opponent picks every possible move.
        const arena = arenas[arenaKind];
        if (!(arena.children?.length)) { // No more moves.
            return [seq];
        }
        const result = [];
        let pathPrefix: ArenaPath | undefined;
        if (projection !== undefined && seq.length > 0 && arenaKind === "from") {
            // Second time we are back in the to arena: pick only children in the right component
            pathPrefix = [...projection.pairPath, "right"];
            projection = undefined;
        }
        for (const child of arena.children!) {
            if (pathPrefix && !startsWith(child.path, pathPrefix)) {
                continue;
            }
            const acc: Sequence = [...seq, { label: child.label, node: child, back_edge: lastMove[arenaKind] }];
            lastMove = { ...lastMove, [arenaKind]: acc.length - 1 };
            arenas = { ...arenas, [arenaKind]: child };
            result.push(...copycatWorker(arenas, arenaKind === "to" ? "from" : "to", acc, lastMove, projection));
        }
        return result;
    }
    // Odd: Proponent copies last move in the other arena.
    const arena = arenas[arenaKind];
    const otherArenaKind = arenaKind === "to" ? "from" : "to";
    const otherArena = arenas[otherArenaKind];
    let otherLabel = otherArena.label; // Label we want to match
    let copyPath: CopyArenaPath = otherArena.path;
    if (projection !== undefined && arenaKind === "to") {
        // Adjust other arena label the first time we hit a P move.
        otherLabel = projectLabel(otherLabel, [...projection.pairPath.slice(otherArena.path.length), "right"]);
        copyPath = [...projection.pairPath, "pright"];
    }
    for (const child of arena.children!) {
        const matchResult = matchLabel(child.label, otherLabel); // Only variable constraints can be produced here;
        if (matchResult.ok) {
            // TODO constraint: how do we handle a variable constraint showing up here? Do we keep track of them
            // and replace them in future?
            const acc: Sequence = [...seq,
                {
                    label: child.label,
                    node: child,
                    back_edge: lastMove[arenaKind],
                    copyPath,
                }];
            lastMove = { ...lastMove, [arenaKind]: acc.length - 1 };
            arenas = { ...arenas, [arenaKind]: child };
            return copycatWorker(arenas, arenaKind, acc, lastMove, projection);
        }
    }
    throw new Error("No matching move found in the other arena.");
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
    return allInterleavingsWorker([from, fakeTo], [], [first]);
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
                back_edge: lastIdx,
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

type PositionedSequenceNode = SequenceNode & { row: number; index: number; x: number; y: number };

let nextStrategyVisualizationId = 1;

export function visStrategy(typedTerm: TypedTerm) {
    const { sequences } = sequencesFromTerm(typedTerm);
    return visSequences(sequences);
}

export function visSequences(sequences: readonly Sequence[], ariaLabel = "Strategy sequences") {
    const nodeRadius = 28;
    const horizontalGap = 112;
    const rowGap = 132;
    const margin = nodeRadius + 24;
    const maxSequenceLength = d3.max(sequences, sequence => sequence.length) ?? 0;
    const width = Math.max(320, margin * 2 + Math.max(0, maxSequenceLength - 1) * horizontalGap);
    const height = Math.max(160, margin * 2 + Math.max(0, sequences.length - 1) * rowGap);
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
        .style("max-width", "100%")
        .style("height", "auto");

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

    const positionedSequences: PositionedSequenceNode[][] = sequences.map((sequence, row) => sequence.map((node, index) => ({
        ...node,
        row,
        index,
        x: margin + index * horizontalGap,
        y: margin + row * rowGap,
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
            const direction = source.x >= target.x ? -1 : 1;
            const startX = source.x - direction * nodeRadius * 0.7;
            const endX = target.x + direction * nodeRadius * 0.7;
            const controlY = Math.min(source.y, target.y) - rowGap * 0.38;
            return `M${startX},${source.y}C${startX},${controlY} ${endX},${controlY} ${endX},${target.y}`;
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

    nodes.filter(node => node.node.qa === "answer")
        .append("circle")
        .attr("r", nodeRadius);
    nodes.filter(node => node.node.qa === "question")
        .append("rect")
        .attr("x", -nodeRadius)
        .attr("y", -nodeRadius)
        .attr("width", nodeRadius * 2)
        .attr("height", nodeRadius * 2);
    nodes.selectAll<SVGCircleElement | SVGRectElement, PositionedSequenceNode>("circle, rect")
        .attr("fill", "white")
        .attr("stroke", node => playerColors[node.node.op])
        .attr("stroke-width", 2);
    nodes.append("text")
        .attr("dominant-baseline", "middle")
        .attr("text-anchor", "middle")
        .attr("font-family", getComputedStyle(document.body).fontFamily)
        .attr("font-size", 16)
        .text(node => labelToString(node.label));

    return svg.node()!;
}

