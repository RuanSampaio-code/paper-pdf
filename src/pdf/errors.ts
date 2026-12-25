export type PdfErrorCode = "password" | "invalid" | "unknown";

const messages: Record<PdfErrorCode, string> = {
  password: "Este PDF tem senha. Remova a senha e adicione de novo.",
  invalid: "Este arquivo está corrompido ou não é um PDF.",
  unknown: "Não foi possível processar o PDF. Tente de novo.",
};

export class PdfError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode) {
    super(messages[code]);
    this.name = "PdfError";
    this.code = code;
  }
}

export const errorMessage = (error: unknown) =>
  (error instanceof PdfError ? error : new PdfError("unknown")).message;
