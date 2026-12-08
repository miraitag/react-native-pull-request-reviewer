/**
 * Estado de cada etapa del análisis: porcentaje, duración, registro de
 * eventos y pista de solución cuando falla. Guarda en SQLite al cambiar de
 * estado y, para el progreso, como máximo cada SAVE_EVERY_MS (la web hace polling).
 */
import type { ReviewStepDto, StepLogDto } from "@rnr/shared";
import type { ProgressReporter } from "../domain/gateway/ports.ts";
import type { ReviewDomainModel } from "../domain/model/review.domain-model.ts";
import { errorHint } from "./step-errors.ts";

type StepId = ReviewStepDto["id"];

const SAVE_EVERY_MS = 300;
const MAX_LOG = 60;

/** Error que ya quedó registrado en su etapa: el pipeline se detiene ahí. */
export class StageError extends Error {
  constructor(
    public readonly step: ReviewStepDto,
    cause: Error,
  ) {
    super(cause.message);
  }
}

export class StepTracker {
  private readonly startedAt = new Map<StepId, number>();
  private lastSave = 0;

  constructor(
    private readonly review: ReviewDomainModel,
    private readonly save: () => void,
  ) {}

  /** Ejecuta una etapa: si falla, la marca con error + pista y lanza StageError. */
  async run<T>(id: StepId, fn: () => Promise<T>): Promise<T> {
    this.start(id);
    try {
      const out = await fn();
      if (this.step(id).state === "running") this.finish(id, "done");
      return out;
    } catch (e) {
      const err = e as Error;
      this.fail(id, err);
      throw new StageError(this.step(id), err);
    }
  }

  progress(id: StepId, percent: number, detail?: string): void {
    const s = this.step(id);
    s.progress = Math.max(s.progress, Math.min(99, Math.round(percent)));
    if (detail !== undefined) s.detail = detail;
    this.flush(false);
  }

  log(id: StepId, level: StepLogDto["level"], message: string): void {
    const s = this.step(id);
    s.log.push({
      at: new Date().toISOString(),
      level,
      message: message.slice(0, 500),
    });
    if (s.log.length > MAX_LOG) s.log.splice(0, s.log.length - MAX_LOG);
    this.flush(level !== "info");
  }

  /** Reporter para gateways: mapea su 0–100 al rango [from, to] de la etapa. */
  reporter(id: StepId, from = 0, to = 100): ProgressReporter {
    return {
      log: (level, message) => this.log(id, level, message),
      progress: (percent, label) =>
        this.progress(id, from + ((to - from) * percent) / 100, label),
    };
  }

  finish(
    id: StepId,
    state: "done" | "error" | "skipped",
    detail?: string,
    hint: string | null = null,
  ): void {
    const s = this.step(id);
    s.state = state;
    if (state !== "error") s.progress = 100;
    if (detail !== undefined) s.detail = detail;
    s.hint = hint;
    const t0 = this.startedAt.get(id);
    s.durationMs = t0 === undefined ? null : Date.now() - t0;
    this.flush(true);
  }

  /** Tras un error fatal: las etapas que no llegaron a correr quedan como omitidas. */
  skipPending(failed: ReviewStepDto): void {
    for (const s of this.review.steps) {
      if (s.state !== "todo") continue;
      s.state = "skipped";
      s.detail = `No se ejecutó: falló «${failed.label}».`;
    }
    this.flush(true);
  }

  private start(id: StepId): void {
    const s = this.step(id);
    Object.assign(s, {
      detail: "",
      durationMs: null,
      hint: null,
      log: [],
      progress: 0,
      state: "running",
    });
    this.startedAt.set(id, Date.now());
    this.flush(true);
  }

  private fail(id: StepId, e: Error): void {
    this.log(id, "error", e.message);
    this.finish(id, "error", e.message, errorHint(id, e.message));
  }

  private step(id: StepId): ReviewStepDto {
    return this.review.steps.find((s) => s.id === id)!;
  }

  private flush(force: boolean): void {
    const now = Date.now();
    if (!force && now - this.lastSave < SAVE_EVERY_MS) return;
    this.lastSave = now;
    this.save();
  }
}
