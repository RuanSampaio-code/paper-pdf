import { type ReactNode, useRef } from "react";

interface Props {
  children: ReactNode;
  className: string;
  disabled?: boolean;
  multiple?: boolean;
  onFiles(files: File[]): void;
}

export const primaryButton =
  "shrink-0 whitespace-nowrap rounded-lg bg-action transition-opacity px-5 py-2.5 font-semibold text-on-action hover:opacity-90 disabled:cursor-not-allowed disabled:bg-line disabled:text-muted disabled:opacity-100";
export const secondaryButton =
  "shrink-0 whitespace-nowrap rounded-lg border border-line transition-colors bg-surface px-4 py-2 font-medium hover:border-action disabled:cursor-not-allowed disabled:text-muted disabled:opacity-60 disabled:hover:border-line";

/** Botão que abre a escolha de PDFs do sistema. */
export function FilePicker({ children, className, disabled, multiple, onFiles }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple={multiple}
        hidden
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = ""; // Permite escolher o mesmo arquivo de novo.
        }}
      />
      <button
        type="button"
        disabled={disabled}
        className={className}
        onClick={() => input.current?.click()}
      >
        {children}
      </button>
    </>
  );
}
