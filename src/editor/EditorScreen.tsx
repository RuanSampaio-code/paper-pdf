import { useState } from "react";
import { pdf } from "../pdf/client.ts";
import { errorMessage } from "../pdf/errors.ts";
import { FilePicker, primaryButton } from "../shared/FilePicker.tsx";
import { useFileDrop } from "../shared/useFileDrop.ts";
import { DocumentView, type OpenDocument } from "./DocumentView.tsx";

export function EditorScreen({ active }: { active: boolean }) {
  const [document, setDocument] = useState<OpenDocument>();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  const { dropping, dropProps } = useFileDrop(open);

  async function open([file]: File[]) {
    if (!file || opening) return;
    setOpening(true);
    setError(undefined);
    try {
      const opened = await pdf.openDocument(file);
      if (document) void pdf.closeDocument(document.docId);
      setDocument({ ...opened, name: file.name });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setOpening(false);
    }
  }

  if (document) {
    return (
      <DocumentView
        key={document.docId}
        document={document}
        active={active}
        openError={error}
        onOpen={open}
      />
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-8 sm:px-6" {...dropProps}>
      <h1 className="text-2xl font-semibold tracking-tight">Editar PDF</h1>
      <p className="mt-1 mb-6 text-muted">
        Escreva, marque, borre ou remova o que quiser. Seus arquivos não saem do seu aparelho.
      </p>
      <div
        className={`flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-6 text-center sm:p-10 ${dropping ? "border-action bg-surface" : "border-line"}`}
      >
        <p className="text-lg">{opening ? "Abrindo…" : "Arraste um PDF para cá"}</p>
        <FilePicker className={primaryButton} disabled={opening} onFiles={open}>
          Escolher arquivo
        </FilePicker>
        <p role="status" className="text-danger">
          {error}
        </p>
      </div>
    </main>
  );
}
