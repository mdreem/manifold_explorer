import type { CaseEntry } from "../shell/case";
import { S3FlightCase } from "./s3-flight/flight-case";
import { TestCase } from "./test/test-case";

/** Every case the shell can switch to. The first one is the default. */
export const cases: readonly CaseEntry[] = [
  { id: "s3-flight", title: "S³ flight", create: () => new S3FlightCase() },
  { id: "test", title: "Test pattern", create: () => new TestCase() },
];
