import type { TypeNode } from "./parser.js";
import * as d3 from "d3";

type Arena =
	| { kind: "UnitArena" }
    | { kind: "NatArena" }
    | { kind: "FunctionArena"; parameter: Arena; result: Arena }
    | { kind: "ProductArena"; left: Arena; right: Arena }

// type ArenaKind = Arena["kind"];

type Leaning = "left" | "right";

type ArenaTree = { label: string, children?: ArenaTree[], leaning?: Leaning };

export function arenaFromType(type: TypeNode): Arena {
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

export function arenaToString(arena: Arena): string {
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

function appendChild(tree: ArenaTree, child: ArenaTree) {
    if (!tree.children) {
        tree.children = [];
    }
    tree.children.push(child);
}

export function arenaToTree(arena: Arena): ArenaTree {
    switch (arena.kind) {
        case "UnitArena":
            return { label: "()" };
        case "NatArena":
            return { label: "n" };
        case "FunctionArena":
            const fromTree = arenaToTree(arena.parameter);
            const toTree = arenaToTree(arena.result);
            appendChild(fromTree, toTree);
            fromTree.leaning = "right";
            return {
                label: "*",
                children: [fromTree],
                leaning: "left",
            };
        case "ProductArena":
            const leftTree = arenaToTree(arena.left);
            const rightTree = arenaToTree(arena.right);
            return {
                label: `<${leftTree.label}, ${rightTree.label}>`,
                children: [...leftTree.children ?? [], ...rightTree.children ?? []],
            };
        default:
            throw new Error(`Unsupported arena: ${(arena as any).kind}`);
    }
}

function getChildren(root: ArenaTree): ArenaTree[] {
    const children = root.children ?? [];
    if (root.leaning === "left") {
        return [...children, { label: "" }];
    }
    if (root.leaning === "right") {
        return [{ label: "" }, ...children];
    }
    return children;
}

export function visArena(arena: Arena) {
    const arenaTree = arenaToTree(arena);
    const root = d3.tree<ArenaTree>().size([680, 320])(
        d3.hierarchy(arenaTree, getChildren)
    );

    const svg = d3.create("svg")
        .attr("viewBox", "0 0 800 400")
        .attr("width", 800)
        .attr("height", 400)
        .attr("role", "img")
        .attr("aria-label", `Arena for ${arenaToString(arena)}`)
        .style("max-width", "100%")
        .style("height", "auto");

    const group = svg.append("g")
        .attr("transform", "translate(60,40)");

    group.selectAll("path")
        .data(root.links().filter(link =>
            link.source.data.label !== "" &&
            link.target.data.label !== ""
        ))
        .join("path")
        .attr("d", ({ source, target }) =>
            `M${source.x},${source.y}L${target.x},${target.y}`)
        .attr("stroke", "#999")
        .attr("fill", "none");

    const nodes = group.selectAll("g")
        .data(root.descendants().filter(node => node.data.label !== ""))
        .join("g")
        .attr("transform", node => `translate(${node.x},${node.y})`);

    nodes.append("circle").attr("r", 5).attr("fill", "#16867a");
    nodes.append("text")
        .attr("y", -12)
        .attr("text-anchor", "middle")
        .attr("font-size", 13)
        .text(node => node.data.label);

    return svg.node()!;
}