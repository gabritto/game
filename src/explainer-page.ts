import "katex/dist/katex.min.css";
import explainerHtml from "./explainer.md";
import { visArrowConstruction } from "./explainer-figures.js";
import { mountArenaVisualizer, mountStrategyVisualizer } from "./visualizer-widgets.js";

const container = document.getElementById("explainer");
if (!container) {
    throw new Error("Explainer container not found");
}

container.innerHTML = explainerHtml;

const explainerFigures: Record<string, () => SVGSVGElement> = {
    "arrow-construction": visArrowConstruction,
};

for (const host of container.querySelectorAll<HTMLElement>("[data-figure]")) {
    const name = host.dataset.figure;
    const render = name ? explainerFigures[name] : undefined;
    if (!render) continue;
    host.classList.add("explainer-figure");
    host.replaceChildren(render());
}

for (const host of container.querySelectorAll<HTMLElement>("[data-arena]")) {
    const source = host.dataset.arena;
    if (!source) continue;
    mountArenaVisualizer(host, { initialValue: source, showTitles: false });
}

for (const host of container.querySelectorAll<HTMLElement>("[data-strategy]")) {
    const source = host.dataset.strategy;
    if (!source) continue;
    mountStrategyVisualizer(host, { initialValue: source, showTitles: false });
}

const SVG_NS = "http://www.w3.org/2000/svg";

type MoveAnchor = {
    id: string;
    el: HTMLElement;
    order: number;
    cx: number;
    top: number;
};

type JustificationPointer = {
    from: MoveAnchor;
    to: MoveAnchor;
    minOrder: number;
    maxOrder: number;
    span: number;
    level: number;
};

function renderJustificationPointers(root: HTMLElement): void {
    const displays = [...root.querySelectorAll<HTMLElement>(".katex-display")]
        .filter(display => display.querySelector(".katex-html [data-justifier]") !== null);

    displays.forEach((display, displayIndex) => {
        display.classList.add("has-justification-pointers");

        const markerId = `justification-arrow-${displayIndex}`;
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.classList.add("justification-pointers");
        svg.setAttribute("aria-hidden", "true");

        const defs = document.createElementNS(SVG_NS, "defs");
        const marker = document.createElementNS(SVG_NS, "marker");
        marker.setAttribute("id", markerId);
        marker.setAttribute("viewBox", "0 -4 8 8");
        marker.setAttribute("refX", "7.2");
        marker.setAttribute("refY", "0");
        marker.setAttribute("markerWidth", "6.5");
        marker.setAttribute("markerHeight", "6.5");
        marker.setAttribute("markerUnits", "userSpaceOnUse");
        marker.setAttribute("orient", "auto");

        const arrowPath = document.createElementNS(SVG_NS, "path");
        arrowPath.setAttribute("d", "M0,-3 L8,0 L0,3 L1.8,0 Z");
        arrowPath.setAttribute("fill", "currentColor");
        marker.append(arrowPath);
        defs.append(marker);

        const arcsGroup = document.createElementNS(SVG_NS, "g");
        svg.append(defs, arcsGroup);
        display.append(svg);

        const layout = () => {
            const katexEl = display.querySelector<HTMLElement>(".katex");
            const katexHtml = display.querySelector<HTMLElement>(".katex-html");
            if (!katexEl || !katexHtml) return;

            const moveEls = [...katexHtml.querySelectorAll<HTMLElement>("[data-move]")];
            if (moveEls.length === 0) return;

            const rawMoves = moveEls
                .map(el => {
                    const rect = el.getBoundingClientRect();
                    return {
                        id: el.dataset.move ?? "",
                        el,
                        cx: rect.left + rect.width / 2,
                        top: rect.top,
                    };
                })
                .filter(m => m.id !== "")
                .sort((a, b) => a.cx - b.cx);

            const moves: MoveAnchor[] = rawMoves.map((m, order) => ({ ...m, order }));
            const moveById = new Map(moves.map(m => [m.id, m]));

            const pointers: JustificationPointer[] = [];
            for (const from of moves) {
                const targetId = from.el.dataset.justifier;
                if (!targetId) continue;
                const to = moveById.get(targetId);
                if (!to || to === from) continue;
                pointers.push({
                    from,
                    to,
                    minOrder: Math.min(from.order, to.order),
                    maxOrder: Math.max(from.order, to.order),
                    span: Math.abs(from.order - to.order),
                    level: 0,
                });
            }

            if (pointers.length === 0) {
                arcsGroup.replaceChildren();
                return;
            }

            // Assign nesting levels so spanning arcs vault cleanly over shorter overlapping arcs.
            const sortedPointers = [...pointers].sort((a, b) => a.span - b.span || a.minOrder - b.minOrder);
            for (let i = 0; i < sortedPointers.length; i++) {
                const p = sortedPointers[i];
                let level = 0;
                for (let j = 0; j < i; j++) {
                    const q = sortedPointers[j];
                    if (Math.max(p.minOrder, q.minOrder) < Math.min(p.maxOrder, q.maxOrder)) {
                        level = Math.max(level, q.level + 1);
                    }
                }
                p.level = level;
            }

            // Allocate horizontal attachment slots per move so outgoing tails and incoming arrowheads never collide.
            const slotOffset = new Map<string, number>();
            const slotGap = 7;
            for (const move of moves) {
                type SlotEntry = { key: string; side: "left" | "right"; priority: number };
                const entries: SlotEntry[] = [];
                for (const p of pointers) {
                    if (p.from === move) {
                        const goesLeft = p.to.order < p.from.order;
                        entries.push({
                            key: `${p.from.id}->${p.to.id}:from`,
                            side: goesLeft ? "left" : "right",
                            priority: goesLeft ? p.level * 1000 + p.span : -(p.level * 1000 + p.span),
                        });
                    } else if (p.to === move) {
                        const fromRight = p.from.order > p.to.order;
                        entries.push({
                            key: `${p.from.id}->${p.to.id}:to`,
                            side: fromRight ? "right" : "left",
                            priority: fromRight ? -(p.level * 1000 + p.span) : p.level * 1000 + p.span,
                        });
                    }
                }

                entries.sort((a, b) => {
                    if (a.side !== b.side) return a.side === "left" ? -1 : 1;
                    return a.priority - b.priority;
                });

                const count = entries.length;
                entries.forEach((entry, i) => {
                    slotOffset.set(entry.key, (i - (count - 1) / 2) * slotGap);
                });
            }

            const archHeights = pointers.map(p => {
                const startX = p.from.cx + (slotOffset.get(`${p.from.id}->${p.to.id}:from`) ?? 0);
                const endX = p.to.cx + (slotOffset.get(`${p.from.id}->${p.to.id}:to`) ?? 0);
                const dx = Math.abs(startX - endX);
                return 16 + p.level * 12 + Math.min(5, dx * 0.04);
            });
            const maxArchHeight = Math.max(...archHeights);

            // Reserve vertical space above the moves relative to `.katex` so paddingTop updates never loop.
            // KaTeX's `.enclosing` span already includes a few pixels of ascent headroom above glyphs.
            const moveTopGap = 0;
            const katexRect = katexEl.getBoundingClientRect();
            const minMoveTop = Math.min(...moves.map(m => m.top));
            const topPaddingNeeded = Math.max(0, Math.ceil(maxArchHeight + moveTopGap + 4 - (minMoveTop - katexRect.top)));
            const desiredPaddingTop = `${topPaddingNeeded}px`;
            if (display.style.paddingTop !== desiredPaddingTop) {
                display.style.paddingTop = desiredPaddingTop;
            }

            // Re-measure after padding adjustment so coordinates are exact in `display`'s box.
            const displayRect = display.getBoundingClientRect();
            const finalRects = new Map(moves.map(m => [m.id, m.el.getBoundingClientRect()]));
            const baseY = Math.min(...[...finalRects.values()].map(r => r.top)) - displayRect.top - moveTopGap;

            const paths = pointers.map((p, i) => {
                const fromRect = finalRects.get(p.from.id)!;
                const toRect = finalRects.get(p.to.id)!;
                const startX = fromRect.left + fromRect.width / 2 - displayRect.left
                    + (slotOffset.get(`${p.from.id}->${p.to.id}:from`) ?? 0);
                const endX = toRect.left + toRect.width / 2 - displayRect.left
                    + (slotOffset.get(`${p.from.id}->${p.to.id}:to`) ?? 0);

                const archHeight = archHeights[i];
                const ctrlH = (archHeight * 4) / 3;
                const dir = endX < startX ? -1 : 1;
                const ctrlDx = Math.abs(endX - startX) * 0.16;
                const c1x = startX + dir * ctrlDx;
                const c2x = endX - dir * ctrlDx;

                const path = document.createElementNS(SVG_NS, "path");
                path.setAttribute(
                    "d",
                    `M ${startX.toFixed(2)} ${baseY.toFixed(2)} C ${c1x.toFixed(2)} ${(baseY - ctrlH).toFixed(2)}, ${c2x.toFixed(2)} ${(baseY - ctrlH).toFixed(2)}, ${endX.toFixed(2)} ${baseY.toFixed(2)}`,
                );
                path.setAttribute("fill", "none");
                path.setAttribute("stroke", "currentColor");
                path.setAttribute("stroke-width", "1.25");
                path.setAttribute("stroke-linecap", "round");
                path.setAttribute("marker-end", `url(#${markerId})`);
                return path;
            });

            arcsGroup.replaceChildren(...paths);
        };

        layout();
        void document.fonts?.ready.then(layout);
        if (typeof ResizeObserver !== "undefined") {
            new ResizeObserver(layout).observe(display);
        }
    });
}

renderJustificationPointers(container);
