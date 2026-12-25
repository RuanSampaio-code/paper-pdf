/** Folha com uma tarja. O mesmo desenho está em public/favicon.svg. */
export function LogoMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden="true">
      <path
        d="M7 2h12l8 8v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"
        className="fill-action"
      />
      <path d="M19 2l8 8h-6a2 2 0 0 1-2-2z" className="fill-surface opacity-55" />
      <path d="M9.5 15.5h13v5h-13z" className="fill-surface" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <>
      Paper<span className="text-action">PDF</span>
    </>
  );
}
