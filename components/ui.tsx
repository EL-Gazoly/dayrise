"use client";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { getVersion, subscribe } from "@/lib/store";
import { getSync, subscribeSync } from "@/lib/sync";
import { close, getUI, subscribeUI, undoLast } from "@/lib/ui";

export const useStore = () => useSyncExternalStore(subscribe, getVersion, () => 0);
export const useSync = () => useSyncExternalStore(subscribeSync, getSync, getSync);
export const useUI = () => useSyncExternalStore(subscribeUI, getUI, getUI);

const PATHS = {
  sun: <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>,
  loop: <path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" />,
  flag: <path d="M5 22V3M5 4h13l-3 4.5L18 13H5" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  gear: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></>,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="M9 5l7 7-7 7" />,
  cal: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 2v5M16 2v5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  timer: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" /></>,
  grip: <>{[6, 12, 18].flatMap((y) => [9, 15].map((x) => <circle key={x + "-" + y} cx={x} cy={y} r="1.8" />))}</>,
  check: <path d="M4 12.5l5.5 5.5L20 6.5" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  find: <><circle cx="11" cy="11" r="7" /><path d="M20.5 20.5L16 16" /></>,
  ice: <path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  pen: <path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" />,
};
export const Icon = ({ n }: { n: keyof typeof PATHS }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{PATHS[n]}</svg>;
export const IconButton = ({ n, label, onClick, disabled, title }: { n: keyof typeof PATHS; label: string; onClick?: () => void; disabled?: boolean; title?: string }) => (
  <button type="button" className="ib" aria-label={label} title={title ?? label} onClick={onClick} disabled={disabled}><Icon n={n} /></button>
);
export const Check = ({ on, label, onChange }: { on: boolean; label: string; onChange: (at: { x: number; y: number }) => void }) => (
  <button type="button" className="chk" role="checkbox" aria-checked={on} aria-label={label}
    onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onChange({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); }}><i><Icon n="check" /></i></button>
);
export const Bar = ({ p, label }: { p: number; label: string }) => (
  <div className={`pbar ${p >= 1 ? "full" : ""}`} role="progressbar" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}><i style={{ width: p * 100 + "%" }} /></div>
);
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="f">{label}{hint && <small>{hint}</small>}{children}</label>
);
/** Pill-shaped radio or checkbox group. */
export function Pick<T extends string | number>({ name, legend, hint, options, value, onChange, multi }: {
  name: string; legend: string; hint?: string; options: [T, ReactNode, string?][]; value: T | T[] | undefined; onChange: (v: T) => void; multi?: boolean;
}) {
  return (
    <fieldset className="f"><legend style={{ padding: 0, marginBottom: 5 }}>{legend}</legend>{hint && <span className="hint">{hint}</span>}
      <div className="pick">{options.map(([v, text, aria]) => (
        <label key={String(v)}><input type={multi ? "checkbox" : "radio"} name={name} aria-label={aria} checked={Array.isArray(value) ? value.includes(v) : value === v} onChange={() => onChange(v)} /><span>{text}</span></label>
      ))}</div>
    </fieldset>
  );
}
export const Toggle = ({ label, hint, checked, onChange }: { label: ReactNode; hint?: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="ck"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}{hint && <small className="hint" style={{ display: "block" }}>{hint}</small>}</span></label>
);

export function Modal({ title, children, footer, onSubmit, dismissable = true, onClose = close }: {
  title: string; children: ReactNode; footer?: ReactNode; onSubmit?: () => void; dismissable?: boolean; onClose?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    d.querySelector<HTMLElement>("[data-focus]")?.focus();
    return () => { d.close(); if (back?.isConnected) back.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); if (dismissable) onClose(); }}>
      <form noValidate={false} onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
        <div className="dh"><h2>{title}</h2>{dismissable && <IconButton n="x" label="Close" onClick={onClose} />}</div>
        <div className="db">{children}</div>
        {footer && <div className="df">{footer}</div>}
      </form>
    </dialog>
  );
}

export function Toasts() {
  const { toasts, dialog } = useUI(), ref = useRef<HTMLDivElement>(null);
  // A popover sits above open dialogs; reopening it moves it to the front.
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts, dialog]);
  return (
    <div id="toasts" ref={ref} popover="manual" role="status" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={`toast ${t.win ? "win" : ""}`}><span style={{ paddingRight: 10 }}>{t.text}</span>{t.undo && <button type="button" onClick={undoLast}>Undo</button>}</div>)}
    </div>
  );
}
/** One tooltip for every [data-tip] mark, by pointer. */
export function useTips() {
  useEffect(() => {
    const tip = document.getElementById("tip")!;
    const f = (e: PointerEvent) => {
      const t = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]");
      tip.hidden = !t;
      if (!t) return;
      tip.textContent = t.dataset.tip!;
      const w = tip.offsetWidth;
      tip.style.left = Math.min(innerWidth - w - 8, Math.max(8, e.clientX - w / 2)) + "px";
      tip.style.top = Math.max(4, e.clientY - 42) + "px";
    };
    addEventListener("pointermove", f); addEventListener("pointerdown", f);
    return () => { removeEventListener("pointermove", f); removeEventListener("pointerdown", f); };
  }, []);
}
export const PageHead = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <header className="pagehead"><div className="wrap"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="row">{children}</div>}</div></header>
);
export const pct = (x: number) => Math.round(x * 100) + "%";
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
