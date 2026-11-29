/**
 * Structured logger with a bounded in-memory ring buffer. The buffer backs the
 * in-game diagnostics screen and bug reports; sinks forward entries elsewhere
 * (console in development, the UI thread when running inside the worker).
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export interface LogEntry {
  seq: number;
  at: string; // real-world ISO time
  level: LogLevel;
  scope: string;
  message: string;
  data?: Record<string, unknown>;
}

export type LogSink = (entry: LogEntry) => void;

export class LogHub {
  private readonly buffer: LogEntry[] = [];
  private readonly sinks = new Set<LogSink>();
  private seq = 0;

  constructor(
    private readonly capacity = 500,
    public minLevel: LogLevel = 'info',
    private readonly now: () => Date = () => new Date(),
  ) {}

  addSink(sink: LogSink): () => void {
    this.sinks.add(sink);
    return () => this.sinks.delete(sink);
  }

  write(level: LogLevel, scope: string, message: string, data?: Record<string, unknown>): void {
    if (LEVEL_RANK[level] < LEVEL_RANK[this.minLevel]) return;
    const entry: LogEntry = { seq: ++this.seq, at: this.now().toISOString(), level, scope, message, ...(data ? { data } : {}) };
    this.buffer.push(entry);
    if (this.buffer.length > this.capacity) this.buffer.shift();
    for (const sink of this.sinks) {
      try {
        sink(entry);
      } catch {
        // A broken sink must never break the game loop; the entry stays in the buffer.
      }
    }
  }

  recent(limit = 100, minLevel: LogLevel = 'debug'): LogEntry[] {
    return this.buffer.filter((e) => LEVEL_RANK[e.level] >= LEVEL_RANK[minLevel]).slice(-limit);
  }

  logger(scope: string): Logger {
    return new Logger(this, scope);
  }
}

export class Logger {
  constructor(private readonly hub: LogHub, readonly scope: string) {}
  debug(msg: string, data?: Record<string, unknown>): void { this.hub.write('debug', this.scope, msg, data); }
  info(msg: string, data?: Record<string, unknown>): void { this.hub.write('info', this.scope, msg, data); }
  warn(msg: string, data?: Record<string, unknown>): void { this.hub.write('warn', this.scope, msg, data); }
  error(msg: string, data?: Record<string, unknown>): void { this.hub.write('error', this.scope, msg, data); }
  child(sub: string): Logger { return new Logger(this.hub, `${this.scope}.${sub}`); }
}
