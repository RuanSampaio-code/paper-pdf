import type { PdfErrorCode } from "./errors.ts";
import type * as session from "./session.ts";

/** Funções que a interface pode chamar pelo worker. */
export type WorkerApi = typeof session;

export interface WorkerRequest {
  id: number;
  method: keyof WorkerApi;
  args: unknown[];
}

export type WorkerResponse =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; code: PdfErrorCode };
