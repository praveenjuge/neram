import { describe, expect, test } from "vitest"

import { validateTaskSearch } from "./task-search"

describe("validateTaskSearch", () => {
  test("keeps string ids", () => {
    expect(validateTaskSearch({ task: "j97abc", comment: "kd2xyz" })).toEqual({
      task: "j97abc",
      comment: "kd2xyz",
    })
  })

  test("turns ids the router parsed as JSON back into strings", () => {
    expect(validateTaskSearch({ task: 123, comment: true })).toEqual({
      task: "123",
      comment: "true",
    })
  })

  test("treats missing, null, and empty values as absent", () => {
    expect(validateTaskSearch({})).toEqual({ task: undefined, comment: undefined })
    expect(validateTaskSearch({ task: null, comment: "" })).toEqual({
      task: undefined,
      comment: undefined,
    })
  })
})
