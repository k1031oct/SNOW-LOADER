import { TelemetryEvent } from "../model/types.js";

const MAX_TELEMETRY_EVENTS_TM = 200;

/**
 * 観測イベントをメモリ上リングバッファへ記録する軽量テレメトリ（外部送信なし）
 */
export class TelemetryRingBuffer {
  private readonly buffer: TelemetryEvent[] = [];

  public record(kind: TelemetryEvent["kind"], atSec: number, detail: string): void {
    this.buffer.push({ atSec: Number(atSec.toFixed(2)), kind, detail });
    if (this.buffer.length > MAX_TELEMETRY_EVENTS_TM) {
      this.buffer.shift();
    }
  }

  public getSnapshot(): TelemetryEvent[] {
    return this.buffer.map((e) => ({ ...e }));
  }

  public clear(): void {
    this.buffer.length = 0;
  }
}
