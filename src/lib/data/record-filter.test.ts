import { describe, expect, it } from "vitest";
import { parseRecordFilter, parseRecordSort, recordFilterWhere } from "@/lib/data/record-filter";

describe("record filter", () => {
  it("keeps a bare value as equality", () => {
    const parsed = parseRecordFilter(JSON.stringify({ status: "published" }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(recordFilterWhere(parsed.filter)).toEqual([
      { data: { path: ["status"], equals: "published" } },
    ]);
  });

  it("accepts comparison, contains, and in", () => {
    const parsed = parseRecordFilter(JSON.stringify({
      age: { gte: 18, lt: 30 },
      title: { contains: "سلام" },
      status: { in: ["draft", "published"] },
    }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const where = recordFilterWhere(parsed.filter);
    expect(where).toContainEqual({ data: { path: ["age"], gte: 18 } });
    expect(where).toContainEqual({ data: { path: ["age"], lt: 30 } });
    expect(where).toContainEqual({ data: { path: ["title"], string_contains: "سلام" } });
    expect(where).toContainEqual({
      OR: [
        { data: { path: ["status"], equals: "draft" } },
        { data: { path: ["status"], equals: "published" } },
      ],
    });
  });

  it("rejects an unknown operator and a column outside the schema for sort", () => {
    expect(parseRecordFilter(JSON.stringify({ status: { like: "a" } })).ok).toBe(false);
    expect(parseRecordSort("-price,createdAt", ["price"]).ok).toBe(true);
    expect(parseRecordSort("secret", ["price"]).ok).toBe(false);
  });
});
