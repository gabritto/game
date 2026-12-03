import type { TypeNode } from "./parser.js";
import * as d3 from "d3";
import { assertNever } from "./utils.ts";

export type VarIndex = number & { __brand: "VarIndex" };
var varIndex: VarIndex = 0 as VarIndex;

export function newVar(): VarIndex {
    return varIndex++ as VarIndex;
}

export type Arena =
    | { kind: "UnitArena" }
    | { kind: "NatArena" }
    | { kind: "FunctionArena"; parameter: Arena; result: Arena }
    | { kind: "ProductArena"; left: Arena; right: Arena }


type ArenaStringParts = {
    string: string;
    path?: ArenaPath; // No path means operator or brackets
};
export type ArenaString = readonly ArenaStringParts[];

type TypeStringParts = {
    string: string;
    path?: ArenaPath; // No path means operator or brackets
};

export type TypeString = readonly TypeStringParts[];

type ArenaLabelPart = {
    text: string;
    subscript?: boolean;
};

export type Leaning = "left" | "right";
export type QA = "question" | "answer";
export type OP = "opponent" | "proponent";
export type Component = "left" | "right" | "param" | "result"
export type ArenaPath = readonly Component[];

// == Labels ==
export type UnitLabel = {
    kind: "unit",
    value: "*",
}

export type LiteralLabel = {
    kind: "literal",
    value: LiteralValue,
}

export type NatVarLabel = {
    kind: "natVar",
    index: VarIndex;
}

export type PairLabel = {
    kind: "pair",
    left: Label,
    right: Label,
}

export type Label = UnitLabel | LiteralLabel | NatVarLabel | PairLabel;

export type LiteralValue = number;

// == Arena Tree ==

// Each node is a move or metamove.
export type ArenaTree = {
    label: Label;
    children?: ArenaTree[];

    path: ArenaPath;

    qa: QA;
    op: OP;
    leaning?: Leaning; // Used for display of => graphs
    aggregate?: true;
};

export const unitLabel: UnitLabel = { kind: "unit", value: "*" };

type ArenaLayoutNode = ArenaTree & { spacer?: true };

// Used for display only.
// Should be ignored.
const emptyTree: ArenaLayoutNode = {
    label: unitLabel,
    spacer: true,
    path: [],
    qa: "answer",
    op: "proponent",
};

// === Arena ===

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
            assertNever(type);
    }
}

// === Arena string and tree ===

function complementOP(op: OP): OP {
    return op === "opponent" ? "proponent" : "opponent";
}

function appendChild(tree: ArenaTree, child: ArenaTree) {
    if (!tree.children) {
        tree.children = [];
    }
    tree.children.push(child);
}

export function arenaToStringAndTree(
    arena: Arena,
    path: ArenaPath = [],
    op: OP = "proponent",
): { arenaString: ArenaString; arenaTree: ArenaTree } {
    return arenaToStringAndTreeWorker(arena, path, op);
}

export function typeToStringParts(typeNode: TypeNode, path: ArenaPath = []): TypeString {
    return typeToStringPartsWorker(typeNode, path);
}

function typeToStringPartsWorker(typeNode: TypeNode, path: ArenaPath): TypeString {
    const { sourceString } = typeNode;
    let components: [source: string | undefined, parts: TypeString][];
    switch (typeNode.kind) {
        case "UnitType":
        case "NatType": {
            const token = typeNode.kind === "NatType" ? "nat" : "unit";
            const part = { string: token, path };
            if (sourceString === undefined) return [part];
            components = [[token, [part]]];
            break;
        }
        case "FunctionType":
        case "ProductType": {
            const isFunction = typeNode.kind === "FunctionType";
            const left = isFunction ? typeNode.parameter : typeNode.left;
            const right = isFunction ? typeNode.result : typeNode.right;
            const leftParts = typeToStringPartsWorker(left, [...path, isFunction ? "param" : "left"]);
            const rightParts = typeToStringPartsWorker(right, [...path, isFunction ? "result" : "right"]);
            if (sourceString === undefined) {
                return [
                    { string: "(" },
                    ...leftParts,
                    { string: isFunction ? " -> " : " x " },
                    ...rightParts,
                    { string: ")" },
                ];
            }
            components = [[left.sourceString, leftParts], [right.sourceString, rightParts]];
            break;
        }
        default:
            return assertNever(typeNode);
    }

    const parts: TypeStringParts[] = [];
    let offset = 0;
    for (const [source, componentParts] of components) {
        if (source === undefined) return [{ string: sourceString }];
        const start = sourceString.indexOf(source, offset);
        if (start === -1) return [{ string: sourceString }];
        if (start > offset) parts.push({ string: sourceString.slice(offset, start) });
        parts.push(...componentParts);
        offset = start + source.length;
    }
    if (offset < sourceString.length) parts.push({ string: sourceString.slice(offset) });
    return parts;
}


function arenaToStringAndTreeWorker(
    arena: Arena,
    path: ArenaPath,
    op: OP,
): { arenaString: ArenaString; arenaTree: ArenaTree } {
    switch (arena.kind) {
        case "UnitArena":
            return {
                arenaString: [{ string: "1", path }],
                arenaTree: {
                    label: unitLabel,
                    path,
                    qa: "answer",
                    op,
                },
            };
        case "NatArena":
            return {
                arenaString: [{ string: "Nat", path }],
                arenaTree: {
                    label: { kind: "natVar", index: newVar() },
                    path,
                    aggregate: true,
                    qa: "answer",
                    op,
                },
            };
        case "FunctionArena":
            const parameter = arenaToStringAndTree(arena.parameter, [...path, "param"], complementOP(op));
            const result = arenaToStringAndTree(arena.result, [...path, "result"], op);
            appendChild(parameter.arenaTree, result.arenaTree);
            parameter.arenaTree.leaning = "right";
            parameter.arenaTree.qa = "question";
            return {
                arenaString: [
                    { string: "(" }, ...parameter.arenaString, { string: "\u21D2" },
                    ...result.arenaString, { string: ")" },
                ],
                arenaTree: {
                    label: unitLabel,
                    children: [parameter.arenaTree],
                    path,
                    leaning: "left",
                    qa: "answer",
                    op,
                },
            };
        case "ProductArena":
            const leftPath = [...path, "left"] as const;
            const rightPath = [...path, "right"] as const;
            const { arenaString: leftString, arenaTree: leftTree } = arenaToStringAndTree(arena.left, leftPath, op);
            const { arenaString: rightString, arenaTree: rightTree } = arenaToStringAndTree(arena.right, rightPath, op);
            return {
                arenaString: [
                    { string: "(" }, ...leftString, { string: "\u2297" }, ...rightString, { string: ")" },
                ],
                arenaTree: {
                    label: { kind: "pair", left: leftTree.label, right: rightTree.label },
                    path,
                    children: [...leftTree.children ?? [], ...rightTree.children ?? []],
                    qa: "answer",
                    op,
                    aggregate: leftTree.aggregate || rightTree.aggregate,
                },
            };
        default:
            assertNever(arena);
    }
}

export function arenaToTree(arena: Arena, path?: ArenaPath, op?: OP): ArenaTree {
    return arenaToStringAndTree(arena, path, op).arenaTree;
}

// === Arena Vis ===

const backgroundPalette = d3.schemePastel2.filter(color =>
    !["#cbd5e8"].includes(color)
).map(color => d3.interpolateRgb("#fff", color)(0.6));

export function getArenaColor(id: number): string {
    return backgroundPalette[(id - 1) % backgroundPalette.length];
}

export function renderSyntaxParts(parts: ArenaString, paths: ArenaPathIndex): DocumentFragment {
    const fragment = document.createDocumentFragment();
    for (const piece of parts) {
        const id = piece.path === undefined ? undefined : paths.getId(piece.path);
        if (id === undefined) {
            fragment.append(piece.string);
            continue;
        }
        const span = document.createElement("span");
        span.className = "arena-highlight";
        span.dataset.arenaPath = JSON.stringify(piece.path);
        span.style.backgroundColor = getArenaColor(id);
        span.textContent = piece.string;
        fragment.append(span);
    }
    return fragment;
}

export function indexArenaStringPaths(arenaString: ArenaString): ArenaPathIndex {
    const idsByPath = new Map<string, number>();
    const productPaths = new Set<string>();
    for (const { path } of arenaString) {
        if (path === undefined) continue;
        const key = path.join("/");
        if (!idsByPath.has(key)) idsByPath.set(key, idsByPath.size + 1);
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

type ArenaPathIndex = {
    getId: (path: ArenaPath) => number | undefined;
    isProduct: (path: ArenaPath) => boolean;
};

function getArenaPathSegments(path: ArenaPath, paths: ArenaPathIndex, start = 0, end = 1): { path: ArenaPath; start: number; end: number }[] {
    if (!paths.isProduct(path)) return [{ path, start, end }];
    const middle = (start + end) / 2;
    return [
        ...getArenaPathSegments([...path, "left"], paths, start, middle),
        ...getArenaPathSegments([...path, "right"], paths, middle, end),
    ];
}

export function getArenaColorStops(path: ArenaPath, paths: ArenaPathIndex): { offset: number; color: string }[] {
    return getArenaPathSegments(path, paths).flatMap(segment => {
        const id = paths.getId(segment.path);
        const color = id === undefined ? "transparent" : getArenaColor(id);
        return [{ offset: segment.start, color }, { offset: segment.end, color }];
    });
}

export function getLabelParts(label: Label): ArenaLabelPart[] {
    switch (label.kind) {
        case "unit":
        case "literal":
            return [{ text: String(label.value) }];
        case "natVar":
            return [{ text: "n" }, { text: String(label.index), subscript: true }];
        case "pair":
            return [
                { text: "<" },
                ...getLabelParts(label.left),
                { text: ", " },
                ...getLabelParts(label.right),
                { text: ">" },
            ];
        default:
            return assertNever(label);
    }
}

export function labelToString(label: Label): string {
    return getLabelParts(label).filter(part => !part.subscript).map(part => part.text).join("");
}

function getChildren(root: ArenaLayoutNode): ArenaLayoutNode[] {
    const children = root.children ?? [];
    // Force a single child to lean left or right.
    if (root.leaning === "left") {
        return [...children, emptyTree];
    }
    if (root.leaning === "right") {
        return [emptyTree, emptyTree, ...children];
    }
    return children;
}

// Draw background regions corresponding to arena paths for base arena graphs
export function getArenaBackgroundRegions(layoutNodes: d3.HierarchyPointNode<ArenaLayoutNode>[], padding: number, paths: ArenaPathIndex) {
    function matchedIds(path: ArenaPath): number[] {
        return getArenaPathSegments(path, paths).flatMap(segment => {
            const id = paths.getId(segment.path);
            return id === undefined ? [] : [id];
        });
    }

    return layoutNodes
        .filter(node => !node.data.spacer && matchedIds(node.data.path).length > 0)
        .map(node => {
            const ownedIds = new Set(matchedIds(node.data.path));
            const subtree: d3.HierarchyPointNode<ArenaLayoutNode>[] = [];

            function visit(child: d3.HierarchyPointNode<ArenaLayoutNode>) {
                const childIds = matchedIds(child.data.path);
                if (child.data.spacer || childIds.length === 0 ||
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
                path: node.data.path,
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

export function visArena(arenaTree: ArenaTree, arenaString: ArenaString, paths = indexArenaStringPaths(arenaString)) {
    const nodeRadius = 40;
    const fontSize = 20;
    const fontFamily = getComputedStyle(document.body).fontFamily;
    const playerColors: Record<OP, string> = {
        proponent: "#0072b2",
        opponent: "#d55e00",
    };
    
    const hierarchy = d3.hierarchy<ArenaLayoutNode>(arenaTree, getChildren);
    // Using d3.tree for tree layout:
    // this uses Reingold-Tilford "tidy" tree layout algorithm.
    // See https://d3js.org/d3-hierarchy/tree
    const root = d3.tree<ArenaLayoutNode>()
        .nodeSize([nodeRadius * 2 + 24, nodeRadius * 2 + 36])(hierarchy);
    const layoutNodes = root.descendants();
    const left = d3.min(layoutNodes, node => node.x)!;
    const right = d3.max(layoutNodes, node => node.x)!;
    const margin = nodeRadius + 24;
    const width = Math.max(800, right - left + margin * 2);
    const legendHeight = 56;
    const height = Math.max(400, d3.max(layoutNodes, node => node.y)! + margin * 2) + legendHeight;
    const center = (left + right) / 2;

    // == View ==
    const svg = d3.create("svg")
        .attr("viewBox", `${center - width / 2} ${-margin} ${width} ${height}`)
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", `Arena for ${arenaString.map(piece => piece.string).join("")}`)
        .style("max-width", "100%")
        .style("height", "auto");

    const padding = nodeRadius + 8;
    // TODO: make sure these are containment marks
    const regions = getArenaBackgroundRegions(layoutNodes, padding, paths);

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
        .data(region => getArenaColorStops(region.path, paths))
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
        .attr("data-arena-path", region => JSON.stringify(region.path))
        .attr("x", region => region.x)
        .attr("y", region => region.y)
        .attr("width", region => region.width)
        .attr("height", region => region.height)
        .attr("rx", 8)
        .attr("fill", (region, index) => `url(#${gradientPrefix}-${index})`);

    const group = svg.append("g");

    group.selectAll("path")
        .data(root.links().filter(link => !link.source.data.spacer && !link.target.data.spacer))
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
        .data(layoutNodes.filter(node => !node.data.spacer))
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

    nodes.selectAll<SVGCircleElement | SVGRectElement, d3.HierarchyPointNode<ArenaLayoutNode>>("circle, rect")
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
        .data(node => getLabelParts(node.data.label))
        .join("tspan")
        .attr("baseline-shift", part => part.subscript ? "sub" : "baseline")
        .attr("font-size", part => part.subscript ? "70%" : null)
        .text(part => part.text);

    // TODO: delete this once we're done debugging paths; or make it into a configurable env var
    nodes.append("text")
        .attr("class", "arena-debug-path")
        .attr("y", fontSize + 2)
        .attr("dominant-baseline", "middle")
        .attr("text-anchor", "middle")
        .attr("font-family", "monospace")
        .attr("font-size", 12)
        .attr("fill", "#555")
        .text(node => node.data.path.map(component => component[0]).join("") || "\u03B5");

    // == Legend ==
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