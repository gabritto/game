import type { TypeNode } from "./parser.js";
import * as d3 from "d3";

export type Arena =
	| { kind: "UnitArena", id: ArenaId }
    | { kind: "NatArena", id: ArenaId }
    | { kind: "FunctionArena"; parameter: Arena; result: Arena } // TODO: add id here and below?
    | { kind: "ProductArena"; left: Arena; right: Arena }


export type ArenaId = number; // Basic arena id
export type ArenaIds = [ArenaId] | [ArenaId | ArenaIds | undefined, ArenaId | ArenaIds | undefined];
type ArenaString = {
    id?: ArenaId; // No id means operator or brackets
    string: string;
};

type ArenaLabelPart = {
    text: string;
    subscript?: boolean;
};

export type Leaning = "left" | "right";
export type QA = "question" | "answer";
export type OP = "opponent" | "proponent";

// Each node is a move or metamove.
export type ArenaTree = {
    label: string,
    children?: ArenaTree[],
    leaning?: Leaning, // Used for display
    aggregate?: true,
    ids?: ArenaIds; // Basic arena ids the move belongs to
    qa: QA;
    op: OP;
};

export const unitLabel = "*";

// === Arena ===

export function arenaFromType(type: TypeNode): Arena {
    let nextId = 1;
    return arenaFromTypeWorker(type);
    function arenaFromTypeWorker(type: TypeNode): Arena {
        switch (type.kind) {
            case "UnitType":
                return { kind: "UnitArena", id: nextId++ };
            case "NatType":
                return { kind: "NatArena", id: nextId++ };
            case "FunctionType":
                return {
                    kind: "FunctionArena",
                    parameter: arenaFromTypeWorker(type.parameter),
                    result: arenaFromTypeWorker(type.result),
                };
            case "ProductType":
                return {
                    kind: "ProductArena",
                    left: arenaFromTypeWorker(type.left),
                    right: arenaFromTypeWorker(type.right),
                };
            default:
                throw new Error(`Unsupported type: ${(type as any).kind}`);
        }
    }
}

// === Arena string ===

function stringToArenaString(str: string): ArenaString {
    return { string: str };
}

const backgroundPalette = d3.schemePastel2.filter(color =>
    !["#cbd5e8"].includes(color)
).map(color => d3.interpolateRgb("#fff", color)(0.6));

export function getArenaColor(id: ArenaId): string {
    return backgroundPalette[(id - 1) % backgroundPalette.length];
}

export function getArenaColorStops(ids: ArenaIds): { offset: number; color: string }[] {
    function getStops(part: ArenaId | ArenaIds | undefined, start: number, end: number): { offset: number; color: string }[] {
        if (Array.isArray(part)) {
            if (part.length === 1) {
                return getStops(part[0], start, end);
            }
            const middle = (start + end) / 2;
            return [
                ...getStops(part[0], start, middle),
                ...getStops(part[1], middle, end),
            ];
        }
        const color = part === undefined ? "transparent" : getArenaColor(part);
        return [{ offset: start, color }, { offset: end, color }];
    }
    return getStops(ids, 0, 1);
}

export function arenaToString(arena: Arena): ArenaString[] {
    switch (arena.kind) {
        case "UnitArena":
            return [{ string: "1",  id: arena.id }];
        case "NatArena":
            return [{ string: "Nat", id: arena.id }];
        case "FunctionArena":
            return [stringToArenaString("("), ...arenaToString(arena.parameter), stringToArenaString("\u21D2"), ...arenaToString(arena.result), stringToArenaString(")")];
        case "ProductArena":
            return [stringToArenaString("("), ...arenaToString(arena.left), stringToArenaString("\u2297"), ...arenaToString(arena.right), stringToArenaString(")")];
        default:
            throw new Error(`Unsupported arena: ${(arena as any).kind}`);
    }
}

// === Arena tree ===


function complementOP(op: OP): OP {
    return op === "opponent" ? "proponent" : "opponent";
}

export function complementTree(tree: ArenaTree): ArenaTree {
    return {
        label: tree.label,
        ids: tree.ids,
        aggregate: tree.aggregate,
        qa: tree.qa,
        op: complementOP(tree.op),
        children: tree.children?.map(complementTree) ?? []
    };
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
            return { label: unitLabel, ids: [arena.id], qa: "answer", op: "proponent" };
        case "NatArena":
            return { label: "n", ids: [arena.id], aggregate: true, qa: "answer", op: "proponent" };
        case "FunctionArena":
            const fromTree = complementTree(arenaToTree(arena.parameter));
            const toTree = arenaToTree(arena.result);
            appendChild(fromTree, toTree);
            fromTree.leaning = "right";
            fromTree.qa = "question";
            return {
                label: unitLabel,
                children: [fromTree],
                leaning: "left",
                qa: "answer",
                op: "proponent",
            };
        case "ProductArena":
            const leftTree = arenaToTree(arena.left);
            const rightTree = arenaToTree(arena.right);
            return {
                label: `<${leftTree.label}, ${rightTree.label}>`,
                ids: leftTree.ids === undefined && rightTree.ids === undefined ? undefined : [
                    leftTree.ids?.length === 1 ? leftTree.ids[0] : leftTree.ids,
                    rightTree.ids?.length === 1 ? rightTree.ids[0] : rightTree.ids,
                ],
                children: [...leftTree.children ?? [], ...rightTree.children ?? []],
                qa: "answer",
                op: "proponent",
                aggregate: leftTree.aggregate || rightTree.aggregate
            };
        default:
            throw new Error(`Unsupported arena: ${(arena as any).kind}`);
    }
}

// === Arena Vis ===

export function getArenaLabelParts(tree: Pick<ArenaTree, "label" | "ids">): ArenaLabelPart[] {
    function positionalIds(part: ArenaId | ArenaIds | undefined): (ArenaId | undefined)[] {
        return Array.isArray(part) ? part.flatMap(positionalIds) : [part];
    }

    const ids = positionalIds(tree.ids);
    let position = 0;
    return tree.label.split(/(n|\(\)|\*)/).filter(Boolean).flatMap((text): ArenaLabelPart[] => {
        if (text !== "n" && text !== "()" && text !== "*") {
            return [{ text }];
        }
        const id = ids[position++];
        return text === "n" && id !== undefined ?
            [{ text }, { text: `${id}`, subscript: true }] : [{ text }];
    });
}

function getChildren(root: ArenaTree): ArenaTree[] {
    const children = root.children ?? [];
    // Force a single child to lean left or right.
    if (root.leaning === "left") {
        return [...children, { label: "", qa: "answer", op: "proponent" }];
    }
    if (root.leaning === "right") {
        return [{ label: "", qa: "answer", op: "proponent" }, ...children];
    }
    return children;
}

export function getArenaBackgroundRegions(layoutNodes: d3.HierarchyPointNode<ArenaTree>[], padding: number) {
    function sourceIds(part: ArenaId | ArenaIds | undefined): ArenaId[] {
        if (Array.isArray(part)) {
            return part.flatMap(sourceIds);
        }
        return part === undefined ? [] : [part];
    }

    return layoutNodes
        .filter(node => node.data.label !== "" && sourceIds(node.data.ids).length > 0)
        .map(node => {
            const ownedIds = new Set(sourceIds(node.data.ids));
            const subtree: d3.HierarchyPointNode<ArenaTree>[] = [];

            function visit(child: d3.HierarchyPointNode<ArenaTree>) {
                const childIds = sourceIds(child.data.ids);
                if (child.data.label === "" || childIds.length === 0 ||
                    childIds.some(id => !ownedIds.has(id))) {
                    return;
                }
                subtree.push(child);
                child.children?.forEach(visit);
            }

            visit(node);
            const x = d3.min(subtree, child => child.x)! - padding;
            const y = d3.min(subtree, child => child.y)! - padding;

            return {
                ids: node.data.ids!,
                x,
                y,
                width: d3.max(subtree, child => child.x)! + padding - x,
                height: d3.max(subtree, child => child.y)! + padding - y,
            };
        })
        .sort((first, second) =>
            second.width * second.height - first.width * first.height
        );
}

let nextVisualizationId = 1;

export function visArena(arena: Arena) {
    const arenaTree = arenaToTree(arena);
    const hierarchy = d3.hierarchy(arenaTree, getChildren);
    const nodeRadius = 40;
    const fontSize = 20;
    const fontFamily = getComputedStyle(document.body).fontFamily;
    const playerColors: Record<OP, string> = {
        proponent: "#0072b2",
        opponent: "#d55e00",
    };

    const root = d3.tree<ArenaTree>()
        .nodeSize([nodeRadius * 2 + 24, nodeRadius * 2 + 36])(hierarchy);
    const layoutNodes = root.descendants();
    const left = d3.min(layoutNodes, node => node.x)!;
    const right = d3.max(layoutNodes, node => node.x)!;
    const margin = nodeRadius + 24;
    const width = Math.max(800, right - left + margin * 2);
    const legendHeight = 56;
    const height = Math.max(400, d3.max(layoutNodes, node => node.y)! + margin * 2) + legendHeight;
    const center = (left + right) / 2;

    const svg = d3.create("svg")
        .attr("viewBox", `${center - width / 2} ${-margin} ${width} ${height}`)
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", `Arena for ${arenaToString(arena).map(piece => piece.string).join("")}`)
        .style("max-width", "100%")
        .style("height", "auto");

    const padding = nodeRadius + 8;
    const regions = getArenaBackgroundRegions(layoutNodes, padding);

    const visualizationId = nextVisualizationId++;
    const gradientPrefix = `arena-background-${visualizationId}`;
    const arrowMarkerId = `arena-edge-arrow-${visualizationId}`;
    const defs = svg.append("defs");
    const gradients = defs
        .selectAll("linearGradient")
        .data(regions)
        .join("linearGradient")
        .attr("id", (region, index) => `${gradientPrefix}-${index}`)
        .attr("x1", "0%")
        .attr("y1", "0%")
        .attr("x2", "100%")
        .attr("y2", "0%");
    gradients.selectAll("stop")
        .data(region => getArenaColorStops(region.ids))
        .join("stop")
        .attr("offset", stop => stop.offset)
        .attr("stop-color", stop => stop.color);

    const arrowMarker = defs.append("marker")
        .attr("id", arrowMarkerId)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 9)
        .attr("refY", 0)
        .attr("markerWidth", 10)
        .attr("markerHeight", 10)
        .attr("markerUnits", "userSpaceOnUse")
        .attr("orient", "auto");
    arrowMarker.append("path")
        .attr("d", "M0,-4L10,0L0,4Z")
        .attr("fill", "#000");

    svg.append("g")
        .attr("class", "arena-backgrounds")
        .attr("pointer-events", "none")
        .selectAll("rect")
        .data(regions)
        .join("rect")
        .attr("data-arena-ids", region => JSON.stringify(region.ids))
        .attr("x", region => region.x)
        .attr("y", region => region.y)
        .attr("width", region => region.width)
        .attr("height", region => region.height)
        .attr("rx", 8)
        .attr("fill", (region, index) => `url(#${gradientPrefix}-${index})`);

    const group = svg.append("g");

    group.selectAll("path")
        .data(root.links().filter(link =>
            link.source.data.label !== "" &&
            link.target.data.label !== ""
        ))
        .join("path")
        .attr("d", ({ source, target }) => {
            const distance = Math.hypot(target.x - source.x, target.y - source.y);
            const directionX = (target.x - source.x) / distance;
            const directionY = (target.y - source.y) / distance;
            const squareOffset = nodeRadius / Math.max(Math.abs(directionX), Math.abs(directionY));
            const sourceOffset = source.data.qa === "question" ? squareOffset : nodeRadius;
            const targetOffset = target.data.qa === "question" ? squareOffset : nodeRadius;
            return `M${source.x + directionX * sourceOffset},${source.y + directionY * sourceOffset}` +
                `L${target.x - directionX * targetOffset},${target.y - directionY * targetOffset}`;
        })
        .attr("stroke", "#000")
        .attr("stroke-width", 2.5)
        .attr("marker-end", `url(#${arrowMarkerId})`)
        .attr("fill", "none");

    const nodes = group.selectAll("g")
        .data(root.descendants().filter(node => node.data.label !== ""))
        .join("g")
        .attr("transform", node => `translate(${node.x},${node.y})`);

    nodes.filter(node => node.data.qa === "answer")
        .append("circle")
        .attr("r", nodeRadius);
    nodes.filter(node => node.data.qa === "question")
        .append("rect")
        .attr("x", -nodeRadius)
        .attr("y", -nodeRadius)
        .attr("width", nodeRadius * 2)
        .attr("height", nodeRadius * 2);

    const aggregateNodes = nodes.filter(node => node.data.aggregate === true);
    const innerRadius = nodeRadius - 6;
    aggregateNodes.filter(node => node.data.qa === "answer")
        .append("circle")
        .attr("class", "aggregate-outline")
        .attr("r", innerRadius);
    aggregateNodes.filter(node => node.data.qa === "question")
        .append("rect")
        .attr("class", "aggregate-outline")
        .attr("x", -innerRadius)
        .attr("y", -innerRadius)
        .attr("width", innerRadius * 2)
        .attr("height", innerRadius * 2);

    nodes.selectAll<SVGCircleElement | SVGRectElement, d3.HierarchyPointNode<ArenaTree>>("circle, rect")
        .attr("fill", "none")
        .attr("stroke", node => playerColors[node.data.op])
        .attr("stroke-width", 2);
    nodes.append("text")
        .attr("y", 0)
        .attr("dominant-baseline", "middle")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", fontSize)
        .selectAll("tspan")
        .data(node => getArenaLabelParts(node.data))
        .join("tspan")
        .attr("baseline-shift", part => part.subscript ? "sub" : "baseline")
        .attr("font-size", part => part.subscript ? "70%" : null)
        .text(part => part.text);

    const legend = svg.append("g")
        .attr("class", "arena-legend")
        .attr("transform", `translate(${center + width / 2 - 300},${height - margin - legendHeight + 16})`)
        .attr("font-family", fontFamily)
        .attr("font-size", 12);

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
        .data<OP>(["proponent", "opponent"])
        .join("g")
        .attr("class", "player-key")
        .attr("transform", (player, index) => `translate(${index * 98},22)`);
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

    return svg.node()!;
}