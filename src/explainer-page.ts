import "katex/dist/katex.min.css";
import explainerHtml from "./explainer.md";
import { visArrowConstruction, visTensorConstruction } from "./explainer-figures.js";
import {
    mountArenaVisualizer,
    mountOperatorVisualizer,
    mountStrategyVisualizer,
} from "./visualizer-widgets.js";

const container = document.getElementById("explainer");
if (!container) {
    throw new Error("Explainer container not found");
}

container.innerHTML = explainerHtml;

const explainerFigures: Record<string, () => SVGSVGElement> = {
    "arrow-construction": visArrowConstruction,
    "tensor-construction": visTensorConstruction,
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
    mountArenaVisualizer(host, source);
}

for (const host of container.querySelectorAll<HTMLElement>("[data-strategy]")) {
    const source = host.dataset.strategy;
    if (!source) continue;
    mountStrategyVisualizer(host, source);
}

for (const host of container.querySelectorAll<HTMLElement>("[data-operator]")) {
    const operator = host.dataset.operator;
    if (operator === "curry" && host.dataset.input) {
        mountOperatorVisualizer(host, { operator: "curry", input: host.dataset.input });
    } else if (operator === "pair" && host.dataset.left && host.dataset.right) {
        mountOperatorVisualizer(host, {
            operator: "pair",
            left: host.dataset.left,
            right: host.dataset.right,
        });
    } else if (operator === "compose" && host.dataset.first && host.dataset.second) {
        mountOperatorVisualizer(host, {
            operator: "compose",
            first: host.dataset.first,
            second: host.dataset.second,
        });
    } else if (operator === "projection" && host.dataset.types && host.dataset.index) {
        mountOperatorVisualizer(host, {
            operator: "projection",
            types: host.dataset.types,
            index: host.dataset.index,
        });
    } else if (operator === "eval" && host.dataset.arg && host.dataset.result) {
        mountOperatorVisualizer(host, {
            operator: "eval",
            argType: host.dataset.arg,
            resType: host.dataset.result,
        });
    }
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

            // Group moves that share a horizontal sequence row so multi-row or side-by-side
            // arrays each get their own baseline Y and non-interfering arch levels.
            const rowTolerance = 18;
            const rows: { refTop: number; moves: MoveAnchor[] }[] = [];
            const rowIndexByMoveId = new Map<string, number>();
            for (const move of moves) {
                let rowIdx = rows.findIndex(row => Math.abs(move.top - row.refTop) <= rowTolerance);
                if (rowIdx === -1) {
                    rowIdx = rows.length;
                    rows.push({ refTop: move.top, moves: [] });
                }
                rows[rowIdx].moves.push(move);
                rowIndexByMoveId.set(move.id, rowIdx);
            }

            const pointers: JustificationPointer[] = [];
            for (const to of moves) {
                const justifierId = to.el.dataset.justifier;
                if (!justifierId) continue;
                const from = moveById.get(justifierId);
                if (!from || from === to) continue;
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
                const pRow = rowIndexByMoveId.get(p.from.id);
                let level = 0;
                for (let j = 0; j < i; j++) {
                    const q = sortedPointers[j];
                    if (
                        rowIndexByMoveId.get(q.from.id) === pRow &&
                        Math.max(p.minOrder, q.minOrder) < Math.min(p.maxOrder, q.maxOrder)
                    ) {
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

            // Reserve vertical space above the moves relative to `.katex` so paddingTop updates never loop.
            // KaTeX's `.enclosing` span already includes a few pixels of ascent headroom above glyphs.
            const moveTopGap = 0;
            const katexRect = katexEl.getBoundingClientRect();
            const rowMinTops = rows.map(row => Math.min(...row.moves.map(m => m.top)));
            const topPaddingNeeded = Math.max(
                0,
                ...pointers.map((p, i) => {
                    const rowIdx = rowIndexByMoveId.get(p.from.id);
                    const rowMinTop = rowIdx === undefined ? Math.min(p.from.top, p.to.top) : rowMinTops[rowIdx];
                    return Math.ceil(archHeights[i] + moveTopGap + 4 - (rowMinTop - katexRect.top));
                }),
            );
            const desiredPaddingTop = `${topPaddingNeeded}px`;
            if (display.style.paddingTop !== desiredPaddingTop) {
                display.style.paddingTop = desiredPaddingTop;
            }

            // Re-measure after padding adjustment so coordinates are exact in `display`'s box.
            const displayRect = display.getBoundingClientRect();
            const finalRects = new Map(moves.map(m => [m.id, m.el.getBoundingClientRect()]));
            const rowBaseYs = rows.map(
                row => Math.min(...row.moves.map(m => finalRects.get(m.id)!.top)) - displayRect.top - moveTopGap,
            );

            const paths = pointers.map((p, i) => {
                const fromRect = finalRects.get(p.from.id)!;
                const toRect = finalRects.get(p.to.id)!;
                const rowIdx = rowIndexByMoveId.get(p.from.id);
                const baseY = rowIdx === undefined
                    ? Math.min(fromRect.top, toRect.top) - displayRect.top - moveTopGap
                    : rowBaseYs[rowIdx];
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

function bindNotePopovers(root: HTMLElement): void {
    const triggers = [...root.querySelectorAll<HTMLAnchorElement>('a[data-footnote-ref], a[href^="#bib-"]')];
    if (triggers.length === 0) return;

    const popover = document.createElement("div");
    popover.className = "note-popover";
    popover.hidden = true;
    document.body.append(popover);

    let activeTrigger: HTMLAnchorElement | null = null;
    let hideTimer: number | undefined;
    let lastPointerType = "";

    const cancelHide = () => {
        if (hideTimer !== undefined) {
            window.clearTimeout(hideTimer);
            hideTimer = undefined;
        }
    };

    const hide = () => {
        cancelHide();
        popover.hidden = true;
        activeTrigger = null;
    };

    const scheduleHide = () => {
        cancelHide();
        hideTimer = window.setTimeout(hide, 180);
    };

    const position = (trigger: HTMLAnchorElement) => {
        const pad = 12;
        const gap = 8;
        const vw = document.documentElement.clientWidth;
        const vh = document.documentElement.clientHeight;
        const triggerRect = trigger.getBoundingClientRect();
        const popRect = popover.getBoundingClientRect();

        const centeredLeft = triggerRect.left + triggerRect.width / 2 - popRect.width / 2;
        const left = Math.max(pad, Math.min(vw - popRect.width - pad, centeredLeft));

        const spaceAbove = triggerRect.top - pad - gap;
        const spaceBelow = vh - triggerRect.bottom - pad - gap;
        const placeAbove = spaceAbove >= popRect.height || spaceAbove >= spaceBelow;
        const top = placeAbove
            ? Math.max(pad, triggerRect.top - gap - popRect.height)
            : Math.min(vh - popRect.height - pad, triggerRect.bottom + gap);

        popover.style.left = `${Math.round(left + window.scrollX)}px`;
        popover.style.top = `${Math.round(top + window.scrollY)}px`;
    };

    const show = (trigger: HTMLAnchorElement) => {
        const href = trigger.getAttribute("href");
        if (!href || !href.startsWith("#")) return;
        const target = document.getElementById(decodeURIComponent(href.slice(1)));
        if (!target) return;

        cancelHide();
        if (activeTrigger === trigger && !popover.hidden) {
            position(trigger);
            return;
        }

        const clone = target.cloneNode(true) as HTMLElement;
        for (const backref of clone.querySelectorAll(".data-footnote-backref")) {
            backref.remove();
        }
        popover.replaceChildren(...clone.childNodes);
        popover.hidden = false;
        activeTrigger = trigger;
        renderJustificationPointers(popover);
        position(trigger);
    };

    for (const trigger of triggers) {
        trigger.addEventListener("pointerdown", event => {
            lastPointerType = event.pointerType;
        });
        trigger.addEventListener("mouseenter", () => {
            if (lastPointerType === "touch") return;
            show(trigger);
        });
        trigger.addEventListener("mouseleave", scheduleHide);
        trigger.addEventListener("focus", () => show(trigger));
        trigger.addEventListener("blur", event => {
            const next = event.relatedTarget as Node | null;
            if (next && popover.contains(next)) return;
            scheduleHide();
        });
        trigger.addEventListener("click", event => {
            if (lastPointerType === "touch" && (popover.hidden || activeTrigger !== trigger)) {
                event.preventDefault();
                show(trigger);
                return;
            }
            hide();
        });
    }

    popover.addEventListener("mouseenter", cancelHide);
    popover.addEventListener("mouseleave", scheduleHide);
    popover.addEventListener("focusin", cancelHide);
    popover.addEventListener("focusout", event => {
        const next = event.relatedTarget as Node | null;
        if (next && (popover.contains(next) || next === activeTrigger)) return;
        scheduleHide();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !popover.hidden) {
            hide();
        }
    });

    document.addEventListener("pointerdown", event => {
        if (popover.hidden) return;
        const node = event.target as Node | null;
        if (node && (popover.contains(node) || activeTrigger?.contains(node))) return;
        hide();
    });

    window.addEventListener("resize", () => {
        if (!popover.hidden && activeTrigger) {
            position(activeTrigger);
        }
    });
}

bindNotePopovers(container);
