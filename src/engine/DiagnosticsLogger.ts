import { DiagnosticLogEntry, LiveTelemetry } from '../types/game';

const MAX_LOGS = 260;

class DiagnosticsLoggerImpl {
  private entries: DiagnosticLogEntry[] = [];
  private listeners = new Set<() => void>();
  private telemetry: LiveTelemetry = {
    fps: 60,
    frameTimeMs: 16.6,
    ramUsedMb: null,
    ramLimitMb: null,
    cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
    cpuLoadEstimatePct: 12,
    gpuRenderer: 'Detecting WebGL adapter...',
    drawCalls: 0,
    triangles: 0,
    activeChunks: 0,
    activeZombies: 0,
    isSoftwareGl: false,
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('error', (ev) => {
        this.log('crash', 'error', `Uncaught error: ${ev.message} (${ev.filename}:${ev.lineno})`);
      });
      window.addEventListener('unhandledrejection', (ev) => {
        const msg = ev.reason instanceof Error ? ev.reason.message : String(ev.reason);
        this.log('crash', 'error', `Unhandled promise rejection: ${msg}`);
      });
    }
  }

  log(
    category: DiagnosticLogEntry['category'],
    level: DiagnosticLogEntry['level'],
    message: string
  ) {
    const entry: DiagnosticLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      category,
      level,
      message,
    };
    this.entries.unshift(entry);
    if (this.entries.length > MAX_LOGS) {
      this.entries.length = MAX_LOGS;
    }
    this.notify();
  }

  updateTelemetry(patch: Partial<LiveTelemetry>) {
    let memUsed: number | null = this.telemetry.ramUsedMb;
    let memLimit: number | null = this.telemetry.ramLimitMb;
    const perf = performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    };
    if (perf && perf.memory) {
      memUsed = Math.round(perf.memory.usedJSHeapSize / (1024 * 1024));
      memLimit = Math.round(perf.memory.jsHeapSizeLimit / (1024 * 1024));
    }
    this.telemetry = {
      ...this.telemetry,
      ...patch,
      ramUsedMb: memUsed,
      ramLimitMb: memLimit,
    };
    this.notify();
  }

  getLogs(): DiagnosticLogEntry[] {
    return this.entries;
  }

  getTelemetry(): LiveTelemetry {
    return this.telemetry;
  }

  formatAllLogsText(): string {
    const t = this.telemetry;
    const header = [
      '=== NIGHTFALL: WORLDS — COMBINED DIAGNOSTIC REPORT ===',
      `Generated: ${new Date().toISOString()}`,
      `GPU: ${t.gpuRenderer} (SoftwareWebGL=${t.isSoftwareGl})`,
      `CPU Cores: ${t.cpuCores} | Est. Frame Load: ${t.cpuLoadEstimatePct}%`,
      `RAM: ${t.ramUsedMb !== null ? `${t.ramUsedMb}MB / ${t.ramLimitMb}MB` : 'Browser heap API unavailable'}`,
      `Render: ${t.fps} FPS (${t.frameTimeMs.toFixed(1)}ms) | DrawCalls=${t.drawCalls} | Tris=${t.triangles}`,
      `World: Chunks=${t.activeChunks} | Zombies=${t.activeZombies}`,
      '======================================================',
      '',
    ].join('\n');

    const lines = this.entries
      .slice()
      .reverse()
      .map((e) => `[${e.timestamp}] [${e.category.toUpperCase()}] [${e.level.toUpperCase()}] ${e.message}`);

    return header + lines.join('\n');
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }
}

export const diagnostics = new DiagnosticsLoggerImpl();
