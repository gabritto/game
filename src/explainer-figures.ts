import * as d3 from "d3";
import { getArenaColor, nodeBorderOffset, visConfig, type OP, type QA } from "./arena.js";

function drawSubtreeTriangle(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    apexX: number,
    apexY: number,
    halfW: number,
    height: number,
    fill: string,
    stroke: string,
): void {
    const r = 5;
    const bxL = apexX - halfW;
    const bxR = apexX + halfW;
    const by = apexY + height;
    const sideLen = Math.hypot(halfW, height);
    const uxL = -halfW / sideLen;
    const uy = height / sideLen;
    const uxR = halfW / sideLen;

    const d = [
        `M${apexX},${apexY}`,
        `L${bxR - uxR * r},${by - uy * r}`,
        `Q${bxR},${by} ${bxR - r},${by}`,
        `L${bxL + r},${by}`,
        `Q${bxL},${by} ${bxL - uxL * r},${by - uy * r}`,
        "Z",
    ].join(" ");

    parent.append("path")
        .attr("d", d)
        .attr("fill", fill)
        .attr("stroke", stroke)
        .attr("stroke-width", 1.35)
        .attr("stroke-linejoin", "round");
}

function drawMathSymbol(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    x: number,
    y: number,
    base: string,
    options: {
        prime?: boolean;
        subscript?: string;
        overline?: boolean;
        fontSize?: number;
        italic?: boolean;
        fill?: string;
        anchor?: "start" | "middle" | "end";
        fontFamily: string;
    },
): void {
    const {
        prime = false,
        subscript,
        overline = false,
        fontSize = 14,
        italic = true,
        fill = "#111",
        anchor = "middle",
        fontFamily,
    } = options;

    const text = parent.append("text")
        .attr("x", x)
        .attr("y", y)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", anchor)
        .attr("font-family", fontFamily)
        .attr("font-size", fontSize)
        .attr("fill", fill);

    text.append("tspan")
        .attr("font-style", italic ? "italic" : "normal")
        .text(base);

    if (prime) {
        text.append("tspan")
            .attr("font-style", "normal")
            .text("\u2032");
    }

    if (subscript !== undefined) {
        text.append("tspan")
            .attr("font-style", "normal")
            .attr("font-size", "72%")
            .attr("dy", fontSize * 0.25)
            .text(subscript);
    }

    if (overline) {
        const lineWidth = subscript !== undefined ? fontSize * 1.15 : fontSize * 0.78;
        const x1 = anchor === "middle"
            ? x - lineWidth / 2
            : anchor === "end"
                ? x - lineWidth
                : x;
        const lineY = y - fontSize * 0.54;
        parent.append("line")
            .attr("x1", x1)
            .attr("x2", x1 + lineWidth)
            .attr("y1", lineY)
            .attr("y2", lineY)
            .attr("stroke", fill)
            .attr("stroke-width", 1.15);
    }
}

function drawRootNode(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    x: number,
    y: number,
    qa: QA,
    op: OP,
    radius: number,
    fontFamily: string,
    label?: { base: string; prime?: boolean; subscript?: string; italic?: boolean; fontSize?: number },
): void {
    const stroke = visConfig.playerColors[op];
    const g = parent.append("g")
        .attr("transform", `translate(${x},${y})`);

    if (qa === "answer") {
        g.append("circle")
            .attr("r", radius)
            .attr("fill", "#fff")
            .attr("stroke", stroke)
            .attr("stroke-width", visConfig.nodeStrokeWidth);
    } else {
        g.append("rect")
            .attr("x", -radius)
            .attr("y", -radius)
            .attr("width", radius * 2)
            .attr("height", radius * 2)
            .attr("fill", "#fff")
            .attr("stroke", stroke)
            .attr("stroke-width", visConfig.nodeStrokeWidth);
    }

    if (label) {
        drawMathSymbol(g, 0, label.subscript ? -1 : 0, label.base, {
            prime: label.prime,
            subscript: label.subscript,
            italic: label.italic ?? true,
            fontSize: label.fontSize ?? 13,
            fontFamily,
        });
    }
}

function drawSubtreeTrapezoid(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    cx: number,
    topY: number,
    topHalfW: number,
    bottomHalfW: number,
    height: number,
    fill: string,
    stroke: string,
): void {
    const rTop = 3;
    const rBot = 5;
    const txL = cx - topHalfW;
    const txR = cx + topHalfW;
    const bxL = cx - bottomHalfW;
    const bxR = cx + bottomHalfW;
    const by = topY + height;
    const sideDx = bottomHalfW - topHalfW;
    const sideLen = Math.hypot(sideDx, height) || 1;
    const uxR = sideDx / sideLen;
    const uy = height / sideLen;
    const uxL = -uxR;

    const d = [
        `M${txL + rTop},${topY}`,
        `L${txR - rTop},${topY}`,
        `Q${txR},${topY} ${txR + uxR * rTop},${topY + uy * rTop}`,
        `L${bxR - uxR * rBot},${by - uy * rBot}`,
        `Q${bxR},${by} ${bxR - rBot},${by}`,
        `L${bxL + rBot},${by}`,
        `Q${bxL},${by} ${bxL - uxL * rBot},${by - uy * rBot}`,
        `L${txL + uxL * rTop},${topY + uy * rTop}`,
        `Q${txL},${topY} ${txL + rTop},${topY}`,
        "Z",
    ].join(" ");

    parent.append("path")
        .attr("d", d)
        .attr("fill", fill)
        .attr("stroke", stroke)
        .attr("stroke-width", 1.35)
        .attr("stroke-linejoin", "round");
}

function drawPairRootNode(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    x: number,
    y: number,
    radius: number,
    iSub: string,
    jSub: string,
    fontFamily: string,
): void {
    const stroke = visConfig.playerColors.proponent;
    const g = parent.append("g")
        .attr("transform", `translate(${x},${y})`);

    g.append("circle")
        .attr("r", radius)
        .attr("fill", "#fff")
        .attr("stroke", stroke)
        .attr("stroke-width", visConfig.nodeStrokeWidth);

    const fontSize = 10.5;
    const subShift = fontSize * 0.25;
    const text = g.append("text")
        .attr("x", 0)
        .attr("y", -0.5)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", fontSize)
        .attr("fill", "#111");

    text.append("tspan").text("\u27E8");
    text.append("tspan").attr("font-style", "italic").text("m");
    text.append("tspan").attr("font-size", "72%").attr("dy", subShift).text(iSub);
    text.append("tspan").attr("dy", -subShift).text(", ");
    text.append("tspan").attr("font-style", "italic").text("m");
    text.append("tspan").text("\u2032");
    text.append("tspan").attr("font-size", "72%").attr("dy", subShift).text(jSub);
    text.append("tspan").attr("dy", -subShift).text("\u27E9");
}

function drawMinusRootLabel(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    x: number,
    y: number,
    arenaBase: string,
    arenaSub: string,
    rootBase: string,
    rootPrime: boolean,
    rootSub: string,
    fontFamily: string,
    fontSize = 11.5,
): void {
    const subShift = fontSize * 0.25;
    const text = parent.append("text")
        .attr("x", x)
        .attr("y", y)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", fontSize)
        .attr("fill", "#111");

    text.append("tspan").attr("font-style", "italic").text(arenaBase);
    text.append("tspan").attr("font-size", "72%").attr("dy", subShift).text(arenaSub);
    text.append("tspan").attr("dy", -subShift).text(" \u2216 {");
    text.append("tspan").attr("font-style", "italic").text(rootBase);
    if (rootPrime) {
        text.append("tspan").text("\u2032");
    }
    text.append("tspan").attr("font-size", "72%").attr("dy", subShift).text(rootSub);
    text.append("tspan").attr("dy", -subShift).text("}");
}

function drawTitleWithPills(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    centerX: number,
    y: number,
    parts: readonly { text: string; fill?: string; italic?: boolean; width: number }[],
    fontFamily: string,
): void {
    const totalW = parts.reduce((sum, p) => sum + p.width, 0);
    let cursor = centerX - totalW / 2;
    const boxH = 22;

    for (const part of parts) {
        const cx = cursor + part.width / 2;
        if (part.fill) {
            parent.append("rect")
                .attr("x", cursor)
                .attr("y", y - boxH / 2)
                .attr("width", part.width)
                .attr("height", boxH)
                .attr("rx", visConfig.headerBoxRadius)
                .attr("fill", part.fill);
        }
        parent.append("text")
            .attr("x", cx)
            .attr("y", y)
            .attr("dominant-baseline", "central")
            .attr("text-anchor", "middle")
            .attr("font-family", fontFamily)
            .attr("font-size", 16)
            .attr("font-style", part.italic ? "italic" : "normal")
            .attr("fill", "#111")
            .text(part.text);
        cursor += part.width;
    }
}

function drawStraightEdge(
    parent: d3.Selection<SVGGElement, undefined, null, undefined>,
    x1: number,
    y1: number,
    qa1: QA,
    r1: number,
    x2: number,
    y2: number,
    qa2: QA,
    r2: number,
    markerId: string,
): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const off1 = nodeBorderOffset(qa1, ux, uy, r1);
    const off2 = nodeBorderOffset(qa2, ux, uy, r2);
    parent.append("path")
        .attr("d", `M${x1 + ux * off1},${y1 + uy * off1}L${x2 - ux * off2},${y2 - uy * off2}`)
        .attr("fill", "none")
        .attr("stroke", "#222")
        .attr("stroke-width", 1.6)
        .attr("marker-end", `url(#${markerId})`);
}

let nextFigureId = 1;

// Static schematic figure illustrating Honda & Yoshida's two-step tree construction of A ⇒ B:
//   - Top row: input arenas A (forest of trees A₁, A₂, … with PA roots m₁, m₂, …) and B (forest B₁, B₂, B₃, …).
//   - Bottom row: A ⇒ B formed by building each Cᵢ (relabeling mᵢ to OQ, reversing O-P in Aᵢ to Āᵢ,
//     and linking mᵢ to every Bⱼ) and joining all Cᵢ's under a fresh initial PA move *.
export function visArrowConstruction(): SVGSVGElement {
    const fontFamily = getComputedStyle(document.body).fontFamily;
    const colA = getArenaColor(1);
    const colB = getArenaColor(2);
    const strokeA = d3.interpolateRgb("#444", colA)(0.45);
    const strokeB = d3.interpolateRgb("#444", colB)(0.45);
    const { proponent: proponentColor, opponent: opponentColor } = visConfig.playerColors;

    const width = 640;
    const height = 478;
    const figId = nextFigureId++;
    const arrowId = `arrow-fig-head-${figId}`;
    const mutedArrowId = `arrow-fig-muted-${figId}`;

    const svg = d3.create("svg")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", "Construction of arena A implies B from the component trees of arenas A and B")
        .style("max-width", "100%")
        .style("height", "auto");

    const defs = svg.append("defs");
    for (const [id, fill] of [[arrowId, "#222"], [mutedArrowId, "#777"]] as const) {
        defs.append("marker")
            .attr("id", id)
            .attr("viewBox", "0 -5 10 10")
            .attr("refX", 8.8)
            .attr("refY", 0)
            .attr("markerWidth", 7.5)
            .attr("markerHeight", 7.5)
            .attr("markerUnits", "userSpaceOnUse")
            .attr("orient", "auto")
            .append("path")
            .attr("d", "M0,-4L10,0L0,4Z")
            .attr("fill", fill);
    }

    const root = svg.append("g");

    // === Top row: Input arenas A and B ===
    const topGroup = root.append("g").attr("class", "figure-inputs");

    // Arena A panel
    drawTitleWithPills(topGroup, 148, 22, [
        { text: "Arena", width: 46 },
        { text: " ", width: 5 },
        { text: "A", fill: colA, italic: true, width: 22 },
    ], fontFamily);

    const aRootR = 13;
    const aTrees = [
        { x: 80, sub: "1" },
        { x: 158, sub: "2" },
    ];
    for (const tree of aTrees) {
        drawSubtreeTriangle(topGroup, tree.x, 62, 25, 62, colA, strokeA);
        drawRootNode(topGroup, tree.x, 62, "answer", "proponent", aRootR, fontFamily, {
            base: "m",
            subscript: tree.sub,
            fontSize: 12.5,
        });
        drawMathSymbol(topGroup, tree.x, 106, "A", { subscript: tree.sub, fontSize: 14, fontFamily });
    }
    topGroup.append("text")
        .attr("x", 54)
        .attr("y", 56)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "end")
        .attr("font-family", fontFamily)
        .attr("font-size", 11)
        .attr("fill", proponentColor)
        .text("PA");
    topGroup.append("text")
        .attr("x", 216)
        .attr("y", 96)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", 20)
        .attr("fill", "#666")
        .text("\u2026");

    // Arena B panel
    drawTitleWithPills(topGroup, 466, 22, [
        { text: "Arena", width: 46 },
        { text: " ", width: 5 },
        { text: "B", fill: colB, italic: true, width: 22 },
    ], fontFamily);

    const bRootR = 8;
    const bTrees = [
        { x: 384, sub: "1" },
        { x: 446, sub: "2" },
        { x: 508, sub: "3" },
    ];
    for (const tree of bTrees) {
        drawSubtreeTriangle(topGroup, tree.x, 66, 20, 56, colB, strokeB);
        drawRootNode(topGroup, tree.x, 66, "answer", "proponent", bRootR, fontFamily);
        drawMathSymbol(topGroup, tree.x, 104, "B", { subscript: tree.sub, fontSize: 13.5, fontFamily });
    }
    topGroup.append("text")
        .attr("x", 368)
        .attr("y", 62)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "end")
        .attr("font-family", fontFamily)
        .attr("font-size", 11)
        .attr("fill", proponentColor)
        .text("PA");
    topGroup.append("text")
        .attr("x", 560)
        .attr("y", 96)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", 20)
        .attr("fill", "#666")
        .text("\u2026");

    // Subtle separator / downward construction arrow
    root.append("line")
        .attr("x1", 320)
        .attr("x2", 320)
        .attr("y1", 134)
        .attr("y2", 158)
        .attr("stroke", "#555")
        .attr("stroke-width", 1.8)
        .attr("marker-end", `url(#${arrowId})`);

    // === Bottom row: Constructed Arena A => B ===
    const resultGroup = root.append("g").attr("class", "figure-result");

    drawTitleWithPills(resultGroup, 320, 180, [
        { text: "Arena", width: 46 },
        { text: " ", width: 5 },
        { text: "A", fill: colA, italic: true, width: 22 },
        { text: " \u21D2 ", width: 26 },
        { text: "B", fill: colB, italic: true, width: 22 },
    ], fontFamily);

    const starX = 320;
    const starY = 218;
    const starR = 14;
    const miY = 298;
    const miHalf = 12;
    const bInCY = miY + 56; // 354

    const ciSpecs = [
        { sub: "1", mx: 58 },
        { sub: "2", mx: 332 },
    ];

    // Edges from * to each C_i root and to the ellipsis
    const topEdges = resultGroup.append("g").attr("class", "figure-top-edges");

    // * -> m_1 (smooth curve leaving left side of * to top of m_1)
    {
        const sx = starX - starR;
        const sy = starY;
        const ex = ciSpecs[0].mx;
        const ey = miY - miHalf;
        topEdges.append("path")
            .attr("d", `M${sx},${sy} C${ex + 70},${sy} ${ex},${sy + 14} ${ex},${ey}`)
            .attr("fill", "none")
            .attr("stroke", "#222")
            .attr("stroke-width", 1.6)
            .attr("marker-end", `url(#${arrowId})`);
    }

    // * -> m_2 (straight line down to m_2)
    drawStraightEdge(topEdges, starX, starY, "answer", starR, ciSpecs[1].mx, miY, "question", miHalf, arrowId);

    // * -> ... (dashed smooth curve staying cleanly above the C_2 box before dropping to …)
    const ellipsisX = 594;
    const ellipsisY = 338;
    topEdges.append("path")
        .attr("d", `M${starX + starR},${starY} C${ellipsisX - 36},${starY} ${ellipsisX},${starY + 6} ${ellipsisX},${ellipsisY - 18}`)
        .attr("fill", "none")
        .attr("stroke", "#777")
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "5 4")
        .attr("marker-end", `url(#${mutedArrowId})`);

    // Draw each C_i box
    for (const spec of ciSpecs) {
        const ciGroup = resultGroup.append("g").attr("class", `figure-c-${spec.sub}`);
        const { mx, sub } = spec;

        // Dashed grouping box for C_i
        const boxLeft = mx - 44;
        const boxRight = mx + 214;
        const boxTop = miY - 26;
        const boxBottom = bInCY + 50 + 12;
        ciGroup.append("rect")
            .attr("x", boxLeft)
            .attr("y", boxTop)
            .attr("width", boxRight - boxLeft)
            .attr("height", boxBottom - boxTop)
            .attr("rx", 10)
            .attr("fill", "#fafafa")
            .attr("fill-opacity", 0.55)
            .attr("stroke", "#888")
            .attr("stroke-width", 1.25)
            .attr("stroke-dasharray", "5 4");

        drawMathSymbol(ciGroup, boxRight - 14, boxTop + 15, "C", {
            subscript: sub,
            fontSize: 13.5,
            fill: "#444",
            anchor: "end",
            fontFamily,
        });

        // Subtree \overline{A_i} hanging from root m_i
        drawSubtreeTriangle(ciGroup, mx, miY, 24, 66, colA, strokeA);
        drawMathSymbol(ciGroup, mx, miY + 46, "A", {
            subscript: sub,
            overline: true,
            fontSize: 13.5,
            fontFamily,
        });

        // Copy of B (B_1, B_2, B_3, …) linked from m_i
        const bOffsets = [
            { dx: 58, sub: "1" },
            { dx: 104, sub: "2" },
            { dx: 150, sub: "3" },
        ];
        const bEdgesGroup = ciGroup.append("g");
        for (const b of bOffsets) {
            const bx = mx + b.dx;
            drawSubtreeTriangle(ciGroup, bx, bInCY, 18, 50, colB, strokeB);
            drawMathSymbol(ciGroup, bx, bInCY + 34, "B", {
                subscript: b.sub,
                fontSize: 13,
                fontFamily,
            });
            drawRootNode(ciGroup, bx, bInCY, "answer", "proponent", bRootR, fontFamily);
            drawStraightEdge(bEdgesGroup, mx, miY, "question", miHalf, bx, bInCY, "answer", bRootR, arrowId);
        }

        // Ellipsis for remaining B_j's inside C_i with dashed enabling arrow from m_i
        const bEllipsisX = mx + 192;
        const bEllipsisY = bInCY + 24;
        bEdgesGroup.append("path")
            .attr("d", `M${mx + miHalf},${miY + 2} Q${mx + 148},${miY + 12} ${bEllipsisX},${bEllipsisY - 14}`)
            .attr("fill", "none")
            .attr("stroke", "#777")
            .attr("stroke-width", 1.35)
            .attr("stroke-dasharray", "4 3")
            .attr("marker-end", `url(#${mutedArrowId})`);
        ciGroup.append("text")
            .attr("x", bEllipsisX)
            .attr("y", bEllipsisY)
            .attr("dominant-baseline", "central")
            .attr("text-anchor", "middle")
            .attr("font-family", fontFamily)
            .attr("font-size", 18)
            .attr("fill", "#666")
            .text("\u2026");

        // Root m_i (relabeled OQ) drawn on top of triangle apex
        drawRootNode(ciGroup, mx, miY, "question", "opponent", miHalf, fontFamily, {
            base: "m",
            subscript: sub,
            fontSize: 12,
        });

        // Small OQ and PA annotations cleanly inside the C_i box
        ciGroup.append("text")
            .attr("x", mx - 17)
            .attr("y", miY - 8)
            .attr("dominant-baseline", "central")
            .attr("text-anchor", "end")
            .attr("font-family", fontFamily)
            .attr("font-size", 10.5)
            .attr("fill", opponentColor)
            .text("OQ");
        if (sub === "1") {
            ciGroup.append("text")
                .attr("x", mx + 43)
                .attr("y", bInCY + 1)
                .attr("dominant-baseline", "central")
                .attr("text-anchor", "end")
                .attr("font-family", fontFamily)
                .attr("font-size", 10.5)
                .attr("fill", proponentColor)
                .text("PA");
        }
    }

    // Ellipsis for remaining C_i's
    resultGroup.append("text")
        .attr("x", ellipsisX)
        .attr("y", ellipsisY)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", 22)
        .attr("fill", "#666")
        .text("\u2026");

    // Draw * root node on top of outgoing edges
    drawRootNode(resultGroup, starX, starY, "answer", "proponent", starR, fontFamily, {
        base: "*",
        italic: false,
        fontSize: 17,
    });
    resultGroup.append("text")
        .attr("x", starX + starR + 7)
        .attr("y", starY - 12)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "start")
        .attr("font-family", fontFamily)
        .attr("font-size", 11)
        .attr("fill", proponentColor)
        .text("PA");

    // === Compact Legend ===
    const legend = root.append("g")
        .attr("class", "figure-legend")
        .attr("transform", "translate(24, 450)")
        .attr("font-family", fontFamily)
        .attr("font-size", 12)
        .attr("fill", "#333");

    // PA circle
    legend.append("circle")
        .attr("cx", 6)
        .attr("cy", 0)
        .attr("r", 5.5)
        .attr("fill", "#fff")
        .attr("stroke", proponentColor)
        .attr("stroke-width", 1.8);
    legend.append("text")
        .attr("x", 18)
        .attr("y", 0)
        .attr("dominant-baseline", "central")
        .text("PA (Proponent Answer)");

    // OQ square
    legend.append("rect")
        .attr("x", 174)
        .attr("y", -5.5)
        .attr("width", 11)
        .attr("height", 11)
        .attr("fill", "#fff")
        .attr("stroke", opponentColor)
        .attr("stroke-width", 1.8);
    legend.append("text")
        .attr("x", 192)
        .attr("y", 0)
        .attr("dominant-baseline", "central")
        .text("OQ (Opponent Question)");

    // Overline A_i note
    drawMathSymbol(legend, 370, -0.5, "A", {
        subscript: "i",
        overline: true,
        fontSize: 12.5,
        fill: "#333",
        fontFamily,
    });
    legend.append("text")
        .attr("x", 381)
        .attr("y", 0)
        .attr("dominant-baseline", "central")
        .text(": O\u2013P labels reversed");

    return svg.node()!;
}

// Static schematic figure illustrating Honda & Yoshida's two-step tree construction of A ⊗ B:
//   - Top row: input arenas A (forest A₁, A₂, … with PA roots m₁, m₂, …) and B (forest B₁, B₂, … with PA roots m′₁, m′₂, …).
//   - Bottom row: forest A ⊗ B of trees Cᵢ,ⱼ (one per pair (mᵢ, m′ⱼ)), each formed by pairing the two
//     roots into a single PA root ⟨mᵢ, m′ⱼ⟩ enabling all subtrees of Aᵢ \ {mᵢ} and Bⱼ \ {m′ⱼ}.
export function visTensorConstruction(): SVGSVGElement {
    const fontFamily = getComputedStyle(document.body).fontFamily;
    const colA = getArenaColor(1);
    const colB = getArenaColor(2);
    const strokeA = d3.interpolateRgb("#444", colA)(0.45);
    const strokeB = d3.interpolateRgb("#444", colB)(0.45);
    const { proponent: proponentColor } = visConfig.playerColors;

    const width = 640;
    const height = 576;
    const figId = nextFigureId++;
    const arrowId = `tensor-fig-head-${figId}`;

    const svg = d3.create("svg")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", "Construction of tensor product arena A tensor B from the component trees of arenas A and B")
        .style("max-width", "100%")
        .style("height", "auto");

    const defs = svg.append("defs");
    defs.append("marker")
        .attr("id", arrowId)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 8.8)
        .attr("refY", 0)
        .attr("markerWidth", 7.5)
        .attr("markerHeight", 7.5)
        .attr("markerUnits", "userSpaceOnUse")
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-4L10,0L0,4Z")
        .attr("fill", "#222");

    const root = svg.append("g");

    // === Top row: Input arenas A and B ===
    const topGroup = root.append("g").attr("class", "figure-inputs");
    const topRootR = 15;

    // Arena A panel
    drawTitleWithPills(topGroup, 152, 22, [
        { text: "Arena", width: 46 },
        { text: " ", width: 5 },
        { text: "A", fill: colA, italic: true, width: 22 },
    ], fontFamily);

    for (const tree of [{ x: 84, sub: "1" }, { x: 162, sub: "2" }]) {
        drawSubtreeTriangle(topGroup, tree.x, 62, 25, 62, colA, strokeA);
        drawRootNode(topGroup, tree.x, 62, "answer", "proponent", topRootR, fontFamily, {
            base: "m",
            subscript: tree.sub,
            fontSize: 12.5,
        });
        drawMathSymbol(topGroup, tree.x, 106, "A", { subscript: tree.sub, fontSize: 14, fontFamily });
    }
    topGroup.append("text")
        .attr("x", 56)
        .attr("y", 56)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "end")
        .attr("font-family", fontFamily)
        .attr("font-size", 11)
        .attr("fill", proponentColor)
        .text("PA");
    topGroup.append("text")
        .attr("x", 220)
        .attr("y", 96)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", 20)
        .attr("fill", "#666")
        .text("\u2026");

    // Arena B panel
    drawTitleWithPills(topGroup, 482, 22, [
        { text: "Arena", width: 46 },
        { text: " ", width: 5 },
        { text: "B", fill: colB, italic: true, width: 22 },
    ], fontFamily);

    for (const tree of [{ x: 414, sub: "1" }, { x: 492, sub: "2" }]) {
        drawSubtreeTriangle(topGroup, tree.x, 62, 25, 62, colB, strokeB);
        drawRootNode(topGroup, tree.x, 62, "answer", "proponent", topRootR, fontFamily, {
            base: "m",
            prime: true,
            subscript: tree.sub,
            fontSize: 12.5,
        });
        drawMathSymbol(topGroup, tree.x, 106, "B", { subscript: tree.sub, fontSize: 14, fontFamily });
    }
    topGroup.append("text")
        .attr("x", 386)
        .attr("y", 56)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "end")
        .attr("font-family", fontFamily)
        .attr("font-size", 11)
        .attr("fill", proponentColor)
        .text("PA");
    topGroup.append("text")
        .attr("x", 550)
        .attr("y", 96)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", 20)
        .attr("fill", "#666")
        .text("\u2026");

    // Downward construction arrow
    root.append("line")
        .attr("x1", 320)
        .attr("x2", 320)
        .attr("y1", 134)
        .attr("y2", 158)
        .attr("stroke", "#555")
        .attr("stroke-width", 1.8)
        .attr("marker-end", `url(#${arrowId})`);

    // === Bottom section: Constructed Arena A ⊗ B (forest of C_{i,j} trees) ===
    const resultGroup = root.append("g").attr("class", "figure-result");

    drawTitleWithPills(resultGroup, 320, 180, [
        { text: "Arena", width: 46 },
        { text: " ", width: 5 },
        { text: "A", fill: colA, italic: true, width: 22 },
        { text: " \u2297 ", width: 26 },
        { text: "B", fill: colB, italic: true, width: 22 },
    ], fontFamily);

    const boxW = 246;
    const boxH = 144;
    const pairR = 26;
    const cols = [
        { j: "1", left: 24 },
        { j: "2", left: 292 },
    ];
    const rows = [
        { i: "1", top: 202 },
        { i: "2", top: 362 },
    ];

    for (const row of rows) {
        for (const col of cols) {
            const cijGroup = resultGroup.append("g").attr("class", `figure-c-${row.i}-${col.j}`);
            const boxLeft = col.left;
            const boxTop = row.top;
            const cx = boxLeft + boxW / 2;
            const rootY = boxTop + 36;
            const trapTopY = rootY + 46;
            const trapH = 48;
            const leftX = cx - 54;
            const rightX = cx + 54;

            // Dashed grouping box for C_{i,j}
            cijGroup.append("rect")
                .attr("x", boxLeft)
                .attr("y", boxTop)
                .attr("width", boxW)
                .attr("height", boxH)
                .attr("rx", 10)
                .attr("fill", "#fafafa")
                .attr("fill-opacity", 0.55)
                .attr("stroke", "#888")
                .attr("stroke-width", 1.25)
                .attr("stroke-dasharray", "5 4");

            drawMathSymbol(cijGroup, boxLeft + boxW - 12, boxTop + 15, "C", {
                subscript: `${row.i},${col.j}`,
                fontSize: 13,
                fill: "#444",
                anchor: "end",
                fontFamily,
            });

            // Stripped subtrees A_i \ {m_i} (left) and B_j \ {m'_j} (right)
            drawSubtreeTrapezoid(cijGroup, leftX, trapTopY, 20, 44, trapH, colA, strokeA);
            drawMinusRootLabel(cijGroup, leftX, trapTopY + 27, "A", row.i, "m", false, row.i, fontFamily);

            drawSubtreeTrapezoid(cijGroup, rightX, trapTopY, 20, 44, trapH, colB, strokeB);
            drawMinusRootLabel(cijGroup, rightX, trapTopY + 27, "B", col.j, "m", true, col.j, fontFamily);

            // Enabling edges from ⟨m_i, m'_j⟩ to children of m_i in A_i and children of m'_j in B_j
            const edgeTargets = [
                leftX - 10,
                leftX + 10,
                rightX - 10,
                rightX + 10,
            ];
            for (const tx of edgeTargets) {
                const dx = tx - cx;
                const dy = trapTopY - rootY;
                const dist = Math.hypot(dx, dy) || 1;
                const ux = dx / dist;
                const uy = dy / dist;
                cijGroup.append("path")
                    .attr("d", `M${cx + ux * pairR},${rootY + uy * pairR}L${tx},${trapTopY - 1}`)
                    .attr("fill", "none")
                    .attr("stroke", "#222")
                    .attr("stroke-width", 1.45)
                    .attr("marker-end", `url(#${arrowId})`);
            }

            // Paired PA root ⟨m_i, m'_j⟩
            drawPairRootNode(cijGroup, cx, rootY, pairR, row.i, col.j, fontFamily);

            if (row.i === "1" && col.j === "1") {
                cijGroup.append("text")
                    .attr("x", cx - pairR - 7)
                    .attr("y", rootY - 8)
                    .attr("dominant-baseline", "central")
                    .attr("text-anchor", "end")
                    .attr("font-family", fontFamily)
                    .attr("font-size", 10.5)
                    .attr("fill", proponentColor)
                    .text("PA");
            }
        }

        // Horizontal ellipsis for remaining B_j's in this row
        resultGroup.append("text")
            .attr("x", 584)
            .attr("y", row.top + boxH / 2)
            .attr("dominant-baseline", "central")
            .attr("text-anchor", "middle")
            .attr("font-family", fontFamily)
            .attr("font-size", 22)
            .attr("fill", "#666")
            .text("\u2026");
    }

    // Vertical and diagonal ellipses for remaining A_i's
    for (const col of cols) {
        resultGroup.append("text")
            .attr("x", col.left + boxW / 2)
            .attr("y", 522)
            .attr("dominant-baseline", "central")
            .attr("text-anchor", "middle")
            .attr("font-family", fontFamily)
            .attr("font-size", 20)
            .attr("fill", "#666")
            .text("\u22EE");
    }
    resultGroup.append("text")
        .attr("x", 584)
        .attr("y", 522)
        .attr("dominant-baseline", "central")
        .attr("text-anchor", "middle")
        .attr("font-family", fontFamily)
        .attr("font-size", 20)
        .attr("fill", "#666")
        .text("\u22F1");

    // === Compact Legend ===
    const legend = root.append("g")
        .attr("class", "figure-legend")
        .attr("transform", "translate(24, 554)")
        .attr("font-family", fontFamily)
        .attr("font-size", 12)
        .attr("fill", "#333");

    legend.append("circle")
        .attr("cx", 6)
        .attr("cy", 0)
        .attr("r", 5.5)
        .attr("fill", "#fff")
        .attr("stroke", proponentColor)
        .attr("stroke-width", 1.8);
    legend.append("text")
        .attr("x", 18)
        .attr("y", 0)
        .attr("dominant-baseline", "central")
        .text("PA (Proponent Answer)");

    drawSubtreeTrapezoid(legend, 184, -6, 6, 11, 12, colA, strokeA);
    legend.append("text")
        .attr("x", 202)
        .attr("y", 0)
        .attr("dominant-baseline", "central")
        .text("Subtree without its root (all labels preserved)");

    return svg.node()!;
}
