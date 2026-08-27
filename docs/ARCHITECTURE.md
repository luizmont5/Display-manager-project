# Nínive Display Manager — Architecture

## 1. Objetivo

Este documento define a arquitetura técnica do Nínive Display Manager.

A aplicação é um software desktop Windows destinado à criação automatizada de imagens informativas para as TVs do Nínive Boutique Hotel.

O primeiro caso de uso é a geração automática das imagens semanais da Tábua de Marés de Porto de Cabedelo - PB.

---

# 2. Princípio arquitetural

O sistema deve ser construído seguindo o princípio:

```text
Dados + Template = Imagem final
```

A aplicação não deve tratar a imagem final como um arquivo que precisa ser editado manualmente.

Em vez disso, deve existir:

```text
Template
    +
Dados dinâmicos
    ↓
Renderização
    ↓
PNG na resolução do template (16:9)
```

Isso permitirá que o mesmo mecanismo seja utilizado posteriormente para outros tipos de conteúdo do hotel.

---

# 3. Arquitetura geral

```text
┌──────────────────────────────────────────────────────┐
│                    ELECTRON                          │
│                                                      │
│  ┌────────────────────────────────────────────────┐  │
│  │                Main Process                    │  │
│  │                                                │  │
│  │  Tide Service                                  │  │
│  │  Template Service                              │  │
│  │  Export Service                                │  │
│  │  Settings Service                              │  │
│  │  Filesystem                                    │  │
│  └───────────────────────┬────────────────────────┘  │
│                          │ IPC                       │
│  ┌───────────────────────▼────────────────────────┐  │
│  │                    Preload                     │  │
│  │              Controlled API                   │  │
│  └───────────────────────┬────────────────────────┘  │
│                          │                           │
│  ┌───────────────────────▼────────────────────────┐  │
│  │              React Renderer                    │  │
│  │                                                │  │
│  │  Dashboard                                    │  │
│  │  Editor                                       │  │
│  │  Preview                                      │  │
│  │  Settings                                     │  │
│  └────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────┘
```

---

# 4. Camadas

A aplicação deverá ser dividida conceitualmente em quatro camadas.

## 4.1 Presentation

Responsável pela interface React.

Inclui:

- Dashboard;
- Editor;
- Preview;
- Configurações;
- mensagens de erro;
- indicadores de carregamento;
- progresso de exportação.

Não deve conter lógica de filesystem, chamadas diretas à API externa ou lógica de negócio complexa.

---

## 4.2 Application

Responsável pelos fluxos da aplicação.

Exemplos:

```text
Atualizar dados
Gerar preview
Validar template
Gerar imagens
Exportar imagens
```

Essa camada coordena os serviços.

---

## 4.3 Domain

Contém os modelos e regras próprias do sistema.

Exemplos:

```text
TideDay
TideEvent
TidePeriod
Template
TemplateObject
TemplateBinding
ExportResult
```

O domínio não deve depender diretamente de Electron ou React.

---

## 4.4 Infrastructure

Responsável por recursos externos:

- API de marés;
- filesystem;
- Electron IPC;
- USB;
- armazenamento local.

---

# 5. Estrutura de diretórios

A estrutura inicial preferencial é:

```text
src/
├── main/
│   ├── index.ts
│   │
│   ├── ipc/
│   │   ├── tideIpc.ts
│   │   ├── templateIpc.ts
│   │   └── systemIpc.ts
│   │
│   ├── services/
│   │   ├── tideService.ts
│   │   ├── templateService.ts
│   │   ├── exportService.ts
│   │   └── settingsService.ts
│   │
│   └── config/
│       └── appConfig.ts
│
├── preload/
│   └── index.ts
│
├── renderer/
│   ├── components/
│   │   ├── AppLayout.tsx
│   │   ├── TideDashboard.tsx
│   │   └── TideEditor.tsx
│   │
│   ├── editor/
│   │   ├── TideTemplateEditor.tsx
│   │   └── editorService.ts
│   │
│   ├── hooks/
│   │   └── useTides.ts
│   │
│   ├── services/
│   │   └── rendererService.ts
│   │
│   ├── pages/
│   │   ├── DashboardPage.tsx
│   │   ├── EditorPage.tsx
│   │   └── SettingsPage.tsx
│   │
│   ├── App.tsx
│   └── main.tsx
│
└── shared/
    ├── types/
    │   ├── tide.ts
    │   ├── template.ts
    │   ├── export.ts
    │   └── app.ts
    │
    ├── constants/
    │   └── appConstants.ts
    │
    └── utils/
        └── sharedUtils.ts
```

Essa estrutura é uma referência.

Ela não deve ser seguida cegamente.

---

# 6. Regra de modularização

O projeto deve utilizar **módulos por domínio**, não um arquivo por função.

Não criar:

```text
tideParser.ts
tideValidator.ts
tideFormatter.ts
tideMapper.ts
tideCache.ts
```

se essas funcionalidades forem pequenas e fizerem parte do mesmo domínio.

Preferir:

```text
tideService.ts
```

contendo as funções relacionadas.

A mesma regra vale para:

- hooks;
- componentes;
- IPC;
- types;
- utils;
- editor;
- exportação.

Um novo arquivo só deve ser criado quando houver uma justificativa arquitetural real.

---

# 7. Main Process

O Main Process possui acesso aos recursos do sistema operacional.

Responsabilidades:

- criar a janela;
- acessar filesystem;
- consultar APIs quando apropriado;
- armazenar configurações;
- gerar/exportar arquivos;
- controlar IPC.

O Main Process não deve conter código de UI.

---

# 8. Renderer Process

O Renderer utiliza React.

Responsabilidades:

- renderizar interface;
- gerenciar estado visual;
- interagir com Fabric.js;
- mostrar preview;
- solicitar operações ao Main Process através do preload.

O Renderer não deve acessar diretamente:

```text
fs
path
child_process
os
process
```

ou outras APIs privilegiadas do Node.js.

---

# 9. Preload

O Preload será a ponte entre Renderer e Main.

Deve expor apenas operações necessárias.

Exemplo conceitual:

```typescript
window.api.tides.getPeriod(...)
window.api.templates.load(...)
window.api.templates.save(...)
window.api.export.selectFolder(...)
window.api.export.generate(...)
```

Não expor:

```typescript
window.node;
window.fs;
window.process;
```

ou qualquer API genérica que dê acesso irrestrito ao Node.

---

# 10. IPC

Os canais IPC devem ser agrupados por domínio.

Preferir:

```text
tideIpc.ts
templateIpc.ts
systemIpc.ts
```

em vez de criar um arquivo para cada operação.

Exemplo:

```text
tide:get-period
tide:refresh
tide:get-location
```

```text
template:load
template:save
template:list
```

```text
system:select-folder
system:get-drives
system:export
```

Os nomes dos canais devem ser explícitos e consistentes.

---

# 11. Serviço de marés

O serviço de marés será responsável por:

- consultar o provider;
- normalizar dados;
- validar dados;
- aplicar cache;
- fornecer um modelo interno consistente.

Interface conceitual:

```typescript
interface TideProvider {
  getTides(harborId: string, dates: Date[]): Promise<TideDay[]>;
}
```

A implementação inicial será:

```text
TabuaMareApiProvider
```

O restante da aplicação não deve conhecer detalhes específicos da API externa.

---

# 12. Template Service

Responsável por:

- carregar templates;
- salvar templates;
- validar templates;
- obter bindings;
- aplicar dados;
- preparar renderização.

Não deve depender de React.

---

# 13. Template

O template será representado por JSON.

Exemplo:

```json
{
  "version": 1,
  "name": "Tábua semanal",
  "width": 1536,
  "height": 864,
  "objects": []
}
```

Cada objeto poderá possuir:

```text
id
type
position
scale
rotation
properties
binding
```

---

# 14. Binding

Um objeto de texto poderá possuir:

```json
{
  "type": "text",
  "text": "{{dia_1_mare_1_hora}}",
  "binding": "dia_1_mare_1_hora"
}
```

O template não deve armazenar permanentemente o valor retornado pela API.

O binding será resolvido durante a renderização.

`applyBindings` substitui tokens `{{chave}}` em qualquer texto. Campos ausentes viram `—`. O `TemplateService` expõe o mesmo mecanismo no processo principal; o editor guarda o texto-fonte (`sourceText`) para não gravar valores da API no JSON.

---

# 15. Fabric.js

Fabric.js será responsável pelo editor visual.

O template padrão da recepção (`tv`) usa canvas 1536 × 864, fundo `#FAF6F0`, círculos concêntricos nos cantos superiores, logo Nínive, título **TÁBUA DE MARÉS**, período (`{{periodo_extenso}}`), quatro cards de maré (hora e altura), ondas, localização (`{{local}}`) e nota de fuso no rodapé. Semana (7 dias), dia único e mês continuam disponíveis no editor.

```text
1536 × 864
```

A interface poderá exibi-lo em escala reduzida.

A escala visual não pode alterar a resolução final. Canvas, preview e PNG usam o mesmo tamanho.

O editor deve permitir inicialmente:

- seleção;
- movimentação;
- redimensionamento;
- edição de texto;
- alteração de propriedades;
- imagens;
- exclusão;
- boxes de maré agrupadas;
- datas por box;
- camadas (frente/fundo);
- bindings;
- salvar/carregar.

---

# 16. Renderização

O fluxo de renderização será:

```text
TidePeriod
     +
Template
     ↓
Binding Resolver
     ↓
Fabric Canvas
     ↓
PNG na resolução do template
```

A renderização deve ser determinística.

Os mesmos:

```text
dados + template
```

devem produzir o mesmo resultado visual.

---

# 17. Preview

O preview utiliza os mesmos dados e template utilizados para geração.

Evitar implementar um sistema visual separado para preview e outro para exportação.

Sempre que possível:

```text
Preview
   ↓
mesmo template
   ↓
mesmo renderer
   ↓
Export
```

Isso reduz discrepâncias entre o que o usuário vê e o arquivo gerado.

---

# 18. Exportação

O ExportService deverá:

1. receber imagens prontas;
2. solicitar diretório;
3. criar diretório quando necessário;
4. gravar arquivos;
5. informar progresso;
6. validar gravação;
7. retornar resultado.

Formato:

```text
PNG
mesma resolução do template (16:9)
```

---

# 19. USB

USB deve ser tratado como um diretório do sistema operacional.

Não implementar comunicação proprietária com pendrives.

O sistema deve:

```text
listar drives
↓
usuário seleciona
↓
validar destino
↓
exportar arquivos
```

Se o pendrive for removido durante a operação, a exportação deverá falhar de maneira controlada e informar o usuário.

---

# 20. Persistência

No MVP utilizar filesystem local.

Estrutura:

```text
data/
├── settings.json
├── templates/
│   └── tide-table.json
├── cache/
│   └── tides/
└── history/
```

Não utilizar MySQL.

---

# 21. Configurações

As configurações deverão conter apenas dados necessários.

Exemplo:

```json
{
  "location": {
    "state": "PB",
    "harborId": "",
    "harborName": "Porto de Cabedelo - PB"
  },
  "api": {
    "baseUrl": "https://tabuamare.api.br/api/v2"
  },
  "output": {
    "format": "png",
    "width": 1536,
    "height": 864
  }
}
```

O `harborId` deverá ser confirmado através da API.

---

# 22. Cache

O sistema poderá armazenar localmente os últimos dados consultados.

O cache deve identificar:

```text
source
harbor
period
fetchedAt
data
```

O cache não deve substituir uma atualização manual solicitada pelo usuário.

---

# 23. Fluxo de atualização

```text
Usuário
   ↓
Atualizar
   ↓
TideService
   ↓
TideProvider
   ↓
API
   ↓
Resposta
   ↓
Normalização
   ↓
Validação
   ↓
Cache
   ↓
Renderer
   ↓
Preview
```

---

# 24. Fluxo de geração

```text
Usuário
   ↓
Gerar imagens
   ↓
Validar dados
   ↓
Validar template
   ↓
Aplicar bindings
   ↓
Renderizar
   ↓
PNG
   ↓
Validar arquivo
   ↓
Output
```

A validação ocorre em `validateGeneration` (domínio compartilhado). O checklist da tela Dados cobre API disponível, dados carregados, template, datas, dados completos e canvas 16:9. Se algum item falhar, a geração não abre o seletor de pasta e não grava PNG.

---

# 25. Tratamento de erros

Erros devem ser classificados.

Exemplo:

```typescript
type AppError =
  | 'NETWORK_ERROR'
  | 'API_ERROR'
  | 'RATE_LIMIT'
  | 'INVALID_DATA'
  | 'TEMPLATE_ERROR'
  | 'EXPORT_ERROR'
  | 'FILESYSTEM_ERROR';
```

A UI deve receber mensagens amigáveis.

Não exibir stack traces para usuários.

Logs técnicos podem ser registrados separadamente.

---

# 26. Segurança

Electron deverá utilizar:

```text
contextIsolation: true
nodeIntegration: false
```

Não expor APIs Node diretamente.

Não executar código arbitrário vindo dos templates.

Não permitir que um template execute JavaScript.

Templates devem ser dados, não código executável.

---

# 27. API Key

A API key deve ser opcional.

Caso seja utilizada:

- nunca hardcodar;
- nunca versionar;
- nunca colocar em Git;
- utilizar configuração local.

A aplicação desktop não deve considerar uma API key distribuída no cliente como segredo absoluto.

---

# 28. Dependências

Antes de adicionar uma nova dependência, avaliar:

1. Ela resolve um problema real?
2. O problema pode ser resolvido com APIs já existentes?
3. A dependência é mantida?
4. Ela aumenta significativamente a complexidade?

Evitar dependências desnecessárias.

---

# 29. Testes

Priorizar testes de:

```text
TideService
TideProvider
normalização
validação
bindings
TemplateService
ExportService
```

Testes visuais pixel-perfect não são prioridade no MVP.

---

# 30. Evolução futura

A arquitetura deve permitir futuramente:

```text
Tábua de Marés
       │
       ├── Template de maré
       │
       ├── Template de previsão
       │
       ├── Template de café da manhã
       │
       ├── Template de eventos
       │
       └── Template de avisos
```

O sistema não deve possuir lógica específica de "Tábua de Marés" em partes genéricas do renderer.

A tábua é apenas o primeiro tipo de conteúdo.

---

# 31. Regra arquitetural final

Priorizar:

```text
simplicidade
+
coesão
+
baixo acoplamento
+
facilidade de manutenção
```

Evitar:

```text
overengineering
+
microarquitetura
+
microarquivos
+
abstrações especulativas
```

A arquitetura deve ser suficientemente organizada para crescer, mas suficientemente simples para que um único desenvolvedor consiga entender todo o projeto.
