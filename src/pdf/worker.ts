import { PdfError } from "./errors.ts";
import type { WorkerRequest, WorkerResponse } from "./protocol.ts";
import * as session from "./session.ts";

/** Buffers do resultado, para transferir em vez de copiar. */
function buffersOf(value: unknown): Transferable[] {
  const candidates = value && typeof value === "object" ? [value, ...Object.values(value)] : [];
  return candidates.filter((item) => ArrayBuffer.isView(item)).map((item) => item.buffer as ArrayBuffer);
}

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  let response: WorkerResponse;
  let transfer: Transferable[] = [];
  try {
    const method = session[data.method] as (...args: unknown[]) => unknown;
    const value = method(...data.args);
    transfer = buffersOf(value);
    response = { id: data.id, ok: true, value };
  } catch (error) {
    if (!(error instanceof PdfError)) console.error(error);
    const code = error instanceof PdfError ? error.code : "unknown";
    response = { id: data.id, ok: false, code };
  }
  self.postMessage(response, { transfer });
};

// O WASM carrega de forma assíncrona: mensagens enviadas antes se perderiam.
self.postMessage("ready");
