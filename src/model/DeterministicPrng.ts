/**
 * 決定論的疑似乱数生成器（FirstGamePackage PRNG 準拠）
 * Mulberry32 アルゴリズムにより、同一シードから再現可能な乱数列を生成する。
 */
export class DeterministicPrng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** 0.0 以上 1.0 未満の乱数を返す */
  public next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** min 以上 max 未満の範囲乱数を返す */
  public range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** min 以上 max 以下の整数乱数を返す */
  public intRange(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }
}
