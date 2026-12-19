import type { CaseEntry } from "../shell/case";
import { TestCase } from "./test/test-case";

/** Every case the shell can switch to. The first one is the default. */
export const cases: readonly CaseEntry[] = [
  { id: "test", title: "Test pattern", create: () => new TestCase() },
];
