import type { ReactNode } from "react";
import { LogoMark, Wordmark } from "../shared/Logo.tsx";
import { hashes } from "../shared/routes.ts";
import { EditIllustration, MergeIllustration } from "./illustrations.tsx";

interface ToolCardProps {
  id: string;
  href: string;
  title: string;
  description: string;
  illustration: ReactNode;
}

function ToolCard({ id, href, title, description, illustration }: ToolCardProps) {
  return (
    <a
      href={href}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-descricao`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-[border-color,box-shadow,translate] duration-200 hover:-translate-y-0.5 hover:border-action hover:shadow-lg focus-visible:border-action active:translate-y-0 motion-reduce:transition-none"
    >
      <div className="h-40 overflow-hidden border-b border-line bg-action/10 sm:h-52">
        {illustration}
      </div>
      <div className="p-5 sm:p-6">
        <h2
          id={`${id}-titulo`}
          className="text-xl font-semibold transition-colors group-hover:text-action"
        >
          {title}
        </h2>
        <p id={`${id}-descricao`} className="mt-1.5 text-muted">
          {description}
        </p>
      </div>
    </a>
  );
}

export function HomeScreen() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-6 sm:py-16">
      <h1 className="flex items-center gap-3 text-5xl font-bold tracking-tight sm:gap-4 sm:text-7xl">
        <LogoMark className="-ml-1.5 size-12 sm:-ml-2.5 sm:size-18" />
        <span>
          <Wordmark />
        </span>
      </h1>
      <p className="mt-5 max-w-xl text-lg text-pretty text-muted sm:text-xl">
        Edite, proteja e mescle PDFs no navegador. Seus arquivos não saem do seu aparelho.
      </p>
      <div className="mt-10 grid gap-5 sm:mt-14 sm:grid-cols-2 sm:gap-6">
        <ToolCard
          id="editar"
          href={hashes.edit}
          title="Editar PDF"
          description="Escreva, marque, borre ou remova o que quiser em um arquivo."
          illustration={<EditIllustration />}
        />
        <ToolCard
          id="mesclar"
          href={hashes.merge}
          title="Mesclar PDF"
          description="Junte vários arquivos e escolha a ordem de cada página."
          illustration={<MergeIllustration />}
        />
      </div>
      <footer className="mt-10 text-sm text-muted sm:mt-14">
        Software livre sob a licença AGPL-3.0.{" "}
        <a
          href="https://github.com/RuanSampaio-code/paper-pdf"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-action underline underline-offset-4"
        >
          Ver código-fonte
        </a>
      </footer>
    </main>
  );
}
