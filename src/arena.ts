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

export type AddLabel = {
    kind: "add",
    left: Label,
    right: Label,
}

export type Label = UnitLabel | LiteralLabel | NatVarLabel | PairLabel | AddLabel;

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

export type ArenaLayoutNode = ArenaTree & { spacer?: true };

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
                arenaString: [{ string: "\u{1D7D9}", path }],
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

export function hasSubArenaNodes(arena: Arena): boolean {
    switch (arena.kind) {
        case "UnitArena":
        case "NatArena":
            return false;
        case "FunctionArena":
            return true;
        case "ProductArena":
            return hasSubArenaNodes(arena.left) || hasSubArenaNodes(arena.right);
        default:
            return assertNever(arena);
    }
}

// === Arena Vis ===

export const syntaxFontSize = 24;

export const visConfig = {
    nodeRadius: 27,
    innerRadius: 21,
    fontSize: 16,
    highlightedVarFontScale: 1.4,
    highlightedVarBackground: "#ffeb3b",
    unplayedNodeRadius: 20,
    unplayedInnerRadius: 14,
    unplayedFontSize: 12,
    unplayedPairGap: 10,
    debugFontSize: 10,
    regionPadding: 31,
    regionTopPeak: 10,
    regionShoulderLift: 2,
    regionBottomOutset: 5,
    regionMinGap: 5,
    regionCornerRadius: 13,
    nodeSizeX: 90,
    nodeSizeY: 78,
    orderStep: 78,
    margin: 24,
    treeGap: 44,
    arrowGap: 28,
    sequenceGap: 48,
    headerFontSize: syntaxFontSize,
    headerBoxHeight: Math.round(syntaxFontSize * 7 / 6),
    headerHighlightPaddingX: 2,
    headerBoxRadius: 3,
    headerGap: 20,
    sectionTitleFontSize: 16,
    edgeStrokeWidth: 2,
    nodeStrokeWidth: 2.5,
    rowDividerStrokeWidth: 2,
    rowDividerDashArray: "10 10",
    rowDividerOpacity: 0.10,
    arrowMarkerSize: 9,
    legendHeight: 56,
    legendFontSize: 12,
    unplayedOpacity: 0.25,
    playerColors: {
        proponent: "#0072b2",
        opponent: "#d55e00",
    } as Record<OP, string>,
} as const;

if (typeof document !== "undefined") {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--syntax-font-size", `${syntaxFontSize}px`);
    rootStyle.setProperty("--arena-highlight-padding-x", `${visConfig.headerHighlightPaddingX}px`);
    rootStyle.setProperty("--arena-highlight-radius", `${visConfig.headerBoxRadius}px`);
    rootStyle.setProperty("--vis-title-font-size", `${visConfig.sectionTitleFontSize}px`);
}

export type ArenaBackgroundRegion = {
    path: ArenaPath;
    x: number;
    y: number;
    width: number;
    height: number;
};

// Generates a smooth, softly rounded triangular SVG path around a region's bounding box.
export function arenaRegionPath(region: Pick<ArenaBackgroundRegion, "x" | "y" | "width" | "height">): string {
    const { regionTopPeak, regionShoulderLift, regionBottomOutset, regionCornerRadius } = visConfig;
    const { x, y, width, height } = region;
    const cx = x + width / 2;
    const topY = y - regionShoulderLift;
    const bottomY = y + height + 1;
    const vertices: [number, number][] = [
        [cx, y - regionTopPeak],
        [x + width - 1, topY],
        [x + width + regionBottomOutset, bottomY],
        [x - regionBottomOutset, bottomY],
        [x + 1, topY],
    ];

    const n = vertices.length;
    const segments: string[] = [];
    for (let i = 0; i < n; i++) {
        const prev = vertices[(i + n - 1) % n];
        const curr = vertices[i];
        const next = vertices[(i + 1) % n];

        const inDx = prev[0] - curr[0];
        const inDy = prev[1] - curr[1];
        const inLen = Math.hypot(inDx, inDy) || 1;
        const outDx = next[0] - curr[0];
        const outDy = next[1] - curr[1];
        const outLen = Math.hypot(outDx, outDy) || 1;

        const maxCorner = Math.min(regionCornerRadius, width * 0.24);
        const rIn = Math.min(maxCorner, inLen * 0.42);
        const rOut = Math.min(maxCorner, outLen * 0.42);
        const startX = curr[0] + (inDx / inLen) * rIn;
        const startY = curr[1] + (inDy / inLen) * rIn;
        const endX = curr[0] + (outDx / outLen) * rOut;
        const endY = curr[1] + (outDy / outLen) * rOut;

        segments.push(i === 0 ? `M${startX},${startY}` : `L${startX},${startY}`);
        segments.push(`Q${curr[0]},${curr[1]} ${endX},${endY}`);
    }
    segments.push("Z");
    return segments.join("");
}

export function nodeBorderOffset(
    qa: QA,
    directionX: number,
    directionY: number,
    radius: number = visConfig.nodeRadius,
): number {
    if (qa === "question") {
        return radius / Math.max(Math.abs(directionX), Math.abs(directionY));
    }
    return radius;
}

const backgroundPalette = d3.schemePastel2.filter(color =>
    !["#cbd5e8", "#fff2ae"].includes(color)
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

export type ArenaPathIndex = {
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

export function buildDisplayVarMap(labels: Iterable<Label>): Map<VarIndex, number> {
    const varMap = new Map<VarIndex, number>();
    const visit = (label: Label): void => {
        switch (label.kind) {
            case "unit":
            case "literal":
                return;
            case "natVar":
                if (!varMap.has(label.index)) {
                    varMap.set(label.index, varMap.size);
                }
                return;
            case "pair":
            case "add":
                visit(label.left);
                visit(label.right);
                return;
            default:
                assertNever(label);
        }
    };
    for (const label of labels) {
        visit(label);
    }
    return varMap;
}

export function getLabelParts(label: Label, varMap?: ReadonlyMap<VarIndex, number>): ArenaLabelPart[] {
    switch (label.kind) {
        case "unit":
        case "literal":
            return [{ text: String(label.value) }];
        case "natVar":
            return [{ text: "n" }, { text: String(varMap?.get(label.index) ?? label.index), subscript: true }];
        case "pair":
            return [
                { text: "<" },
                ...getLabelParts(label.left, varMap),
                { text: ", " },
                ...getLabelParts(label.right, varMap),
                { text: ">" },
            ];
        case "add":
            return [
                ...getLabelParts(label.left, varMap),
                { text: " + " },
                ...getLabelParts(label.right, varMap),
            ];
        default:
            return assertNever(label);
    }
}

export function labelToString(label: Label): string {
    return getLabelParts(label).filter(part => !part.subscript).map(part => part.text).join("");
}

export type LabelToken =
    | { kind: "text"; text: string }
    | { kind: "var"; base: string; subscript: string; varIndex: VarIndex };

export function getLabelTokens(
    label: Label,
    varMap?: ReadonlyMap<VarIndex, number>,
): LabelToken[] {
    switch (label.kind) {
        case "unit":
        case "literal":
            return [{ kind: "text", text: String(label.value) }];
        case "natVar":
            return [{
                kind: "var",
                base: "n",
                subscript: String(varMap?.get(label.index) ?? label.index),
                varIndex: label.index,
            }];
        case "pair":
            return [
                { kind: "text", text: "<" },
                ...getLabelTokens(label.left, varMap),
                { kind: "text", text: ", " },
                ...getLabelTokens(label.right, varMap),
                { kind: "text", text: ">" },
            ];
        case "add":
            return [
                ...getLabelTokens(label.left, varMap),
                { kind: "text", text: " + " },
                ...getLabelTokens(label.right, varMap),
            ];
        default:
            return assertNever(label);
    }
}

export function renderNodeLabelText(
    textEl: d3.Selection<SVGTextElement, unknown, null, undefined>,
    label: Label,
    varMap: ReadonlyMap<VarIndex, number> | undefined,
    scopeKey: string | number = 0,
): void {
    for (const token of getLabelTokens(label, varMap)) {
        if (token.kind === "text") {
            textEl.append("tspan")
                .attr("baseline-shift", "baseline")
                .text(token.text);
        } else {
            const varSpan = textEl.append("tspan")
                .attr("class", "label-var")
                .attr("data-var-key", `${scopeKey}:${token.varIndex}`)
                .attr("baseline-shift", "baseline")
                .text(token.base);
            varSpan.append("tspan")
                .attr("baseline-shift", "sub")
                .attr("font-size", "70%")
                .text(token.subscript);
        }
    }
}

export function bindLinkedVarHighlights(
    svg: d3.Selection<SVGSVGElement, undefined, null, undefined>,
): void {
    const svgNode = svg.node();
    if (!svgNode) return;

    const groups = new Map<string, SVGTSpanElement[]>();
    for (const span of svgNode.querySelectorAll<SVGTSpanElement>("tspan.label-var[data-var-key]")) {
        const key = span.dataset.varKey;
        if (!key) continue;
        const list = groups.get(key);
        if (list) {
            list.push(span);
        } else {
            groups.set(key, [span]);
        }
    }

    const scale = visConfig.highlightedVarFontScale;
    const highlightBg = visConfig.highlightedVarBackground;
    const svgNs = "http://www.w3.org/2000/svg";
    const highlightRects = new Map<SVGTSpanElement, SVGRectElement>();

    const removeHighlightRect = (span: SVGTSpanElement) => {
        const existing = highlightRects.get(span);
        if (existing) {
            existing.remove();
            highlightRects.delete(span);
        }
    };

    const showHighlightRect = (span: SVGTSpanElement) => {
        removeHighlightRect(span);
        const textEl = span.parentElement;
        const nodeGroup = textEl?.parentElement;
        if (!(textEl instanceof SVGTextElement) || !(nodeGroup instanceof SVGGElement)) return;
        const ctm = nodeGroup.getScreenCTM();
        if (!ctm) return;
        const inv = ctm.inverse();

        const rects = [span.getBoundingClientRect()];
        for (const child of span.querySelectorAll("tspan")) {
            rects.push(child.getBoundingClientRect());
        }
        const left = Math.min(...rects.map(r => r.left));
        const top = Math.min(...rects.map(r => r.top));
        const right = Math.max(...rects.map(r => r.right));
        const bottom = Math.max(...rects.map(r => r.bottom));
        if (right <= left || bottom <= top) return;

        const p1 = new DOMPoint(left, top).matrixTransform(inv);
        const p2 = new DOMPoint(right, bottom).matrixTransform(inv);
        const rawW = p2.x - p1.x;
        const rawH = p2.y - p1.y;
        // KaTeX_Main reports tall math ascender/descender headroom above lowercase `n` and below subscripts;
        // trim vertical ascent/descent excess so the highlight box hugs `n_i` tightly.
        const trimTop = rawH * 0.24;
        const trimBottom = rawH * 0.14;
        const padX = 2.5;
        const x = p1.x - padX;
        const y = p1.y + trimTop;
        const width = rawW + padX * 2;
        const height = Math.max(4, rawH - trimTop - trimBottom);

        const bgRect = document.createElementNS(svgNs, "rect");
        bgRect.setAttribute("class", "label-var-highlight-bg");
        bgRect.setAttribute("x", String(x));
        bgRect.setAttribute("y", String(y));
        bgRect.setAttribute("width", String(width));
        bgRect.setAttribute("height", String(height));
        bgRect.setAttribute("rx", "3");
        bgRect.setAttribute("fill", highlightBg);
        bgRect.setAttribute("pointer-events", "none");

        nodeGroup.insertBefore(bgRect, textEl);
        highlightRects.set(span, bgRect);
    };

    const setHighlighted = (spans: readonly SVGTSpanElement[], active: boolean) => {
        for (const span of spans) {
            span.classList.toggle("label-var-highlighted", active);
            if (active) {
                span.setAttribute("font-size", `${scale}em`);
            } else {
                span.removeAttribute("font-size");
                removeHighlightRect(span);
            }
        }
        if (active) {
            for (const span of spans) {
                showHighlightRect(span);
            }
        }
    };

    for (const spans of groups.values()) {
        if (spans.length < 2) continue;

        for (const span of spans) {
            span.classList.add("label-var-linked");

            // If this variable is the sole token in its node's label, let hovering anywhere
            // inside the node's shape also trigger linked highlighting.
            const textEl = span.parentElement;
            const nodeGroup = textEl?.parentElement;
            const isSoleToken = textEl !== null && textEl.childElementCount === 1;
            const trigger: Element = isSoleToken && nodeGroup ? nodeGroup : span;

            if (trigger === nodeGroup) {
                nodeGroup.classList.add("label-var-linked-node");
                for (const shape of nodeGroup.querySelectorAll<SVGElement>("circle, rect")) {
                    shape.setAttribute("pointer-events", "all");
                }
            }

            trigger.addEventListener("mouseenter", () => setHighlighted(spans, true));
            trigger.addEventListener("mouseleave", () => setHighlighted(spans, false));
        }
    }
}

export function buildArenaHierarchy<T extends ArenaLayoutNode>(
    root: T,
    emptyNode: T,
): d3.HierarchyNode<T> {
    const hasSiblings = new WeakSet<T>();
    const markSiblings = (node: T) => {
        const children = (node.children ?? []) as T[];
        if (children.length > 1) {
            for (const child of children) {
                hasSiblings.add(child);
            }
        }
        children.forEach(markSiblings);
    };
    markSiblings(root);

    return d3.hierarchy<T>(root, node => {
        const children = (node.children ?? []) as T[];
        // Only lean a single child when this node itself has no siblings,
        // avoiding bloated spacer gaps in multi-branch or repeated trees.
        if (children.length === 1 && !hasSiblings.has(node)) {
            if (node.leaning === "left") {
                return [...children, emptyNode];
            }
            if (node.leaning === "right") {
                return [emptyNode, emptyNode, ...children];
            }
        }
        return children;
    });
}

export function layoutArenaTree<T extends ArenaLayoutNode>(
    root: T,
    emptyNode: T,
    separation: (a: d3.HierarchyPointNode<T>, b: d3.HierarchyPointNode<T>) => number =
        (a, b) => (a.parent === b.parent ? 1 : 1.15),
): d3.HierarchyPointNode<T> {
    const { nodeSizeX, nodeSizeY } = visConfig;
    const hierarchy = buildArenaHierarchy(root, emptyNode);
    // Using d3.tree (Reingold-Tilford "tidy" tree layout) with customizable node separation.
    return d3.tree<T>()
        .nodeSize([nodeSizeX, nodeSizeY])
        .separation(separation)(hierarchy);
}

// Draw background regions corresponding to arena paths for base arena graphs.
// Nodes at the same tree level (depth) with the same arena path share a single background region.
export function getArenaBackgroundRegions<T extends ArenaLayoutNode>(
    layoutNodes: d3.HierarchyPointNode<T>[],
    padding: number | ((node: T) => number),
    paths: ArenaPathIndex,
): ArenaBackgroundRegion[] {
    const padOf = typeof padding === "function" ? padding : () => padding;

    function matchedIds(path: ArenaPath): number[] {
        return getArenaPathSegments(path, paths).flatMap(segment => {
            const id = paths.getId(segment.path);
            return id === undefined ? [] : [id];
        });
    }

    const groups = new Map<string, { path: ArenaPath; nodes: d3.HierarchyPointNode<T>[] }>();
    for (const node of layoutNodes) {
        if (node.data.spacer || matchedIds(node.data.path).length === 0) {
            continue;
        }
        const key = `${node.depth}:${Math.round(node.y)}:${node.data.path.join("/")}`;
        const existing = groups.get(key);
        if (existing) {
            existing.nodes.push(node);
        } else {
            groups.set(key, { path: node.data.path, nodes: [node] });
        }
    }

    return [...groups.values()]
        .map(({ path, nodes }) => {
            const ownedIds = new Set(matchedIds(path));
            const subtree: d3.HierarchyPointNode<T>[] = [];
            const seen = new Set<d3.HierarchyPointNode<T>>();

            function visit(child: d3.HierarchyPointNode<T>) {
                if (seen.has(child)) return;
                const childIds = matchedIds(child.data.path);
                if (child.data.spacer || childIds.length === 0 ||
                    childIds.some(id => !ownedIds.has(id))) {
                    return;
                }
                seen.add(child);
                subtree.push(child);
                child.children?.forEach(visit);
            }

            nodes.forEach(visit);
            const x = d3.min(subtree, child => child.x - padOf(child.data))!;
            const y = d3.min(subtree, child => child.y - padOf(child.data))!;
            const right = d3.max(subtree, child => child.x + padOf(child.data))!;
            const bottom = d3.max(subtree, child => child.y + padOf(child.data))!;

            return {
                path,
                x,
                y,
                width: right - x,
                height: bottom - y,
            };
        })
        .sort((first, second) =>
            second.width * second.height - first.width * first.height
        );
}

export type HeaderToken = {
    text: string;
    x: number;
    width: number;
    path?: ArenaPath;
};

export type EdgePoint = [number, number];

export const arenaEdgeLine = d3.line<EdgePoint>()
    .x(point => point[0])
    .y(point => point[1])
    .curve(d3.curveBasis);

export type PositionedGraphNode<T extends ArenaTree = ArenaTree> = {
    x: number;
    y: number;
    data: T;
};

export type RoutedEdgeGeometry = {
    points: EdgePoint[];
    d: string;
    curved: boolean;
    minX: number;
    maxX: number;
};

export type PositionedArenaNode = PositionedGraphNode<ArenaTree>;

export type RoutedArenaEdge = RoutedEdgeGeometry & {
    source: PositionedArenaNode;
    target: PositionedArenaNode;
};

export type ArenaLayout = {
    nodes: PositionedArenaNode[];
    regions: ArenaBackgroundRegion[];
    headerTokens: HeaderToken[];
    edges: RoutedArenaEdge[];
    minX: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
};

export function estimateHeaderTokenWidth(text: string, isHighlighted: boolean): number {
    const f = visConfig.headerFontSize;
    const highlightPad = isHighlighted ? visConfig.headerHighlightPaddingX * 2 : 0;
    if (text === "(" || text === ")") return Math.ceil(f * 0.44);
    if (text === "\u21D2" || text === "\u2297" || text === "\u2192") return Math.ceil(f * 1.05);
    if (text === "\u{1D7D9}") return Math.ceil(f * 0.56) + highlightPad;
    if (text === "Nat") return Math.ceil(f * 1.7) + highlightPad;
    return Math.ceil(text.length * f * 0.62) + highlightPad;
}

export type ArenaBlockLayout<T> = {
    tokens: HeaderToken[];
    nodeMinX: number;
    nodeMaxX: number;
    textMinX: number;
    textMaxX: number;
    nodes: T[];
};

export function shiftArenaBlock<T>(
    block: ArenaBlockLayout<T>,
    dx: number,
    shiftNodeX: (node: T, dx: number) => void,
): void {
    for (const token of block.tokens) token.x += dx;
    for (const node of block.nodes) shiftNodeX(node, dx);
    block.nodeMinX += dx;
    block.nodeMaxX += dx;
    block.textMinX += dx;
    block.textMaxX += dx;
}

// Recursively lays out arena syntax header tokens and node x-positions so every arena
// component aligns directly above the column of nodes belonging to it.
export function layoutArenaColumns<T>(
    arena: Arena,
    rootPath: ArenaPath,
    paths: ArenaPathIndex,
    placeColumn: (columnPaths: readonly ArenaPath[], cx: number) => { nodes: T[]; maxWidth: number },
    shiftNodeX: (node: T, dx: number) => void,
): ArenaBlockLayout<T> {
    const { arrowGap } = visConfig;

    const layoutBlock = (
        current: Arena,
        path: ArenaPath,
        ownedProductPath?: ArenaPath,
    ): ArenaBlockLayout<T> => {
        if (!hasSubArenaNodes(current)) {
            const pieces = arenaToStringAndTree(current, path).arenaString;
            const rawTokens: HeaderToken[] = [];
            let cursor = 0;
            for (const piece of pieces) {
                const isHighlighted = piece.path !== undefined && paths.getId(piece.path) !== undefined;
                const tokenW = estimateHeaderTokenWidth(piece.string, isHighlighted);
                if (rawTokens.length > 0) cursor += 2;
                rawTokens.push({
                    text: piece.string,
                    x: cursor + tokenW / 2,
                    width: tokenW,
                    ...(piece.path === undefined ? {} : { path: piece.path }),
                });
                cursor += tokenW;
            }
            const headerWidth = cursor;
            for (const token of rawTokens) {
                token.x -= headerWidth / 2;
            }

            const columnPaths: ArenaPath[] = ownedProductPath ? [path, ownedProductPath] : [path];
            const { nodes, maxWidth } = placeColumn(columnPaths, 0);
            const colHalf = Math.max(maxWidth, headerWidth) / 2;

            return {
                tokens: rawTokens,
                nodeMinX: -colHalf,
                nodeMaxX: colHalf,
                textMinX: -headerWidth / 2,
                textMaxX: headerWidth / 2,
                nodes,
            };
        }

        const isFunction = current.kind === "FunctionArena";
        const opSymbol = isFunction ? "\u21D2" : "\u2297";
        const opW = estimateHeaderTokenWidth(opSymbol, false);
        const parenW = estimateHeaderTokenWidth("(", false);

        let left: ArenaBlockLayout<T>;
        let right: ArenaBlockLayout<T>;
        let centerPaths: ArenaPath[] = [];

        if (current.kind === "FunctionArena") {
            left = layoutBlock(current.parameter, [...path, "param"]);
            right = layoutBlock(current.result, [...path, "result"]);
            centerPaths = [path];
        } else if (current.kind === "ProductArena") {
            const productPath = ownedProductPath ?? path;
            const leftHasSub = hasSubArenaNodes(current.left);
            const rightHasSub = hasSubArenaNodes(current.right);
            if (!leftHasSub && rightHasSub) {
                left = layoutBlock(current.left, [...path, "left"], productPath);
                right = layoutBlock(current.right, [...path, "right"]);
            } else if (leftHasSub && !rightHasSub) {
                left = layoutBlock(current.left, [...path, "left"]);
                right = layoutBlock(current.right, [...path, "right"], productPath);
            } else {
                left = layoutBlock(current.left, [...path, "left"]);
                right = layoutBlock(current.right, [...path, "right"]);
                centerPaths = [productPath];
            }
        } else {
            throw new Error(`Expected composite arena, got ${current.kind}.`);
        }

        const opTextGap = opW + 14;
        const shift = Math.max(
            left.nodeMaxX + arrowGap - right.nodeMinX,
            left.textMaxX + opTextGap - right.textMinX,
        );
        shiftArenaBlock(right, shift, shiftNodeX);

        const midNodeX = (left.nodeMaxX + right.nodeMinX) / 2;
        const opMinX = left.textMaxX + opW / 2 + 7;
        const opMaxX = right.textMinX - opW / 2 - 7;
        const opX = opMinX <= opMaxX
            ? Math.max(opMinX, Math.min(opMaxX, midNodeX))
            : (opMinX + opMaxX) / 2;

        const { nodes: centerNodes, maxWidth: centerWidth } = centerPaths.length > 0
            ? placeColumn(centerPaths, opX)
            : { nodes: [] as T[], maxWidth: 0 };

        const openParen: HeaderToken = {
            text: "(",
            x: left.textMinX - parenW / 2 - 1,
            width: parenW,
        };
        const closeParen: HeaderToken = {
            text: ")",
            x: right.textMaxX + parenW / 2 + 1,
            width: parenW,
        };
        const opToken: HeaderToken = {
            text: opSymbol,
            x: opX,
            width: opW,
        };

        return {
            tokens: [openParen, ...left.tokens, opToken, ...right.tokens, closeParen],
            nodeMinX: Math.min(left.nodeMinX, centerWidth > 0 ? opX - centerWidth / 2 : Infinity),
            nodeMaxX: Math.max(right.nodeMaxX, centerWidth > 0 ? opX + centerWidth / 2 : -Infinity),
            textMinX: openParen.x - parenW / 2,
            textMaxX: closeParen.x + parenW / 2,
            nodes: [...left.nodes, ...centerNodes, ...right.nodes],
        };
    };

    return layoutBlock(arena, rootPath);
}

export function routeGraphEdge<T extends ArenaTree>(
    source: PositionedGraphNode<T>,
    target: PositionedGraphNode<T>,
    obstacles: readonly PositionedGraphNode<T>[],
    getRadius: (node: T) => number = () => visConfig.nodeRadius,
): RoutedEdgeGeometry {
    const sourceRadius = getRadius(source.data);
    const targetRadius = getRadius(target.data);
    const hitsObstacle = (px: number, py: number, obs: PositionedGraphNode<T>): boolean => {
        const clearance = getRadius(obs.data) + 6;
        return obs.data.qa === "question"
            ? Math.max(Math.abs(obs.x - px), Math.abs(obs.y - py)) < clearance
            : Math.hypot(obs.x - px, obs.y - py) < clearance;
    };

    const sx = source.x;
    const sy = source.y;
    const tx = target.x;
    const ty = target.y;
    const dx = tx - sx;
    const dy = ty - sy;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) {
        return { points: [], d: "", curved: false, minX: sx, maxX: sx };
    }

    // Evaluates candidate waypoints through D3's curveBasis generator to check obstacle
    // clearance and compute exact horizontal bounds before emitting the D3 SVG path.
    const tryWaypoints = (points: EdgePoint[], checkObstacles = true): RoutedEdgeGeometry | undefined => {
        const sampler = d3.path();
        let curX = 0;
        let curY = 0;
        let minX = Infinity;
        let maxX = -Infinity;
        let blocked = false;

        const inspect = (x: number, y: number) => {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            if (checkObstacles && !blocked && obstacles.some(obs => hitsObstacle(x, y, obs))) {
                blocked = true;
            }
        };

        sampler.moveTo = (x, y) => {
            curX = x;
            curY = y;
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
        };
        sampler.lineTo = (x, y) => {
            const steps = 12;
            for (let step = 1; step <= steps; step++) {
                const t = step / steps;
                inspect(curX + t * (x - curX), curY + t * (y - curY));
            }
            curX = x;
            curY = y;
        };
        sampler.bezierCurveTo = (c1x, c1y, c2x, c2y, x, y) => {
            const steps = 16;
            for (let step = 1; step <= steps; step++) {
                const t = step / steps;
                const mt = 1 - t;
                const mt2 = mt * mt;
                const t2 = t * t;
                inspect(
                    mt2 * mt * curX + 3 * mt2 * t * c1x + 3 * mt * t2 * c2x + t2 * t * x,
                    mt2 * mt * curY + 3 * mt2 * t * c1y + 3 * mt * t2 * c2y + t2 * t * y,
                );
            }
            curX = x;
            curY = y;
        };

        const curve = d3.curveBasis(sampler);
        curve.lineStart();
        for (const [x, y] of points) {
            curve.point(x, y);
        }
        curve.lineEnd();

        if (blocked) {
            return undefined;
        }
        return {
            points,
            d: arenaEdgeLine(points) ?? "",
            curved: points.length > 2,
            minX,
            maxX,
        };
    };

    // 0) Straight 2-waypoint edge when unobstructed.
    const ux = dx / distance;
    const uy = dy / distance;
    const sourceOffset = nodeBorderOffset(source.data.qa, ux, uy, sourceRadius);
    const targetOffset = nodeBorderOffset(target.data.qa, ux, uy, targetRadius);
    const straight = tryWaypoints([
        [sx + ux * sourceOffset, sy + uy * sourceOffset],
        [tx - ux * targetOffset, ty - uy * targetOffset],
    ]);
    if (straight) {
        return straight;
    }

    const dirX = dx >= 0 ? 1 : -1;
    const dirY = dy >= 0 ? 1 : -1;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    // 1) 3-waypoint L-turn curves for blocked diagonals between columns:
    //    (a) horizontal exit -> corner -> vertical entry,
    //    (b) vertical exit -> corner -> horizontal entry.
    if (absDx >= sourceRadius + 12 && absDy >= targetRadius + 12) {
        const routed = tryWaypoints([
            [sx + dirX * sourceRadius, sy],
            [tx, sy],
            [tx, ty - dirY * targetRadius],
        ]);
        if (routed) {
            return routed;
        }
    }

    if (absDx >= targetRadius + 12 && absDy >= sourceRadius + 12) {
        const routed = tryWaypoints([
            [sx, sy + dirY * sourceRadius],
            [sx, ty],
            [tx - dirX * targetRadius, ty],
        ]);
        if (routed) {
            return routed;
        }
    }

    // 2) 4-waypoint tight vertical gutter: exits/enters horizontally on the side with minimal excursion.
    const baseMinX = Math.min(sx - sourceRadius, tx - targetRadius);
    const baseMaxX = Math.max(sx + sourceRadius, tx + targetRadius);
    let bestGutter: { edge: RoutedEdgeGeometry; excursion: number } | undefined;

    for (const side of [-1, 1] as const) {
        const startX = sx + side * sourceRadius;
        const endX = tx + side * targetRadius;
        const anchorX = side < 0 ? Math.min(startX, endX) : Math.max(startX, endX);
        for (let offset = 18; offset <= visConfig.nodeSizeX * 6; offset += 14) {
            const gx = anchorX + side * offset;
            const routed = tryWaypoints([
                [startX, sy],
                [gx, sy],
                [gx, ty],
                [endX, ty],
            ]);
            if (routed) {
                const excursion = Math.max(0, baseMinX - routed.minX) + Math.max(0, routed.maxX - baseMaxX);
                if (!bestGutter || excursion < bestGutter.excursion) {
                    bestGutter = { edge: routed, excursion };
                }
                break;
            }
        }
    }
    if (bestGutter) {
        return bestGutter.edge;
    }

    // 3) Fallback: angled 4-waypoint gutter if both horizontal exits are blocked.
    const nx = -uy;
    const ny = ux;
    const preferredSign = (sx >= tx ? 1 : -1) * (nx >= 0 ? 1 : -1);
    for (let mag = 28; mag <= visConfig.nodeSizeX * 6; mag += 24) {
        for (const sign of [preferredSign, -preferredSign]) {
            const w1x = sx + dx * 0.25 + sign * mag * nx;
            const w1y = sy + dy * 0.25 + sign * mag * ny;
            const w2x = sx + dx * 0.75 + sign * mag * nx;
            const w2y = sy + dy * 0.75 + sign * mag * ny;
            const startLen = Math.hypot(w1x - sx, w1y - sy) || 1;
            const sUx = (w1x - sx) / startLen;
            const sUy = (w1y - sy) / startLen;
            const sOff = nodeBorderOffset(source.data.qa, sUx, sUy, sourceRadius);
            const endLen = Math.hypot(tx - w2x, ty - w2y) || 1;
            const eUx = (tx - w2x) / endLen;
            const eUy = (ty - w2y) / endLen;
            const eOff = nodeBorderOffset(target.data.qa, eUx, eUy, targetRadius);
            const routed = tryWaypoints([
                [sx + sUx * sOff, sy + sUy * sOff],
                [w1x, w1y],
                [w2x, w2y],
                [tx - eUx * eOff, ty - eUy * eOff],
            ]);
            if (routed) {
                return routed;
            }
        }
    }

    const startX = sx - sourceRadius;
    const endX = tx - targetRadius;
    const gx = Math.min(startX, endX) - visConfig.nodeSizeX;
    return tryWaypoints([[startX, sy], [gx, sy], [gx, ty], [endX, ty]], false)!;
}

export function renderArenaHeaderTokens<T extends HeaderToken>(
    svg: d3.Selection<SVGSVGElement, undefined, null, undefined>,
    tokens: readonly T[],
    paths: ArenaPathIndex,
    headerCenterY: number | ((token: T) => number),
    fontFamily: string,
    groupClass: string,
    tokenClass: string,
): void {
    const { headerFontSize, headerBoxHeight, headerBoxRadius } = visConfig;
    const getY = typeof headerCenterY === "function" ? headerCenterY : () => headerCenterY;
    const headerGroup = svg.append("g")
        .attr("class", groupClass);
    const headerItems = headerGroup.selectAll<SVGGElement, T>("g")
        .data(tokens)
        .join("g")
        .attr("class", tokenClass)
        .attr("data-arena-path", token => token.path === undefined ? null : JSON.stringify(token.path))
        .attr("transform", token => `translate(${token.x},${getY(token)})`);
    headerItems
        .filter(token => token.path !== undefined && paths.getId(token.path) !== undefined)
        .append("rect")
        .attr("x", token => -token.width / 2)
        .attr("y", -headerBoxHeight / 2)
        .attr("width", token => token.width)
        .attr("height", headerBoxHeight)
        .attr("rx", headerBoxRadius)
        .attr("fill", token => getArenaColor(paths.getId(token.path!)!));
    headerItems.append("text")
        .attr("y", 0)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", headerFontSize)
        .attr("font-weight", "normal")
        .attr("font-style", "normal")
        .text(token => token.text);
}

// Computes column-aligned 2D coordinates for an arena tree and its syntax header:
// - Horizontal (`x`) positions align directly under each component of the arena syntax title,
//   with function `*` moves centered under their `⇒` operator and product roots under their
//   base/tensor component.
// - Vertical (`y`) positions place each tree depth `nodeSizeY` below its parent.
export function layoutArena(
    arena: Arena,
    arenaTree: ArenaTree,
    paths?: ArenaPathIndex,
): ArenaLayout {
    const {
        nodeRadius,
        regionPadding,
        regionTopPeak,
        regionBottomOutset,
        nodeSizeY,
    } = visConfig;
    const horizPad = regionPadding + regionBottomOutset;
    const resolvedPaths = paths ?? indexArenaStringPaths(arenaToStringAndTree(arena, arenaTree.path).arenaString);

    type LayoutNode = d3.HierarchyPointNode<ArenaLayoutNode>;
    const hierarchy = d3.hierarchy<ArenaLayoutNode>(arenaTree, node => node.children ?? []);
    const laidOut = d3.tree<ArenaLayoutNode>()(hierarchy);
    const layoutNodes = laidOut.descendants();
    const realNodes = layoutNodes.filter(node => !node.data.spacer);

    const hasRegion = (path: ArenaPath): boolean =>
        getArenaColorStops(path, resolvedPaths).some(stop => stop.color !== "transparent");
    const horizHalf = (node: ArenaTree): number =>
        hasRegion(node.path) ? horizPad : nodeRadius;
    const bottomExtent = (node: ArenaTree): number =>
        hasRegion(node.path) ? regionPadding + 1 : nodeRadius;

    const nodesByPath = new Map<string, LayoutNode[]>();
    for (const node of realNodes) {
        const key = node.data.path.join("/");
        const list = nodesByPath.get(key);
        if (list) {
            list.push(node);
        } else {
            nodesByPath.set(key, [node]);
        }
    }

    const block = layoutArenaColumns<LayoutNode>(
        arena,
        arenaTree.path,
        resolvedPaths,
        (columnPaths, cx) => {
            const placed: LayoutNode[] = [];
            let maxWidth = 0;
            for (const colPath of columnPaths) {
                for (const node of nodesByPath.get(colPath.join("/")) ?? []) {
                    node.x = cx;
                    maxWidth = Math.max(maxWidth, horizHalf(node.data) * 2);
                    placed.push(node);
                }
            }
            return { nodes: placed, maxWidth };
        },
        (node, dx) => { node.x += dx; },
    );

    const headerTokens = block.tokens;
    const initialMinX = Math.min(block.nodeMinX, block.textMinX);
    for (const token of headerTokens) token.x -= initialMinX;
    for (const node of realNodes) {
        node.x -= initialMinX;
        node.y = node.depth * nodeSizeY;
    }

    const regions = getArenaBackgroundRegions(layoutNodes, regionPadding, resolvedPaths);

    const nodes: PositionedArenaNode[] = [];
    const nodeMap = new Map<LayoutNode, PositionedArenaNode>();
    for (const node of realNodes) {
        const positioned: PositionedArenaNode = { x: node.x, y: node.y, data: node.data };
        nodeMap.set(node, positioned);
        nodes.push(positioned);
    }

    const edges: RoutedArenaEdge[] = [];
    for (const link of laidOut.links()) {
        if (link.source.data.spacer || link.target.data.spacer) {
            continue;
        }
        const source = nodeMap.get(link.source);
        const target = nodeMap.get(link.target);
        if (!source || !target) continue;
        const obstacles = nodes.filter(other => other !== source && other !== target);
        edges.push({
            source,
            target,
            ...routeGraphEdge(source, target, obstacles),
        });
    }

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

    return {
        nodes,
        regions,
        headerTokens,
        edges,
        minX,
        maxX,
        maxY,
        width: Math.max(horizPad * 2, maxX - minX),
        height: maxY + regionPadding + regionTopPeak,
    };
}

let nextVisualizationId = 1;

export function visArena(
    arena: Arena,
    arenaTree: ArenaTree,
    arenaString: ArenaString,
    paths = indexArenaStringPaths(arenaString),
) {
    const {
        nodeRadius,
        innerRadius,
        fontSize,
        regionPadding,
        regionTopPeak,
        margin,
        headerBoxHeight,
        sectionTitleFontSize,
        edgeStrokeWidth,
        nodeStrokeWidth,
        arrowMarkerSize,
        legendHeight,
        legendFontSize,
        playerColors,
    } = visConfig;
    const legendWidth = 300;
    const fontFamily = getComputedStyle(document.body).fontFamily;

    const layout = layoutArena(arena, arenaTree, paths);
    const titleHeight = sectionTitleFontSize + 2;
    const titleTopPad = 2;
    const titleBottomGap = 4;
    const sectionGap = 8;
    const graphTitleGap = 6;
    const arenaSyntaxTitleY = titleTopPad + titleHeight / 2;
    const headerTop = titleTopPad + titleHeight + titleBottomGap;
    const headerCenterY = headerTop + headerBoxHeight / 2;
    const arenaGraphTitleTop = headerTop + headerBoxHeight + sectionGap;
    const arenaGraphTitleY = arenaGraphTitleTop + titleHeight / 2;
    const topOffset = arenaGraphTitleTop + titleHeight + graphTitleGap + regionPadding + regionTopPeak;
    const dx = margin - layout.minX;

    const headerTokens: HeaderToken[] = layout.headerTokens.map(token => ({
        ...token,
        x: token.x + dx,
    }));
    const regions: ArenaBackgroundRegion[] = layout.regions.map(region => ({
        ...region,
        x: region.x + dx,
        y: region.y + topOffset,
    }));
    const nodeMap = new Map<PositionedArenaNode, PositionedArenaNode>();
    const positionedNodes: PositionedArenaNode[] = layout.nodes.map(node => {
        const shifted: PositionedArenaNode = { ...node, x: node.x + dx, y: node.y + topOffset };
        nodeMap.set(node, shifted);
        return shifted;
    });
    const edges: RoutedArenaEdge[] = layout.edges.map(edge => {
        const points: EdgePoint[] = edge.points.map(([x, y]) => [x + dx, y + topOffset]);
        return {
            ...edge,
            source: nodeMap.get(edge.source)!,
            target: nodeMap.get(edge.target)!,
            points,
            d: arenaEdgeLine(points) ?? "",
            minX: edge.minX + dx,
            maxX: edge.maxX + dx,
        };
    });

    const width = Math.max(legendWidth + margin * 2, layout.width + margin * 2);
    const height = Math.max(160, topOffset + layout.maxY + margin) + legendHeight;

    // == View ==
    const svg = d3.create("svg")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", `Arena for ${arenaString.map(piece => piece.string).join("")}`)
        .style("max-width", "none")
        .style("height", "auto");

    const visualizationId = nextVisualizationId++;
    const gradientPrefix = `arena-background-${visualizationId}`;
    const arrowMarkerId = `arena-edge-arrow-${visualizationId}`;
    const defs = svg.append("defs");
    const gradients = defs
        .selectAll("linearGradient")
        .data(regions)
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

    const arrowMarker = defs.append("marker")
        .attr("id", arrowMarkerId)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 9)
        .attr("refY", 0)
        .attr("markerWidth", arrowMarkerSize)
        .attr("markerHeight", arrowMarkerSize)
        .attr("markerUnits", "userSpaceOnUse")
        .attr("orient", "auto");
    arrowMarker.append("path")
        .attr("d", "M0,-4L10,0L0,4Z")
        .attr("fill", "#000");

    const sectionTitles = svg.append("g")
        .attr("class", "vis-svg-section-titles")
        .attr("font-family", fontFamily)
        .attr("font-size", sectionTitleFontSize)
        .attr("font-weight", "bold")
        .attr("fill", "currentColor");

    sectionTitles.append("text")
        .attr("x", 0)
        .attr("y", arenaSyntaxTitleY)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "start")
        .text("Arena syntax");

    sectionTitles.append("text")
        .attr("x", 0)
        .attr("y", arenaGraphTitleY)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "start")
        .text("Arena graph");

    renderArenaHeaderTokens(svg, headerTokens, paths, headerCenterY, fontFamily, "arena-headers", "arena-header-token");

    svg.append("g")
        .attr("class", "arena-backgrounds")
        .attr("pointer-events", "none")
        .selectAll("path")
        .data(regions)
        .join("path")
        .attr("data-arena-path", region => JSON.stringify(region.path))
        .attr("d", region => arenaRegionPath(region))
        .attr("fill", (_, index) => `url(#${gradientPrefix}-${index})`)
        .style("mix-blend-mode", "multiply");

    svg.append("g")
        .attr("class", "arena-edges")
        .selectAll("path")
        .data(edges)
        .join("path")
        .attr("d", edge => arenaEdgeLine(edge.points))
        .attr("stroke", "#000")
        .attr("stroke-width", edgeStrokeWidth)
        .attr("marker-end", `url(#${arrowMarkerId})`)
        .attr("fill", "none");

    const nodes = svg.append("g")
        .attr("class", "arena-nodes")
        .selectAll<SVGGElement, PositionedArenaNode>("g")
        .data(positionedNodes)
        .join("g")
        .attr("class", "arena-node")
        .attr("data-arena-path", node => JSON.stringify(node.data.path))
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

    const displayVarMap = buildDisplayVarMap(
        [...positionedNodes]
            .sort((a, b) => a.y - b.y || a.x - b.x)
            .map(node => node.data.label),
    );

    nodes.selectAll<SVGCircleElement | SVGRectElement, PositionedArenaNode>("circle, rect")
        .attr("fill", "none")
        .attr("stroke", node => playerColors[node.data.op])
        .attr("stroke-width", nodeStrokeWidth);
    nodes.append("text")
        .attr("y", 0)
        .attr("dominant-baseline", "middle")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", fontSize)
        .each(function (node) {
            renderNodeLabelText(d3.select(this), node.data.label, displayVarMap, 0);
        });

    bindLinkedVarHighlights(svg);

    // == Legend ==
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