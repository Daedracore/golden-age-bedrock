import { type NetherVolume, type NetherWritePhase, type NetherWritePlan } from "./nether-write-plan.js";

export interface NetherVolumeSink {
  /** Caller holds the lease. Recheck material writability before each burst. */
  isWritable(cx: number, cz: number): boolean;
  fill(volume: NetherVolume): void;
}

export const DEFAULT_NETHER_WRITE_SLICE = { maxBoxes: 80, milliseconds: 5 } as const;
export type NetherWriteSlice = Readonly<{ maxBoxes: number; milliseconds: number }>;
export interface NetherWriteProgress {
  readonly state: "pending" | "complete" | "unwritable";
  readonly written: number;
  readonly remaining: number;
}

/**
 * One resumable writer for one phase of one chunk. The owner runs rigid across
 * the entire reserved region, then gravel across the region, then lava.
 * Completion here is not a chunk-ready mark, landing decision, or save commit.
 */
export class NetherChunkPhaseWriter {
  private cursor = 0;
  private readonly boxes: readonly NetherVolume[];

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
    if (this.cursor === this.boxes.length) return { state: "complete", written: 0, remaining: 0 };
    if (!this.sink.isWritable(this.cx, this.cz)) {
      return { state: "unwritable", written: 0, remaining: this.boxes.length - this.cursor };
    }

    const deadline = this.now() + limits.milliseconds;
    let written = 0;
    do {
      this.sink.fill(this.boxes[this.cursor]);
      // A failed native write throws without advancing the failing box.
      this.cursor++;
      written++;
    } while (this.cursor < this.boxes.length && written < limits.maxBoxes && this.now() < deadline);
    const remaining = this.boxes.length - this.cursor;
    return { state: remaining ? "pending" : "complete", written, remaining };
  }
}
