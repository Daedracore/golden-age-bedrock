// Independent implementation of the public java.util.Random contract.
// Keep signed 64-bit seed operations in BigInt; use two exact 24-bit limbs for state.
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

const limbBase=16777216;
const limbMask=limbBase-1;
const multiplierLow=0xece66d;
const multiplierHigh=0x5de;

export class JavaRandom {
  private low: number;
  private high: number;

  constructor(seed: bigint) {
    const state=BigInt.asUintN(48,seed ^ multiplier);
    this.low=Number(state & 0xffffffn);
    this.high=Number(state >> 24n);
  }

  private bits(count: number): number {
    // The low product is < 2^48 and the high limb sum is < 2^49:
    // exact integers in JS Number. Keep BigInt at seed/nextLong boundaries,
    // not in the hot loop that runs once per terrain voxel.
    const p=this.low*multiplierLow+11;
    this.high=(this.high*multiplierLow+this.low*multiplierHigh+Math.floor(p/limbBase))&limbMask;
    this.low=p&limbMask;
    return count<=24 ? this.high >>> (24-count)
      : this.high*(2**(count-24)) + (this.low >>> (48-count));
  }

  nextInt(bound?: number): number {
    if (bound === undefined) return this.bits(32) | 0;
    if (!Number.isInteger(bound) || bound <= 0 || bound > 0x7fffffff)
      throw new RangeError("bound must be a positive Java int");
    if ((bound & (bound - 1)) === 0)
      return Math.floor(this.bits(31)/(2147483648/bound));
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
