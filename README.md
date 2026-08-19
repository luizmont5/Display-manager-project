# Nínive Display Manager

Aplicação desktop Windows para automatizar a criação de imagens informativas do Nínive Boutique Hotel. O primeiro conteúdo atendido será a Tábua de Marés de Porto de Cabedelo - PB.

## Requisitos

- Node.js 24 ou versão LTS compatível
- npm
- Windows para gerar o instalador Squirrel

## Desenvolvimento

```bash
npm install
npm run dev
```

O comando inicia o Vite e abre a interface React dentro de uma janela Electron.

## Validação

```bash
npm run typecheck
npm run lint
npm test
npm run format:check
```

## Build e empacotamento

```bash
npm run build
npm run make
```

`build` valida o TypeScript e cria o pacote da aplicação em `out/`. `make` também gera os distribuíveis configurados pelo Electron Forge.

## Estrutura atual

```text
src/
├── main/       # Processo principal, IPC, TideService e TemplateService
├── preload/    # API controlada exposta ao renderer
├── renderer/   # Interface React e editor Fabric.js
└── shared/     # Contratos compartilhados entre processos
```

O renderer usa `contextIsolation: true` e `nodeIntegration: false`. A consulta à API de marés e a persistência de templates ocorrem apenas no processo principal, via `window.desktopApi`.

Copie `.env.example` para `.env` se quiser definir `TIDE_API_BASE_URL` ou `TIDE_API_KEY`. A chave é opcional.

## Estado do projeto

A Fase 4 trata os bindings dinâmicos: `{{dia_1_mare_1_hora}}` vira o horário real no preview e no PNG, sem alterar o JSON do template. O mapa de valores vem do `TidePeriod`; a substituição é genérica.
