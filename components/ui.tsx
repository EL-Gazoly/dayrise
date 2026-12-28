"use client";
import { AnimatePresence, motion, useAnimate, useIsPresent, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, isValidElement, type ComponentProps, type ReactNode } from "react";
import { findUrls, shortUrl } from "@/lib/links";
import { getVersion, subscribe } from "@/lib/store";
import { getSync, subscribeSync } from "@/lib/sync";
import { close, getUI, subscribeUI, undoLast } from "@/lib/ui";

export const useStore = () => useSyncExternalStore(subscribe, getVersion, () => 0);
export const useSync = () => useSyncExternalStore(subscribeSync, getSync, getSync);
export const useUI = () => useSyncExternalStore(subscribeUI, getUI, getUI);

export const SPRING = { type: "spring", duration: 0.4, bounce: 0.15 } as const;
/** Slides an element in from the side the person moved towards whenever `at` changes. The first render stays still, and nothing remounts. */
export function useSlide<E extends HTMLElement>(at: number | string) {
  const [ref, animate] = useAnimate<E>(), was = useRef(at), still = useReducedMotion();
  useLayoutEffect(() => {
    if (was.current === at) return;
    const from = at > was.current ? 24 : -24;
    was.current = at;
    if (!still) animate(ref.current, { x: [from, 0], opacity: [0, 1] }, { duration: 0.32, ease: [0.22, 1, 0.36, 1] });
  }, [at, still, animate, ref]);
  return ref;
}
/** The highlight behind the current tab. Tabs that share an `id` pass it between them. */
export const Pill = ({ id }: { id: string }) => <motion.i className="tabpill" layoutId={id} transition={SPRING} aria-hidden="true" />;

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
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></>,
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
/** iOS shows an empty date or time field as a blank box, so it gets words. */
export const When = ({ none, ...p }: ComponentProps<"input"> & { none: string }) => <span className="when" data-empty={p.value ? undefined : none}><input {...p} /></span>;
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  isValidElement<{ value?: string }>(children) && children.type === "textarea"
    // Always wrapped, so the box keeps its focus when the first address is typed.
    ? <div className="linked"><label className="f">{label}{hint && <small>{hint}</small>}{children}</label><Links text={children.props.value} /></div>
    : <label className="f">{label}{hint && <small>{hint}</small>}{children}</label>
);
/** A short, tappable link for each web address in a text. */
export function Links({ text }: { text?: string }) {
  const urls = findUrls(text ?? "");
  return urls.length ? <div className="links">{urls.map((u) => <a key={u} href={u} title={u} target="_blank" rel="noopener noreferrer">{shortUrl(u)}</a>)}</div> : null;
}
/** Pill-shaped radio or checkbox group. */
export function Pick<T extends string | number>({ name, legend, hint, options, value, onChange, multi }: {
  name: string; legend: string; hint?: string; options: [T, ReactNode, string?][]; value: T | T[] | undefined; onChange: (v: T) => void; multi?: boolean;
}) {
  return (
    <fieldset className="f"><legend style={{ padding: 0, marginBottom: 8 }}>{legend}</legend>{hint && <span className="hint">{hint}</span>}
      <div className="pick">{options.map(([v, text, aria]) => (
        <label key={String(v)}><input type={multi ? "checkbox" : "radio"} name={name} aria-label={aria} checked={Array.isArray(value) ? value.includes(v) : value === v} onChange={() => onChange(v)} /><span>{text}</span></label>
      ))}</div>
    </fieldset>
  );
}
export const Toggle = ({ label, hint, checked, onChange }: { label: ReactNode; hint?: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="ck"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}{hint && <small className="hint" style={{ display: "block" }}>{hint}</small>}</span></label>
);

export function Modal({ title, children, footer, onSubmit, dismissable = true, onClose = close, className }: {
  className?: string; title: string; children: ReactNode; footer?: ReactNode; onSubmit?: () => void; dismissable?: boolean; onClose?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null), here = useIsPresent(), sheet = matchMedia("(max-width:699px)").matches;
  // On the way out the dialog stops being modal at once, so focus and shortcuts are back before the animation ends.
  useEffect(() => {
    const d = ref.current!;
    if (!here) { d.setAttribute("open", ""); d.inert = true; return; }
    const back = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    // Without preventScroll iOS pans the whole page to chase a field that is still sliding in.
    d.querySelector<HTMLElement>("[data-focus]")?.focus({ preventScroll: true });
    return () => { d.close(); if (back?.isConnected) back.focus({ preventScroll: true }); };
  }, [here]);
  const away = sheet ? { y: "100%" } : { opacity: 0, y: 16, scale: 0.96 };
  return (<>
    <motion.div className="scrim" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
    {/* A sheet rises only a little way: iOS opens the keyboard from where the field is at this moment. */}
    <motion.dialog ref={ref} className={className} initial={sheet ? { y: 48, opacity: 0 } : away} animate={sheet ? { y: 0, opacity: 1 } : { opacity: 1, y: 0, scale: 1 }} exit={{ ...away, transition: { duration: 0.18, ease: "easeIn" } }} transition={SPRING} aria-label={title} onCancel={(e) => { e.preventDefault(); if (dismissable) onClose(); }}
      // Chrome closes a dialog itself on a second Escape in a row, without a cancel we can stop.
      onClose={(e) => { if (!here || e.currentTarget.open) return; if (dismissable) onClose(); else e.currentTarget.showModal(); }}>
      <form noValidate={false} onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
        <div className="dh"><h2>{title}</h2>{dismissable && <IconButton n="x" label="Close" onClick={onClose} />}</div>
        <div className="db">{children}</div>
        {footer && <div className="df">{footer}</div>}
      </form>
    </motion.dialog>
  </>);
}

export function Toasts() {
  const { toasts, dialog } = useUI(), ref = useRef<HTMLDivElement>(null);
  // A popover sits above open dialogs; reopening it moves it to the front.
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover || !toasts.length) return;
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  }, [toasts, dialog]);
  return (
    <div id="toasts" ref={ref} popover="manual" role="status" aria-live="polite">
      <AnimatePresence>{toasts.map((t) => <motion.div key={t.id} layout initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16 } }} transition={SPRING} className={`toast ${t.win ? "win" : ""}`}><span style={{ paddingRight: 8 }}>{t.text}</span>{t.undo && <button type="button" onClick={undoLast}>Undo</button>}</motion.div>)}</AnimatePresence>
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
