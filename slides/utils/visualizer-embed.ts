import type { CSSProperties } from "vue";
import "../../src/syntax-input.css";
import "../styles/visualizer-embed.css";

export function stopInputKeyPropagation(event: KeyboardEvent): void {
  const target = event.target;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    if (event.key === "Escape") {
      target.blur();
      return;
    }
    event.stopPropagation();
  }
}

export function scaledEmbedStyle(scale?: number | string): CSSProperties | undefined {
  const s = Number(scale ?? 1);
  if (!Number.isFinite(s) || s <= 0 || s === 1) return undefined;
  return {
    transform: `scale(${s})`,
    transformOrigin: "top left",
    width: `${100 / s}%`,
  };
}
