import type * as mupdf from "mupdf";

/** Quatro cantos (x, y) de um trecho de texto, no espaço da página. */
export type Quad = mupdf.Quad;
export type Rgb = [number, number, number];

export interface TextChar {
  c: string;
  quad: Quad;
}

/** Linhas da página, na ordem de leitura. */
export type PageText = TextChar[][];

export type Edit = {
  /** Índice da página, a partir de 0. */
  page: number;
  /** Um quad por linha de texto; em "erase" e "blur", um por área; em "write", a caixa toda. */
  quads: Quad[];
} & (
  | { kind: "remove"; text: string }
  | { kind: "highlight"; text: string; color: Rgb }
  | { kind: "erase" }
  | { kind: "blur" }
  /** Texto novo, a partir do canto superior esquerdo da caixa. */
  | { kind: "write"; text: string; size: number; color: Rgb }
);

export interface PageSize {
  width: number;
  height: number;
}

export interface RenderedPage extends PageSize {
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

export interface ExportResult {
  file: Uint8Array<ArrayBuffer>;
  /** O texto removido ainda existe fora das páginas: metadados, índice, comentários. */
  leftoverText: boolean;
  /** Há anexos, cujo conteúdo não é verificado. */
  uncheckedAttachments: boolean;
  /** Um desenho maior que a área foi só coberto: continua no arquivo. */
  coveredDrawings: boolean;
  /** Caracteres escritos que a fonte não tem, como emojis: ficaram de fora. */
  missingCharacters: string;
}
