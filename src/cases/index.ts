import type { CaseEntry } from "../shell/case";
import { BlackHoleCase } from "./black-hole/bh-case";
import { ClosedCase } from "./closed/closed-case";
import { S3FlightCase } from "./s3-flight/flight-case";
import { S3WorldCase } from "./s3-world/world-case";
import { HorosphereCase } from "./ground-walk/horosphere-case";
import { TorusFloorCase } from "./ground-walk/torus-case";
import { TestCase } from "./test/test-case";
import { ThurstonCase } from "./thurston/thurston-case";
import { WormholeCase } from "./wormhole/wormhole-case";

/** Every case the shell can switch to. The first one is the default. */
export const cases: readonly CaseEntry[] = [
  { id: "s3-flight", title: "S³ flight", create: () => new S3FlightCase() },
  { id: "s3-world", title: "S³ world (inner wall)", create: () => new S3WorldCase() },
  { id: "horosphere", title: "H³ horosphere (walk)", create: () => new HorosphereCase() },
  { id: "torus-floor", title: "3-torus floor (walk)", create: () => new TorusFloorCase() },
  { id: "closed", title: "Closed universes", create: () => new ClosedCase() },
  { id: "black-hole", title: "Black hole / compact star", create: () => new BlackHoleCase() },
  { id: "wormhole", title: "Wormhole", create: () => new WormholeCase() },
  { id: "thurston", title: "Nil and Sol", create: () => new ThurstonCase() },
  { id: "test", title: "Test pattern", create: () => new TestCase(), dev: true },
];
