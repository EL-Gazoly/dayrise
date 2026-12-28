"use client";
import { useEffect } from "react";
import { clock } from "@/lib/dates";
import { dropTask } from "@/lib/actions";
import { taskById } from "@/lib/model";

/**
 * Drag and drop for anything with [data-card], onto anything with [data-drop].
 * Mouse and pen start after a small movement. Touch starts from the grip at once, or anywhere on
 * the card after a short press, so normal scrolling still works. All drag visuals are separate
 * elements outside React's tree.
 */
export const HOUR = 56;
/** True while a drop is being applied: the person already moved that card, so it should not travel again. */
export let dropping = false;

export function useDrag() {
  useEffect(() => {
    let id = "", source: HTMLElement | null = null, ghost: HTMLElement | null = null, ins: HTMLElement | null = null, bar: HTMLElement | null = null;
    let x0 = 0, y0 = 0, x = 0, y = 0, dx = 0, dy = 0, grabY = 0, press: ReturnType<typeof setTimeout> | undefined, raf = 0, pointer = -1, touch = false, grip = false, justDragged = false;
    let zone: HTMLElement | null = null, before: string | undefined, minutes: number | undefined;

    const down = (e: PointerEvent) => {
      if (source || e.button || !e.isPrimary) return;
      const t = e.target as Element, card = t.closest<HTMLElement>("[data-card]");
      if (!card || t.closest(".chk,.bt,.play,.doses,.steps,.links,input")) return;
      source = card; id = card.dataset.card!; pointer = e.pointerId; touch = e.pointerType === "touch"; grip = !!t.closest(".grip");
      x0 = x = e.clientX; y0 = y = e.clientY;
      if (touch && !grip) press = setTimeout(begin, 260);
    };
    const begin = () => {
      if (!source || ghost) return;
      const r = source.getBoundingClientRect();
      dx = x0 - r.x; dy = y0 - r.y; grabY = dy;
      ghost = document.createElement("div");
      ghost.className = "card ghost";
      const label = document.createElement("span");
      label.className = "t"; label.style.paddingInline = "16px"; label.textContent = taskById(id)?.title ?? "";
      ghost.append(label);
      ghost.style.width = Math.min(r.width, 360) + "px"; dx = Math.min(dx, 340);
      ins = document.createElement("div"); ins.className = "ins"; ins.hidden = true;
      document.body.append(ghost, ins);
      source.classList.add("lift"); document.body.classList.add("dragging");
      getSelection()?.removeAllRanges();
      if (touch) navigator.vibrate?.(12);
      raf = requestAnimationFrame(scroll); move();
    };
    const clearZone = () => { zone?.classList.remove("over"); bar?.remove(); bar = null; if (ins) ins.hidden = true; };
    const move = () => {
      if (!ghost || !ins) return;
      ghost.style.left = x - dx + "px"; ghost.style.top = y - dy + "px";
      const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]") ?? null;
      if (hit !== zone) clearZone();
      zone = hit; before = undefined; minutes = undefined;
      if (!zone) return;
      if (zone.dataset.drop === "time") {
        const r = zone.getBoundingClientRect(), t = taskById(id), a = +zone.dataset.from!, end = a * 60 + (r.height / HOUR) * 60;
        const offset = source!.classList.contains("blk") ? grabY : 12;
        minutes = Math.min(end - 15, Math.max(a * 60, Math.round((a * 60 + ((y - offset - r.top) / HOUR) * 60) / 15) * 15));
        if (!bar) { bar = document.createElement("div"); bar.className = "tbar"; zone.append(bar); }
        bar.style.top = ((minutes - a * 60) / 60) * HOUR + "px"; bar.style.height = Math.max(24, ((t?.est ?? 30) / 60) * HOUR) + "px";
        bar.textContent = clock(minutes);
        return;
      }
      zone.classList.add("over");
      const list = zone.querySelector<HTMLElement>(".list");
      if (!list) return;
      const cards = [...list.querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c !== source);
      const box = list.getBoundingClientRect(), wide = list.dataset.dir === "x" && getComputedStyle(list).gridTemplateColumns.split(" ").length > 1;
      const next = cards.find((c) => { const r = c.getBoundingClientRect(); return wide ? x < r.x + r.width / 2 : y < r.y + r.height / 2; });
      before = next?.dataset.card;
      const ref = (next ?? cards.at(-1))?.getBoundingClientRect();
      ins.hidden = !ref;
      if (ref) ins.style.cssText = wide
        ? `left:${next ? ref.left - 7 : ref.right + 3}px;top:${ref.top}px;width:4px;height:${ref.height}px`
        : `left:${box.left}px;top:${next ? ref.top - 6 : ref.bottom + 2}px;width:${box.width}px;height:4px`;
    };
    const scroll = () => {
      if (!ghost) return;
      const edge = 80, by = y < edge ? y - edge : y > innerHeight - edge ? y - innerHeight + edge : 0;
      // On phones the bottom edge holds the drop dock, so only the upper part scrolls from there.
      const dock = document.getElementById("dock"), overDock = dock && getComputedStyle(dock).display !== "none" && y > dock.getBoundingClientRect().top - 4;
      if (by && !overDock) { scrollBy(0, by / 5); move(); }
      raf = requestAnimationFrame(scroll);
    };
    const reset = () => {
      clearTimeout(press); cancelAnimationFrame(raf); clearZone();
      source?.classList.remove("lift"); document.body.classList.remove("dragging");
      ghost?.remove(); ins?.remove(); source = ghost = ins = zone = null; pointer = -1;
    };
    const onMove = (e: PointerEvent) => {
      if (!source || e.pointerId !== pointer) return;
      x = e.clientX; y = e.clientY;
      const far = Math.hypot(x - x0, y - y0);
      if (ghost) move();
      else if (touch && !grip) { if (far > 9) reset(); } // the finger is scrolling
      else if (far > 5) begin();
    };
    const up = (e: PointerEvent) => {
      if (!source || e.pointerId !== pointer) return;
      if (!ghost) return reset();
      const target = zone, b = before, min = minutes, visible = target ? [...target.querySelectorAll<HTMLElement>("[data-card]")].map((c) => c.dataset.card!) : [];
      justDragged = dropping = true; setTimeout(() => { justDragged = dropping = false; }); reset(); // the browser's own click comes before any timer
      if (target) dropTask(id, target.dataset.drop!, { before: b, minutes: min, visible });
    };
    const cancel = (e: PointerEvent) => { if (e.pointerId === pointer) reset(); };
    const click = (e: MouseEvent) => { if (justDragged) { e.preventDefault(); e.stopPropagation(); } };
    const touchmove = (e: TouchEvent) => { if (ghost) e.preventDefault(); };
    const menu = (e: Event) => { if (touch && source) e.preventDefault(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && ghost) { e.stopPropagation(); reset(); } };
    document.addEventListener("pointerdown", down); addEventListener("pointermove", onMove); addEventListener("pointerup", up); addEventListener("pointercancel", cancel);
    document.addEventListener("click", click, true); document.addEventListener("touchmove", touchmove, { passive: false });
    document.addEventListener("contextmenu", menu); addEventListener("keydown", esc, true);
    return () => {
      reset();
      document.removeEventListener("pointerdown", down); removeEventListener("pointermove", onMove); removeEventListener("pointerup", up); removeEventListener("pointercancel", cancel);
      document.removeEventListener("click", click, true); document.removeEventListener("touchmove", touchmove);
      document.removeEventListener("contextmenu", menu); removeEventListener("keydown", esc, true);
    };
  }, []);
}
