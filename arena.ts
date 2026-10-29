import type { TypeNode } from "./parser.ts";
import * as d3 from "d3";

type Arena =
	| { kind: "UnitArena" }
    | { kind: "NatArena" }
    | { kind: "FunctionArena"; parameter: Arena; result: Arena }
    | { kind: "ProductArena"; left: Arena; right: Arena }


function arenaFromType(type: TypeNode): Arena {
    switch (type.kind) {
        case "UnitType":
            return { kind: "UnitArena" };
        case "NatType":
            return { kind: "NatArena" };
        case "FunctionType":
            return {
                kind: "FunctionArena",
                parameter: arenaFromType(type.parameter),
                result: arenaFromType(type.result),
            };
        case "ProductType":
            return {
                kind: "ProductArena",
                left: arenaFromType(type.left),
                right: arenaFromType(type.right),
            };
        default:
            throw new Error(`Unsupported type: ${(type as any).kind}`);
    }
}

function arenaToString(arena: Arena): string {
    switch (arena.kind) {
        case "UnitArena":
            return "1";
        case "NatArena":
            return "Nat";
        case "FunctionArena":
            return `(${arenaToString(arena.parameter)} => ${arenaToString(arena.result)})`;
        case "ProductArena":
            return `(${arenaToString(arena.left)} x ${arenaToString(arena.right)})`;
        default:
            throw new Error(`Unsupported arena: ${(arena as any).kind}`);
    }
}

function getChildren(node: Arena): Arena[] {
    switch (node.kind) {
        case "FunctionArena":
            return [node.parameter, node.result];
        case "ProductArena":
            return [node.left, node.right];
        default:
            return [];
    }
}

function visArena(arena: Arena) {
    const root = d3.hierarchy(arena, getChildren);
    return root;
}
