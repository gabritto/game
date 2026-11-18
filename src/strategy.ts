import type { TermNode, TypeNode, TypingJudgment, ContextNode } from "./parser.js";
import * as d3 from "d3";
import { ArenaTree, Arena, arenaFromType }  from "./arena.js";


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
    context: Type;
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

// === Arenas ===

type StrategyArenas = {
    from: Arena;
    to: Arena;
}

// TODO: getArenaTrees?
function getArenas(typedTerm: TypedTerm): StrategyArenas {
    return { from: arenaFromType(typedTerm.type), to: arenaFromType(typedTerm.type) };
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

function typedTermToStrategyString(typedTerm: TypedTerm): string {
    throw new Error("TODO");
}

type sequenceNode = {
    // TODO: should probably keep a reference to the actual node in one of the arena graphs so we can reconstruct the subtree appropriately
    label: string;
    back_edge?: number; // Needed for displaying the back edges?
};

type sequence = sequenceNode[];

function sequencesFromTerm(typedTerm: TypedTerm): sequence[] {
    const contextArenaTree = 1;
    const term = typedTerm.term;
    switch (term.kind) {
        case "NumberLiteral":
    }
    throw new Error("TODO");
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


function visStrategy() {}

