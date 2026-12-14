import { describe, expect, test } from "vite-plus/test";

import {
  formatDueFilters,
  parseDueFilters,
  validateTaskSearch,
  validateTasksBoardSearch,
} from "./task-search";

describe("validateTaskSearch", () => {
  test("keeps string ids", () => {
    expect(validateTaskSearch({ task: "j97abc", comment: "kd2xyz" })).toEqual({
      task: "j97abc",
      comment: "kd2xyz",
    });
  });

  test("turns ids the router parsed as JSON back into strings", () => {
    expect(validateTaskSearch({ task: 123, comment: true })).toEqual({
      task: "123",
      comment: "true",
    });
  });

  test("treats missing, null, and empty values as absent", () => {
    expect(validateTaskSearch({})).toEqual({
      task: undefined,
      comment: undefined,
    });
    expect(validateTaskSearch({ task: null, comment: "" })).toEqual({
      task: undefined,
      comment: undefined,
    });
  });
});

describe("validateTasksBoardSearch", () => {
  test("keeps known views and due filters in a stable order", () => {
    expect(validateTasksBoardSearch({ view: "mine", due: "noDueDate,overdue" })).toEqual({
      task: undefined,
      comment: undefined,
      view: "mine",
      due: "overdue,noDueDate",
    });
  });

  test("drops unknown values", () => {
    expect(validateTasksBoardSearch({ view: "all", due: "soon" })).toEqual({
      task: undefined,
      comment: undefined,
      view: undefined,
      due: undefined,
    });
  });

  test("round-trips due filters", () => {
    const filters = parseDueFilters("dueSoon,overdue");
    expect([...filters]).toEqual(["overdue", "dueSoon"]);
    expect(formatDueFilters(filters)).toBe("overdue,dueSoon");
    expect(formatDueFilters(new Set())).toBeUndefined();
  });
});
