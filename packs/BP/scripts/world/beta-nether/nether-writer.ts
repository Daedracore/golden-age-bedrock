import { type NetherVolume, type NetherWritePhase, type NetherWritePlan } from "./nether-write-plan.js";
import { batchRigidFills, type NetherSparseFill, type NetherWriteCommand } from "./nether-sparse-fill.js";

export interface NetherVolumeSink {
  /** Caller holds the lease. Recheck material writability before each burst. */
  isWritable(cx: number, cz: number): boolean;
  fill(volume: NetherVolume): void;
  fillSparse?(volume: NetherSparseFill): void;
}

export const DEFAULT_NETHER_WRITE_SLICE = { maxBoxes: 80, milliseconds: 5 } as const;
export type NetherWriteSlice = Readonly<{ maxBoxes: number; milliseconds: number }>;
export interface NetherWriteProgress {
  readonly state: "pending" | "complete" | "unwritable";
  readonly written: number;
  readonly remaining: number;
}

/** A chunk phase cursor; the owner sequences rigid, gravel and lava across the region. */
export class NetherChunkPhaseWriter {
  private cursor = 0;
  private readonly boxes: readonly NetherVolume[];
  private readonly sparse: boolean;
  private commands?: readonly NetherWriteCommand[];

  constructor(
    plan: NetherWritePlan,
    phase: NetherWritePhase,
    sink: NetherVolumeSink,
    now: () => number = Date.now,
  ) {
    this.cx = plan.cx;
    this.cz = plan.cz;
    this.boxes = plan.phases[phase];
    this.sink = sink;
    this.now = now;
    this.sparse = phase === "rigid" && sink.fillSparse !== undefined;
  }

  private readonly cx: number;
  private readonly cz: number;
  private readonly sink: NetherVolumeSink;
  private readonly now: () => number;

  advance(limits: NetherWriteSlice = DEFAULT_NETHER_WRITE_SLICE): NetherWriteProgress {
    if (!Number.isInteger(limits.maxBoxes) || limits.maxBoxes < 1 ||
        !Number.isFinite(limits.milliseconds) || limits.milliseconds <= 0) {
      throw new RangeError("A Beta Nether write slice must have a positive box and time budget");
    }
    const count = this.commands?.length ?? this.boxes.length;
    if (this.cursor === count) return { state: "complete", written: 0, remaining: 0 };
    if (!this.sink.isWritable(this.cx, this.cz)) {
      return { state: "unwritable", written: 0, remaining: count - this.cursor };
    }

    const deadline = this.now() + limits.milliseconds;
    if (this.sparse && !this.commands) {
      this.commands = batchRigidFills(this.boxes);
      if (this.now() >= deadline) {
        return { state: "pending", written: 0, remaining: this.commands.length };
      }
    }
    const commands = this.commands ?? this.boxes;
    let written = 0;
    do {
      const command = commands[this.cursor];
      if ("positions" in command) {
        if (!this.sink.fillSparse) throw new Error("Nether sparse fill sink is unavailable");
        this.sink.fillSparse(command);
      } else {
        this.sink.fill(command);
      }
      // A failed native write throws without advancing the failing command.
      this.cursor++;
      written++;
    } while (this.cursor < commands.length && written < limits.maxBoxes && this.now() < deadline);
    const remaining = commands.length - this.cursor;
    return { state: remaining ? "pending" : "complete", written, remaining };
  }
}
