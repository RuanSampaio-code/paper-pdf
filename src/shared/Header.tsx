import type { ReactNode } from "react";
import { LogoMark, Wordmark } from "./Logo.tsx";
import { hashes, type Route } from "./routes.ts";
import { type Theme, useTheme } from "./theme.ts";

const links: { route: Route; label: string; short: string }[] = [
  { route: "home", label: "Início", short: "Início" },
  { route: "edit", label: "Editar PDF", short: "Editar" },
  { route: "merge", label: "Mesclar PDF", short: "Mesclar" },
];

const themes: { value: Theme; label: string; icon: ReactNode }[] = [
  {
    value: "light",
    label: "Claro",
    icon: (
      <>
        <circle cx="10" cy="10" r="3.5" />
        <path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4" />
      </>
    ),
  },
  {
    value: "dark",
    label: "Escuro",
    icon: <path d="M16.8 12.2A7.2 7.2 0 0 1 7.8 3.2a7.2 7.2 0 1 0 9 9z" />,
  },
];

export function Header({ route }: { route: Route }) {
  const [theme, setTheme] = useTheme();

  return (
    <header className="flex shrink-0 items-center gap-1 border-b border-line bg-surface px-3 sm:gap-3 sm:px-6">
      <a
        href={hashes.home}
        aria-label="PaperPDF, página inicial"
        className="flex items-center gap-2 rounded-md py-2 pr-1 text-lg font-bold tracking-tight"
      >
        <LogoMark className="size-7" />
        <span className="hidden sm:inline">
          <Wordmark />
        </span>
      </a>
      <nav aria-label="Principal" className="flex self-stretch">
        {links.map(({ route: target, label, short }) => (
          <a
            key={target}
            href={hashes[target]}
            aria-label={label}
            aria-current={target === route ? "page" : undefined}
            className="flex items-center border-b-2 border-transparent px-2.5 py-3.5 text-sm font-medium text-muted transition-colors hover:text-ink aria-[current=page]:border-action aria-[current=page]:text-ink sm:px-3"
          >
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </a>
        ))}
      </nav>
      <div
        role="group"
        aria-label="Tema"
        className="ml-auto flex items-center rounded-lg border border-line bg-canvas p-0.5"
      >
        {themes.map(({ value, label, icon }) => (
          <button
            key={value}
            type="button"
            aria-label={label}
            title={`Tema ${label.toLowerCase()}`}
            aria-pressed={theme === value}
            className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:text-ink aria-pressed:bg-surface aria-pressed:text-action aria-pressed:shadow-sm"
            onClick={() => setTheme(value)}
          >
            <svg
              viewBox="0 0 20 20"
              className="size-4.5 fill-none stroke-current"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {icon}
            </svg>
          </button>
        ))}
      </div>
    </header>
  );
}
