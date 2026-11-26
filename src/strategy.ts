import type { TermNode, TypeNode, TypingJudgment, ContextNode, FunctionType } from "./parser.ts";
import * as d3 from "d3";
import { type ArenaTree, type Arena, arenaFromType, arenaToTree, unitLabel, arenaToStringAndTree, ArenaPath }  from "./arena.ts";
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

type sequenceNode = {
    // TODO: should probably keep a reference to the actual node in one of the arena graphs so we can reconstruct the subtree appropriately
    label: string;
    copyPath?: ArenaPath; // Copycat: this move is actually from the arena specified by path
    copyPair?: "left" | "right"; // Copycat
    node: ArenaTree;
    back_edge?: number; // Needed for displaying the back edges
};

type sequence = sequenceNode[];

type sequencesResult = {
    sequences: sequence[];
    contextArena: ArenaTree;
    resultArena: ArenaTree;
};

function typeToArenaTree(type: Type, kind: "param" | "result"): ArenaTree {
    const arena = arenaFromType(type);
    return arenaToTree(arena, kind === "param" ? ["param"] : ["result"], kind === "param" ? "opponent" : "proponent");
}

function arenaTreesFromTerm(typedTerm: TypedTerm): { contextArenaTree: ArenaTree; resultArenaTree: ArenaTree } {
    const contextArenaTree = typeToArenaTree(typedTerm.contextType, "param");
    const resultArenaTree = typeToArenaTree(typedTerm.type, "result");
    return { contextArenaTree, resultArenaTree };
}

function sequencesFromTerm(typedTerm: TypedTerm): sequencesResult {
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

// TODO: we'll also need to handle updating the arenas from C -> A and C -> B to
// C -> A x B
// We return undefined if the two sequences cannot be paired.
// TODO: we need to fully check if the moves of the two sequences pertaining to the context
// match the same context, i.e. each move of context path that has same path is identical...
function pairSequences(seq1: sequence, seq2: sequence): sequence | undefined {
    const contextRemapping = combineContexts(seq1, seq2);
    if (!contextRemapping) {
        return undefined;
    }
    const newSeq: sequence = [seq1[0]];
    seq1 = seq1.slice(1);
    seq2 = seq2.slice(1);
    const alreadyThere: Set<ArenaTree> = new Set();
    const first1 = seq1.find(move => move.node.path[0] === "result");
    const first2 = seq2.find(move => move.node.path[0] === "result");
    if (!first1 || !first2) {
        return newSeq;
    }
    // TODO: pair first1, first2... need to construct new node for tree;

    
}

type Remapping = Map<ArenaTree, ArenaTree>;

// Return undefined if we can't combine contexts;
function combineContexts(seq1: sequence, seq2: sequence): Remapping | undefined {
    const pathToSeq: Map<string, sequence> = new Map();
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
        const order = pathCounter.get(key) || 0;
        pathCounter.set(key, order + 1);
        if (order >= seq.length) {
            return undefined; // TODO: what really should we do here? is this actually ok?
        }
        const move1 = seq[order];
        if (move1.label !== move2.label) {
            return undefined; // Labels do not match
        }
        if (move1.copyPath?.join("-") !== move2.copyPath?.join("-")) {
            return undefined; // Copy paths do not match
        }
        if (move1.copyPair !== move2.copyPair) {
            return undefined; // Copy pairs do not match
        }
        remapping.set(move2.node, move1.node);
    }
    return remapping;
}

type lambdaTerm = TypedTerm & { term: { kind: "Lambda" } };

// [[ .. |- \x: T. t]]
function sequencesFromLambda(typedLambdaTerm: lambdaTerm): sequencesResult {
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

function currySequences(recursiveResult: sequencesResult): sequencesResult {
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
function currySequencesWorker(seqs: sequence[], contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): sequencesResult {
    const updateAll = (path: ArenaPath): ArenaPath => {
        if (path.length >= 2) {
            const [_param, _leftOrRight, ...rest] = path;
            if (_param === "param" && _leftOrRight === "left") {
                return [_param, ...rest];
            }
            if (_param === "param" && _leftOrRight === "right") {
                return ["result", _param, ...rest];
            }
        }
        if (path.length >= 1) {
            const [_first, ...rest] = path;
            if (_first === "result") {
                return ["result", ...rest];
            }
        }
        return path;
    };

    const oldFirst = contextArenaTree;
    const labelParts = parsePairLabel(oldFirst.label);
    const lastMove = labelParts.pop()!;
    const rightChildren = contextArenaTree.children?.filter(child => startsWith(child.path, ["param", "right"]));
    const newCtxChildren = contextArenaTree.children?.filter(child => !startsWith(child.path, ["param", "right"]));
    newCtxChildren?.forEach(child => updatePath(child, path => {
        const [_param, _left, ...rest] = path;
        return [_param, ...rest];
    }));

    const newContextArenaTree = {
        ...contextArenaTree,
        label: labelFromParts(labelParts),
        children: newCtxChildren,
        aggregate: labelParts.some(part => part === "n") ? true : undefined,
        pair: labelParts.length > 1 ? true : undefined,
    } as const;

    const oldResultArenaTree = resultArenaTree;
    updatePath(oldResultArenaTree, path => ["result", ...path]);
    rightChildren?.forEach(child => updatePath(child, path => {
        const [_param, _right, ...rest] = path;
        return ["result", "param", ...rest];
    }));

    const rootParam: ArenaTree = {
        label: lastMove,
        children: [oldResultArenaTree],

        path: ["result", "param"],
        pair: parsePairLabel(lastMove).length > 1 ? true : undefined,

        op: "opponent",
        qa: "question",

        leaning: "right",
        aggregate: parsePairLabel(lastMove).some(part => part === "n") ? true : undefined,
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
        const newFirst: sequenceNode = {
            label: labelFromParts(labelParts),
            node: newContextArenaTree,
            // Cannot have copy ids here
        };

        if (seq.length === 1) {
            return [newFirst];
        }

        const newSecond: sequenceNode = {
            label: unitLabel,
            node: newResultArenaTree,
        };

        const newThird: sequenceNode = {
            label: lastMove,
            node: rootParam,
            back_edge: 1, // newSecond
        };

        // if copyPath = [param] + copyPair = right, then update;
        // also update all copyPaths according to the path updates we did above.
        const newSeq = seq.slice(1);
        for (const node of newSeq) {
            if (node.copyPath) {
                if (node.copyPath.length === 1 && node.copyPath[0] === "param" && node.copyPair === "right") {
                    node.copyPair = undefined;
                }
                node.copyPath = updateAll(node.copyPath);
            }
        }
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
): sequence[] {
    const index = context.findLastIndex(([key, _]) => key === name);
    const projection = {
        index,
        length: context.length,
    };
    const originalSequences = copycatSequences(contextArenaTree, resultArenaTree, projection);
    return originalSequences;
}

function labelFromParts(parts: string[]): string {
    return parts.reduce((acc, part) => `<${acc}, ${part}>`);
}

export function parsePairLabel(label: string): string[] {
    if (label.startsWith("<") && label.endsWith(">")) {
        label = label.slice(1, -1); // Remove <_>
        const commaIndex = label.lastIndexOf(",");
        return [...parsePairLabel(label.slice(0, commaIndex)), label.slice(commaIndex + 1).trim()];
    }
    return [label];
}

function copycatSequences(contextArenaTree: ArenaTree, resultArenaTree: ArenaTree, projection?: projectionInfo): sequence[] {
    const seq: sequence = [];
    // Fake node representing the initial move in the arenas.
    const from: ArenaTree = { label: "", children: [contextArenaTree], op: "proponent", qa: "question", path: [] };
    const to: ArenaTree = { label: "", children: [resultArenaTree], op: "opponent", qa: "question", path: [] };
    const arenas: Arenas = { from, to };
    const lastMove: LastMove = { from: undefined, to: undefined };
    return copycatWorker(arenas, "from", seq, lastMove, projection);
}

type arenaKind = "to" | "from";
type LastMove = {
    [kind in arenaKind]: number | undefined;
}
type Arenas = {
    [kind in arenaKind]: ArenaTree;
}

type projectionInfo = {
    index: number; // 0-based index for the projection within the tuple.
    length: number; // Length of the context.
}

function startsWith(path: ArenaPath, prefix: ArenaPath): boolean {
    if (prefix.length > path.length) return false;
    for (let i = 0; i < prefix.length; i++) {
        if (path[i] !== prefix[i]) return false;
    }
    return true;
}

function copycatWorker(
    arenas: Arenas,
    arenaKind: "to" | "from",
    seq: sequence,
    lastMove: LastMove,
    projection?: projectionInfo, // Set if projection.
): sequence[] {
    if (seq.length % 2 === 0) { // Even: Opponent picks every possible move.
        const arena = arenas[arenaKind];
        if (!(arena.children?.length)) { // No more moves.
            return [seq];
        }
        const result = [];
        let pathPrefix: ArenaPath | undefined;
        if (projection !== undefined && seq.length > 0 && arenaKind === "from") {
            // Second time we are back in the to arena: pick only children in the right component
            pathPrefix = ["param", ...Array(projection.length - projection.index - 1).fill("left"), "right"];
            projection = undefined;
        }
        for (const child of arena.children!) {
            if (pathPrefix && !startsWith(child.path, pathPrefix)) {
                continue;
            }
            const acc: sequence = [...seq, { label: child.label, node: child, back_edge: seq.length > 0 ? seq.length - 1 : undefined }];
            lastMove = { ...lastMove, [arenaKind]: seq.length > 0 ? seq.length - 1 : undefined };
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
    if (projection !== undefined && arenaKind === "to") {
        // Adjust other arena label the first time we hit a P move.
        const labelParts = parsePairLabel(otherLabel);
        otherLabel = labelParts[projection.index + 1];
    }
    for (const child of arena.children!) {
        if (child.label === otherLabel) {
            const acc: sequence = [...seq,
                {
                    label: child.label,
                    node: child,
                    back_edge: lastMove[arenaKind],
                    copyPath: otherArena.path,
                    copyPair: projection ? "right" : undefined,
                }];
            lastMove = { ...lastMove, [arenaKind]: seq.length > 0 ? seq.length - 1 : undefined };
            arenas = { ...arenas, [arenaKind]: child };
            return copycatWorker(arenas, arenaKind, acc, lastMove, projection);
        }
    }
    throw new Error("No matching move found in the other arena.");
}

// [[|- n]]
function sequencesFromLiteral(value: number, contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): sequence[] {
    const seq: sequence = [];
    seq.push({ label: contextArenaTree.label, node: contextArenaTree });
    seq.push({ label: `${value}`, node: resultArenaTree }); // TODO: this will require deaggregation
    return [seq];
}

// [[|- ()]]
function sequencesFromUnit(contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): sequence[] {
    const seq: sequence = [];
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

type PositionedSequenceNode = sequenceNode & { row: number; index: number; x: number; y: number };

let nextStrategyVisualizationId = 1;

export function visStrategy(typedTerm: TypedTerm) {
    const { sequences } = sequencesFromTerm(typedTerm);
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
        .attr("aria-label", "Strategy sequences")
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
        .text(node => node.label);

    return svg.node()!;
}

