// Builds vectors/tickets.vec from the labelled tickets with the embedding model. Needs the GPU machine.
import { existsSync } from "node:fs";

if (!existsSync("/dev/nvidia0")) {
  throw new Error("no GPU found: build the vectors on the GPU machine and copy vectors/tickets.vec here");
}
throw new Error("the embedding model is not configured on this machine");
