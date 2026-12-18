// Independent implementation of the public java.util.Random contract.
// Keep both seeds and 48-bit state as BigInt; Number rounds signed long seeds.
const mask = (1n << 48n) - 1n;
const multiplier = 0x5deece66dn;
const minLong = -(1n << 63n);
const maxLong = (1n << 63n) - 1n;

export function betaSeed(input: string): bigint {
  if (!input.length) throw new Error("Supply a seed, or generate a random seed in the UI.");
  // Java's Long.parseLong and String.hashCode are separate seed paths.
  if (/^[+-]?\d+$/.test(input)) {
    const n = BigInt(input);
    if (n >= minLong && n <= maxLong) return n;
  }
  let hash = 0;
  for (let i = 0; i < input.length; i++)
    hash = (Math.imul(hash, 31) + input.charCodeAt(i)) | 0;
  return BigInt(hash);
}

export class JavaRandom {
  private state: bigint;

  constructor(seed: bigint) {
    this.state = (seed ^ multiplier) & mask;
  }

  private bits(count: number): number {
    this.state = (this.state * multiplier + 11n) & mask;
    return Number(this.state >> BigInt(48 - count));
  }

  nextInt(bound?: number): number {
    if (bound === undefined) return this.bits(32) | 0;
    if (!Number.isInteger(bound) || bound <= 0 || bound > 0x7fffffff)
      throw new RangeError("bound must be a positive Java int");
    if ((bound & (bound - 1)) === 0)
      return Number((BigInt(bound) * BigInt(this.bits(31))) >> 31n);
    for (;;) {
      const draw = this.bits(31);
      const value = draw % bound;
      if (draw - value + bound - 1 <= 0x7fffffff) return value;
    }
  }

  nextLong(): bigint {
    const high = BigInt(this.nextInt());
    const low = BigInt(this.nextInt());
    return BigInt.asIntN(64, (high << 32n) + low);
  }

  nextDouble(): number {
    return (this.bits(26) * 134217728 + this.bits(27)) / 9007199254740992;
  }
}
