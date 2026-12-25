import { PdfError } from "./errors.ts";
import type { WorkerApi, WorkerResponse } from "./protocol.ts";
import type { Edit } from "./types.ts";

interface Pending {
  resolve(value: unknown): void;
  reject(error: PdfError): void;
}

interface Connection {
  worker: Worker;
  ready: Promise<void>;
  pending: Map<number, Pending>;
}

let connection: Connection | undefined;
let nextId = 0;

function connect(): Connection {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const pending = new Map<number, Pending>();
  const ready = new Promise<void>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse | "ready">) => {
      if (data === "ready") return resolve();
      const call = pending.get(data.id);
      pending.delete(data.id);
      if (data.ok) call?.resolve(data.value);
      else call?.reject(new PdfError(data.code));
    };
    // Se o worker cair, libera quem está esperando; a próxima chamada cria outro.
    worker.onerror = () => {
      const error = new PdfError("unknown");
      reject(error);
      for (const call of pending.values()) call.reject(error);
      worker.terminate();
      connection = undefined;
    };
  });
  return { worker, ready, pending };
}

async function call<K extends keyof WorkerApi>(
  method: K,
  ...args: Parameters<WorkerApi[K]>
): Promise<ReturnType<WorkerApi[K]>> {
  const { worker, ready, pending } = (connection ??= connect());
  await ready;
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve: (value) => resolve(value as ReturnType<WorkerApi[K]>), reject });
    worker.postMessage({ id, method, args });
  });
}

const read = async (file: File) => new Uint8Array(await file.arrayBuffer());

export const pdf = {
  openDocument: async (file: File) => call("openDocument", await read(file)),
  mergeDocuments: (pages: { docId: number; page: number }[]) =>
    call("mergeDocuments", pages.map(({ docId, page }) => ({ docId, page }))),
  closeDocument: (docId: number) => call("closeDocument", docId),
  renderPage: (docId: number, page: number, scale: number) =>
    call("renderPage", docId, page, scale),
  getPageText: (docId: number, page: number) => call("getPageText", docId, page),
  exportDocument: (docId: number, edits: Edit[]) => call("exportDocument", docId, edits),
};
