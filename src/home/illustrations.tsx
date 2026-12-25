// O papel é branco nos dois temas, como as páginas dentro das ferramentas.
const PAPER = "#ffffff";
const EDGE = "#c3cec9";
const TEXT = "#cdd6d2";

const motion =
  "transition-transform duration-300 ease-out motion-reduce:transition-none [transform-box:fill-box]";

const line = (x: number, y: number, width: number) => (
  <rect key={`${x}-${y}`} x={x} y={y} width={width} height="7" rx="2" fill={TEXT} />
);

/** Página com um trecho marcado e outro coberto; ao passar o mouse, a tarja avança. */
export function EditIllustration() {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMin slice" className="size-full" aria-hidden="true">
      <rect x="75" y="16" width="170" height="220" rx="4" fill={PAPER} stroke={EDGE} />
      {line(95, 34, 84)}
      {line(95, 54, 130)}
      <rect x="92" y="70" width="82" height="15" rx="2" fill="#ffe640" />
      <rect x="95" y="74" width="76" height="7" rx="2" fill="#8d8228" />
      {line(178, 74, 40)}
      {line(95, 99, 130)}
      <rect
        x="92"
        y="94"
        width="136"
        height="17"
        rx="2"
        className={`fill-[#18211e] origin-left scale-x-55 group-hover:scale-x-100 group-focus-visible:scale-x-100 ${motion}`}
      />
      {line(95, 124, 110)}
      {line(95, 144, 130)}
      {line(95, 164, 96)}
      {line(95, 184, 122)}
    </svg>
  );
}

const sheet = (x: number, color: string) => (
  <>
    <rect x={x} y="40" width="104" height="136" rx="4" fill={PAPER} stroke={EDGE} />
    <rect x={x + 14} y="56" width="42" height="9" rx="2" fill={color} />
    {[76, 92, 108, 124, 140].map((y, index) => line(x + 14, y, index === 4 ? 48 : 76))}
  </>
);

/** Folhas de dois arquivos; ao passar o mouse, elas se juntam. */
export function MergeIllustration() {
  const group = `origin-center ${motion}`;
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true">
      <g className={`-rotate-6 group-hover:translate-x-8 group-hover:-rotate-2 group-focus-visible:translate-x-8 group-focus-visible:-rotate-2 ${group}`}>
        {sheet(44, "#0b6b50")}
      </g>
      <g className={`rotate-6 group-hover:-translate-x-8 group-hover:rotate-2 group-focus-visible:-translate-x-8 group-focus-visible:rotate-2 ${group}`}>
        {sheet(172, "#e0a100")}
      </g>
    </svg>
  );
}
