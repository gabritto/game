import type { TermNode, TypeNode, TypingJudgment, ContextNode } from "./parser.ts";
import * as d3 from "d3";
import { type ArenaTree, type Arena, arenaFromType, arenaToTree, unitLabel, getArenaLabelParts, arenaToString, complementTree, ArenaIds }  from "./arena.ts";
import { convertProcessSignalToExitCode } from "util";


type Type = TypeNode;
type Context = Map<string, Type>;
type Term = TermNode;

// === Context ===

function judgmentToContextAndTerm(judgment: TypingJudgment): [Context, Term] {
    const context: Context = new Map();
    for (const [name, type] of judgment.context.bindings) {
        context.set(name, type);
    }
    return [context, judgment.term];
}

function contextToType(context: ContextNode): Type {
    return context.bindings.reduce<Type>(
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

function typeCheck(context: Context, term: Term): Result {
    switch (term.kind) {
        case "NumberLiteral":
            return { kind: "ok", type: { kind: "NatType" } };
        case "UnitLiteral":
            return { kind: "ok", type: { kind: "UnitType" } };
        case "Variable":
            if (context.has(term.name)) {
                return { kind: "ok", type: context.get(term.name)! };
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
            const oldValue = context.get(term.parameter);
            context.set(term.parameter, term.parameterType);
            const bodyType = typeCheck(context, term.body);
            if (bodyType.kind === "error") return bodyType;
            if (oldValue !== undefined) {
                context.set(term.parameter, oldValue);
            } else {
                context.delete(term.parameter);
            }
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
    return { context: context, contextType: contextToType(judgment.context), term, type: type.type };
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
    return Array.from(context.entries().map(([variable, type]) => `${variable}: ${typeToString(type)}`)).join(", ");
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

function assertNever(x: never): never {
    throw new Error("Didn't expect to get here");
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
        arenaToString(arenas.from).map(part => part.string).join(""),
        arenaToString(arenas.to).map(part => part.string).join("")];
}

type sequenceNode = {
    // TODO: should probably keep a reference to the actual node in one of the arena graphs so we can reconstruct the subtree appropriately
    label: string;
    copyIds?: ArenaIds; // Copycat: override ids; to be used for matching metavariables
    node: ArenaTree;
    back_edge?: number; // Needed for displaying the back edges
};

type sequence = sequenceNode[];

function sequencesFromTerm(typedTerm: TypedTerm): sequence[] {
    const contextArena = arenaFromType(typedTerm.contextType);
    const contextArenaTree = complementTree(arenaToTree(contextArena));
    const resultArena = arenaFromType(typedTerm.type);
    const resultArenaTree = arenaToTree(resultArena);
    const term = typedTerm.term;
    switch (term.kind) {
        case "NumberLiteral":
            return sequencesFromLiteral(term.value, contextArenaTree, resultArenaTree);
        case "UnitLiteral":
            return sequencesFromUnit(contextArenaTree, resultArenaTree);
        case "Variable":
            return sequencesFromVariable(term.name, typedTerm.context, contextArenaTree, resultArenaTree);
        case "Lambda":
            return sequencesFromLambda();
    }
    throw new Error("TODO");
}

function sequencesFromLambda(): sequence[] {
    // TODO: frame this in terms of currying operator for each sequence...
    throw new Error("TODO");
}


// [[ .. x: t .. |- x ]]
function sequencesFromVariable(name: string, context: Context, contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): sequence[] {
    console.log("blah");
    const entries =  Array.from(context.entries());
    const index = entries.findLastIndex(([key, _]) => key === name);
    const [, variableTypeNode] = entries[index];
    const variableArena = complementTree(arenaToTree(arenaFromType(variableTypeNode)));
    const originalSequences = copycatSequences(variableArena, resultArenaTree);
    for (const seq of originalSequences) {
        if (seq.length === 0) continue;
        const first = seq[0];
        // TODO: deaggregation?
        const productLabelParts = parsePairLabel(contextArenaTree.label);
        productLabelParts[index + 1] = first.label;
        const newLabel = productLabelParts.reduce((acc, part) => `<${acc}, ${part}>`);
        const newFirst = { label: newLabel, node: contextArenaTree };
        seq[0] = newFirst;
    }
    return originalSequences;
}

export function parsePairLabel(label: string): string[] {
    if (label.startsWith("<") && label.endsWith(">")) {
        label = label.slice(1, -1); // Remove <_>
        const commaIndex = label.lastIndexOf(",");
        return [...parsePairLabel(label.slice(0, commaIndex)), label.slice(commaIndex + 1)];
    }
    return [label];
}

function copycatSequences(contextArenaTree: ArenaTree, resultArenaTree: ArenaTree): sequence[] {
    const seq: sequence = [];
    // Fake node representing the initial move in the arenas.
    const from: ArenaTree = { label: "", children: [contextArenaTree], op: "proponent", qa: "question" };
    const to: ArenaTree = { label: "", children: [resultArenaTree], op: "opponent", qa: "question" };
    const arenas: Arenas = { from, to };
    const lastMove: LastMove = { from: undefined, to: undefined };
    return copycatWorker(arenas, "from", seq, lastMove);
}

type arenaKind = "to" | "from";
type LastMove = {
    [kind in arenaKind]: number | undefined;
}
type Arenas = {
    [kind in arenaKind]: ArenaTree;
}

function copycatWorker(
    arenas: Arenas,
    arenaKind: "to" | "from",
    seq: sequence,
    lastMove: LastMove,
): sequence[] {
    if (seq.length % 2 === 0) { // Even: Opponent picks every possible move.
        const arena = arenas[arenaKind];
        if (!(arena.children?.length)) { // No more moves.
            return [seq];
        }
        const result = [];
        for (const child of arena.children!) {
            const acc: sequence = [...seq, { label: child.label, node: child, back_edge: seq.length > 0 ? seq.length - 1 : undefined }];
            lastMove = { ...lastMove, [arenaKind]: seq.length > 0 ? seq.length - 1 : undefined };
            arenas = { ...arenas, [arenaKind]: child };
            result.push(...copycatWorker(arenas, arenaKind === "to" ? "from" : "to", acc, lastMove));
        }
        return result;
    }
    // Odd: Proponent copies last move in the other arena.
    const arena = arenas[arenaKind];
    const otherArenaKind = arenaKind === "to" ? "from" : "to";
    const otherArena = arenas[otherArenaKind];
    for (const child of arena.children!) {
        if (child.label === otherArena.label) {
            const acc: sequence = [...seq,
                {
                    label: child.label,
                    node: child,
                    back_edge: lastMove[arenaKind],
                    copyIds: otherArena.ids,
                }];
            lastMove = { ...lastMove, [arenaKind]: seq.length > 0 ? seq.length - 1 : undefined };
            arenas = { ...arenas, [arenaKind]: child };
            return copycatWorker(arenas, arenaKind, acc, lastMove);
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

// TODO: use below so that we take ArenaTree as base, and extend it with additional properties for strategy representation
type ExtensibleTree<T> = T & { children?: ExtensibleTree<T>[] };

type ArenaETree = ExtensibleTree<{ label: string; aggregate?: true; ids?: number[] }>;

function blahERASETHIS(a: ArenaETree) {
    switch (a.label) {
        case "someLabel": // replace with actual label cases
            // handle the case
            break;
    }
    a.children?.forEach(blahERASETHIS);
}

type PositionedSequenceNode = sequenceNode & { row: number; index: number; x: number; y: number };

let nextStrategyVisualizationId = 1;

export function visStrategy(typedTerm: TypedTerm) {
    const sequences = sequencesFromTerm(typedTerm);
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

