# PaperPDF

Editor de PDF que roda inteiro no navegador. Edita e mescla arquivos sem login, sem servidor e sem enviar nada para fora do seu aparelho.

**Acesse:** <https://ruansampaio-code.github.io/paper-pdf/>

![Página inicial do PaperPDF](docs/inicio.png)

## O que faz

**Editar PDF**

- Escrever texto na página, com escolha de tamanho e cor
- Marcar trechos em amarelo, verde ou rosa
- Remover palavras e apagar áreas
- Borrar trechos, para mostrar que havia conteúdo ali sem revelar qual
- Desfazer e refazer

**Mesclar PDF**

- Juntar vários arquivos
- Ver todas as páginas e arrastá-las para mudar a ordem
- Remover páginas

Tem tema claro e escuro e funciona no computador e no celular.

![Escrevendo em um PDF](docs/editor.png)

## Remoção de verdade

Remover, apagar e borrar tiram o texto do arquivo, em vez de só desenhar algo por cima. O borrão é gerado depois que o texto original já saiu.

O app avisa quando não consegue garantir tudo: texto que continua em metadados, índice ou comentários, anexos não verificados e desenhos maiores que a área, que são apenas cobertos. Confira o arquivo final antes de compartilhar algo sensível.

## Tecnologias

| Parte | Ferramenta |
|---|---|
| Interface | React 19, TypeScript, Tailwind CSS 4 |
| Motor de PDF | MuPDF.js (WebAssembly) em um Web Worker |
| Arrastar páginas | dnd-kit |
| Build | Vite 8 |
| Testes | Vitest, Playwright e pdf.js |

## Como rodar

Requer Node.js 22.18 ou mais novo.

```sh
npm install
npm run dev
```

Abra <http://localhost:5173>.

| Comando | O que faz |
|---|---|
| `npm run build` | Gera a versão de produção em `dist/` |
| `npm test` | Testa o motor de PDF e as regras de seleção |
| `npm run e2e` | Testa o app no navegador (usa o Microsoft Edge instalado) |
| `npm run typecheck` | Confere os tipos |

## Estrutura

```
src/
  pdf/      motor: leitura, edição, borrão e mesclagem
  editor/   tela de edição
  merge/    tela de mesclagem
  home/     página inicial
  shared/   cabeçalho, rotas, tema e componentes comuns
tests/      testes do motor
e2e/        testes no navegador
```

## Limitações

- PDFs com senha não abrem.
- Mesclar não mantém campos de formulário nem links internos.
- O texto escrito usa uma única fonte (Helvetica), sem emojis.
- Páginas digitalizadas não têm texto selecionável; nelas, use as ferramentas de área.

## Licença

Copyright (C) 2026 RuanSampaio-code

Distribuído sob a [GNU AGPL-3.0 ou posterior](LICENSE), a mesma licença do MuPDF.js. Você pode usar, modificar e distribuir o código. Quem distribuir uma versão, ou oferecer uma versão modificada pela internet, precisa disponibilizar o código-fonte dela sob a mesma licença.
