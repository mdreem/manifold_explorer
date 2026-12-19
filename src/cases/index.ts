import type { CaseEntry } from "../shell/case";
import { BlackHoleCase } from "./black-hole/bh-case";
import { ClosedCase } from "./closed/closed-case";
import { S3FlightCase } from "./s3-flight/flight-case";
import { S3WorldCase } from "./s3-world/world-case";
import { TestCase } from "./test/test-case";
import { ThurstonCase } from "./thurston/thurston-case";
import { WormholeCase } from "./wormhole/wormhole-case";

/** Every case the shell can switch to. The first one is the default. */
export const cases: readonly CaseEntry[] = [
  { id: "s3-flight", title: "S³ flight", create: () => new S3FlightCase() },
  { id: "s3-world", title: "S³ world (inner wall)", create: () => new S3WorldCase() },
  { id: "closed", title: "Closed universes", create: () => new ClosedCase() },
  { id: "black-hole", title: "Black hole / compact star", create: () => new BlackHoleCase() },
  { id: "wormhole", title: "Wormhole", create: () => new WormholeCase() },
  { id: "thurston", title: "Nil and Sol", create: () => new ThurstonCase() },
  { id: "test", title: "Test pattern", create: () => new TestCase() },
];
