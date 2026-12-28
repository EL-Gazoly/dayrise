import { beforeEach, describe, expect, it } from "vitest";
import { findUrls, shortText, shortUrl } from "@/lib/links";
import * as m from "@/lib/model";
import { reset } from "@/lib/store";

beforeEach(() => reset());

describe("links in text", () => {
  it("finds web addresses without the punctuation around them", () => {
    expect(findUrls("See https://a.com/x?q=1#top, (www.b.org/y). Also https://en.wikipedia.org/wiki/Set_(maths) and https://a.com/x?q=1#top"))
      .toEqual(["https://a.com/x?q=1#top", "https://www.b.org/y", "https://en.wikipedia.org/wiki/Set_(maths)"]);
    expect(findUrls("javascript:alert(1) file:///etc/passwd ftp://x.y https:// nothing.com")).toEqual([]);
  });
  it("shortens them to the site name", () => {
    expect(shortUrl("https://www.youtube.com/watch?v=abc")).toBe("youtube.com/…");
    expect(shortUrl("https://example.com/")).toBe("example.com");
    expect(shortText("Watch https://www.youtube.com/watch?v=abc, then rest")).toBe("Watch youtube.com/…, then rest");
  });
  it("is left alone by quick add", () => {
    expect(m.parseQuick("Read https://a.com/p#home 15m")).toEqual({ title: "Read https://a.com/p#home", est: 15 });
  });
});

describe("steps", () => {
  it("are ticked one at a time, for one day of a repeat only", () => {
    m.createTask("2026-03-11", { title: "a", subs: [{ id: "1", t: "x" }, { id: "2", t: "y" }], rule: { type: "daily" } });
    m.tickSub(m.tasksOn("2026-03-11")[0].id, "2");
    expect(m.tasksOn("2026-03-11")[0].subs!.map((s) => !!s.d)).toEqual([false, true]);
    expect(m.tasksOn("2026-03-12")[0].subs!.map((s) => !!s.d)).toEqual([false, false]);
    m.tickSub(m.tasksOn("2026-03-11")[0].id, "2");
    expect(m.tasksOn("2026-03-11")[0].subs!.map((s) => !!s.d)).toEqual([false, false]);
  });
});
