/** Web addresses inside plain text. Only http and https ever become links. */
const URLS = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;

/** Drops punctuation that belongs to the sentence, and a closing bracket the address never opened. */
function trim(u: string) {
  for (;;) {
    const last = u.at(-1)!;
    if (/[.,;:!?'’”*،؛؟…»]/.test(last)) u = u.slice(0, -1);
    else if (last === ")" && u.split(")").length > u.split("(").length) u = u.slice(0, -1);
    else if (last === "]" && !u.includes("[")) u = u.slice(0, -1);
    else return u;
  }
}
function parse(u: string) {
  try {
    const x = new URL(/^www\./i.test(u) ? `https://${u}` : u);
    return x.hostname.includes(".") || x.hostname === "localhost" ? x : null;
  } catch { return null; }
}
const href = (u: string) => (/^www\./i.test(u) ? `https://${u}` : u);

export function findUrls(text: string): string[] {
  return [...new Set([...text.matchAll(URLS)].map((m) => trim(m[0])).filter(parse).map(href))];
}
/** "youtube.com/…" */
export function shortUrl(u: string) {
  const x = parse(u);
  if (!x) return u;
  return x.host.replace(/^www\./, "") + (x.pathname.length > 1 || x.search || x.hash ? "/…" : "");
}
/** The same text with each address shortened. */
export const shortText = (text: string) => text.replace(URLS, (raw) => { const u = trim(raw); return parse(u) ? shortUrl(u) + raw.slice(u.length) : raw; });
