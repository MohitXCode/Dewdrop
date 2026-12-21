import { describe, expect, it } from "vitest";
import { getActiveHashtagQuery, parseHashtags } from "@/utils/hashtagParse";

describe("parseHashtags", () => {
  it("extracts multiple tags including Unicode, hyphens, and underscores", () => {
    const res = parseHashtags("Finish portfolio #work #ui-design #日本語 #sprint_2");
    expect(res.cleanTitle).toBe("Finish portfolio");
    expect(res.tags).toEqual(["work", "ui-design", "日本語", "sprint_2"]);
  });

  it("ignores URLs, C#, hex colors, issue refs, and embedded hashtags", () => {
    expect(parseHashtags("Read https://example.com/docs#section about C#").tags).toEqual([]);
    expect(parseHashtags("Pick accent #467A6B and #fff").tags).toEqual([]);
    expect(parseHashtags("Fix issue #123 and foo#bar").tags).toEqual([]);
  });

  it("supports escaping literal hashtags with backslash", () => {
    const res = parseHashtags("Document \\#hashtag syntax #docs");
    expect(res.cleanTitle).toBe("Document #hashtag syntax");
    expect(res.tags).toEqual(["docs"]);
  });

  it("deduplicates tags case-insensitively", () => {
    const res = parseHashtags("Plan trip #Travel #travel");
    expect(res.tags).toEqual(["Travel"]);
  });

  it("detects active hashtag autocomplete queries", () => {
    expect(getActiveHashtagQuery("Ship app #de", 12)).toBe("de");
    expect(getActiveHashtagQuery("Ship app #", 10)).toBe("");
    expect(getActiveHashtagQuery("Ship app foo#bar", 16)).toBeNull();
  });
});
