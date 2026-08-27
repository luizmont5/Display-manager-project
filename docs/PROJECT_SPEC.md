# Nínive Display Manager

## 1. Visão geral

O **Nínive Display Manager** é uma aplicação desktop desenvolvida para o Nínive Boutique Hotel com o objetivo de automatizar a criação e exportação de imagens informativas exibidas nas TVs do hotel.

O primeiro caso de uso será a geração automática da **Tábua de Marés de Porto de Cabedelo - PB**.

Atualmente, o processo é manual:

1. Um colaborador acessa um site de tábua de marés.
2. Localiza Porto de Cabedelo.
3. Consulta os dados da semana.
4. Copia manualmente datas, horários e alturas.
5. Edita uma imagem/template.
6. Salva as imagens.
7. Copia as imagens para um pendrive.
8. Conecta o pendrive à TV da recepção.

O objetivo do sistema é reduzir o processo para:

1. Abrir o aplicativo.
2. Atualizar os dados.
3. Conferir o preview.
4. Gerar as imagens.
5. Exportar para o pendrive.

---

# 2. Objetivo do MVP

O MVP deverá permitir:

- consultar automaticamente dados de maré;
- selecionar um período;
- utilizar Porto de Cabedelo como localização padrão;
- preencher um template visual com os dados recebidos;
- visualizar o resultado antes da exportação;
- gerar imagens PNG na resolução escolhida do template (16:9);
- exportar as imagens para uma pasta selecionada ou pendrive;
- editar o template visual através de um editor simples;
- salvar e reutilizar múltiplos templates.

O MVP NÃO deverá tentar ser um editor de imagens completo como Photoshop, Canva ou Figma.

O editor deverá ser específico para templates de displays.

---

# 3. Caso de uso principal

O fluxo principal será:

```text
Usuário
   ↓
Abrir aplicativo
   ↓
Selecionar/confirmar período
   ↓
Atualizar dados
   ↓
API de marés
   ↓
Normalização dos dados
   ↓
Preenchimento do template
   ↓
Preview
   ↓
Validação
   ↓
Geração PNG
   ↓
Exportação
   ↓
Pendrive
   ↓
TV
```

---

# 4. Tecnologias

## Linguagem

TypeScript.

Todo código novo deverá utilizar TypeScript sempre que possível.

Evitar JavaScript puro.

---

## Front-end

React.

Responsável por:

- interface;
- telas;
- formulários;
- preview;
- editor;
- estados da aplicação.

---

## Build

Vite.

---

## Desktop

Electron.

O Electron será responsável por integrar a interface React com os recursos nativos do sistema operacional.

A aplicação deverá utilizar uma arquitetura segura com:

- main process;
- renderer process;
- preload;
- IPC controlado.

Não expor diretamente APIs Node.js ao renderer.

---

## Editor visual

Fabric.js.

Fabric.js será utilizado para representar o template como um canvas composto por objetos editáveis.

A biblioteca permite trabalhar com canvas, textos e objetos gráficos e possui suporte moderno a TypeScript/Node.

---

## Persistência

MVP:

JSON local.

Não utilizar MySQL no MVP.

Estrutura inicial:

```text
data/
├── settings.json
├── templates/
│   └── tide-table.json
└── history/
```

SQLite poderá ser introduzido futuramente se o projeto precisar de histórico, múltiplos usuários ou múltiplos hotéis.

---

## API HTTP

Utilizar Fetch ou Axios.

Preferência inicial:

Fetch, para reduzir dependências.

---

## API de marés

Fonte inicial:

Tábua de Marés API V2.

Documentação:

https://tabuamare.api.br/docs

Base URL:

```text
https://tabuamare.api.br/api/v2
```

A API possui endpoint:

```text
GET /tabua-mare/{harbor}/{month}/{days}
```

O porto de Cabedelo deverá ser configurado através do identificador correspondente retornado pela API.

Não assumir cegamente que o ID será sempre `pb01`. O aplicativo deverá descobrir/validar o porto através dos endpoints oficiais da API.

A API também fornece:

```text
GET /states
GET /harbor_names/{state}
GET /harbors/{ids}
GET /tabua-mare/{harbor}/{month}/{days}
```

A API aceita uso sem chave e também API key. A API key deverá ser opcional no MVP.

---

# 5. Arquitetura

A aplicação deverá seguir aproximadamente:

```text
src/
├── main/
│   ├── index.ts
│   ├── ipc/
│   ├── services/
│   │   ├── tide/
│   │   ├── export/
│   │   └── filesystem/
│   └── config/
│
├── preload/
│   └── index.ts
│
├── renderer/
│   ├── components/
│   ├── pages/
│   ├── hooks/
│   ├── stores/
│   ├── services/
│   ├── editor/
│   ├── types/
│   └── App.tsx
│
├── shared/
│   ├── types/
│   ├── constants/
│   └── utils/
│
└── assets/
```

A estrutura pode ser ajustada durante o desenvolvimento se houver uma razão técnica clara.

Não criar uma arquitetura excessivamente complexa.

---

# 6. Separação de responsabilidades

## TideProvider

Responsável exclusivamente por comunicação com a fonte de dados.

Interface conceitual:

```typescript
interface TideProvider {
  getTides(harborId: string, dates: Date[]): Promise<TideDay[]>;
}
```

O restante da aplicação não deverá depender diretamente da implementação da API.

---

## TideService

Responsável por:

- determinar os dias necessários;
- consultar a API;
- tratar respostas;
- normalizar dados;
- validar os resultados;
- retornar um modelo interno consistente.

---

## TemplateService

Responsável por:

- carregar templates;
- salvar templates;
- validar templates;
- substituir campos dinâmicos;
- preparar dados para renderização.

---

## Renderer

Responsável por transformar:

```text
Template + TideData
```

em:

```text
PNG na resolução do template (16:9)
```

---

## ExportService

Responsável por:

- selecionar diretório;
- detectar/identificar unidade;
- criar diretório de saída;
- copiar arquivos;
- informar progresso;
- verificar se os arquivos foram realmente gravados.

---

# 7. Modelo de dados

Criar um modelo interno independente da API externa.

Exemplo:

```typescript
interface TideEvent {
  time: string;
  height: number;
  type?: 'high' | 'low';
}

interface TideDay {
  date: string;
  weekday: string;
  events: TideEvent[];
}

interface TidePeriod {
  location: string;
  startDate: string;
  endDate: string;
  days: TideDay[];
}
```

O sistema não deverá espalhar estruturas específicas da API pela aplicação.

A resposta externa deverá ser convertida para esse modelo.

---

# 8. Campos dinâmicos

O usuário não seleciona cada binding isolado no editor.

Os dados de um dia entram no canvas como uma **box de maré**.

Há três layouts prontos:

- **1 dia**: uma box grande, com marés, nascer do sol, pôr do sol e fase lunar;
- **7 dias**: sete boxes no padrão da tábua semanal;
- **mês**: boxes compactas para todos os dias do mês.

Nascer/pôr do sol e fase lunar não vêm da API de marés. São calculados no aplicativo com as coordenadas do porto (`GET /harbors/{ids}`) e a data da box.

O texto da box é refeito quando ela é redimensionada, para a fonte acompanhar o tamanho do card.

```text
{{periodo}}
{{local}}
{{dia_1_data}}
{{dia_1_semana}}
{{dia_1_mare_1_hora}}
{{dia_1_mare_1_altura}}
{{dia_1_mare_1_tipo}}
```

O editor expõe esses campos agrupados. O usuário adiciona, move e altera a box inteira.

Cada box pode ficar vinculada a uma data específica, e o template pode ter de 1 a 31 boxes.

Imagens, textos e boxes compartilham a mesma pilha de camadas: o usuário pode trazer um objeto à frente ou enviá-lo ao fundo.

A quantidade de marés na box é configurável e não fica limitada a quatro eventos.

---

# 9. Template

O template deverá ser salvo como JSON.

Exemplo conceitual:

```json
{
  "version": 1,
  "name": "Tábua semanal",
  "width": 1536,
  "height": 864,
  "objects": []
}
```

Os objetos deverão armazenar:

- posição;
- escala;
- rotação;
- texto;
- fonte;
- tamanho;
- cor;
- alinhamento;
- visibilidade;
- identificador;
- tipo;
- binding dinâmico, quando aplicável.

---

# 10. Bindings

Objetos de texto poderão possuir um binding.

Exemplo:

```json
{
  "type": "text",
  "text": "{{dia_1_mare_1_hora}}",
  "binding": "dia_1_mare_1_hora"
}
```

O texto exibido no preview será derivado dos dados atuais.

A substituição é genérica: qualquer `{{chave}}` é resolvida por um mapa `BindingValues`, sem `if` por campo. O mapa da tábua (`buildTideBindings`) apenas preenche chaves como `dia_1_mare_1_hora` a partir de `TidePeriod`.

O template não deverá ser alterado permanentemente quando novos dados forem carregados.

Os dados devem ser aplicados em tempo de renderização. O JSON continua com `{{periodo}}`; o canvas de preview e o PNG recebem os valores resolvidos.

---

# 11. Template de referência

A imagem fornecida pelo usuário representa o design atualmente utilizado pelo hotel.

Ela deverá ser armazenada no projeto como:

```text
assets/reference/tide-table-reference.jpg
```

Resolução:

```text
1536 × 864
```

Aspect ratio:

```text
16:9
```

A imagem deverá ser utilizada como referência visual para reconstrução do template.

O sistema não deve simplesmente modificar a imagem final inteira.

A intenção é separar:

```text
elementos estáticos
+
elementos dinâmicos
```

O template deverá eventualmente reproduzir visualmente o design da imagem de referência.

---

# 12. Tela principal

A tela principal deverá possuir:

```text
Nínive Display Manager

Tábua de Marés

Local:
Porto de Cabedelo - PB

Período:
[ data inicial ] → [ data final ]

[ Atualizar dados ]

Status:
✓ Dados carregados

Preview:
[ canvas ]

[ Gerar imagens ]

[ Exportar ]
```

Também deverá mostrar erros de forma clara.

---

# 13. Editor

O editor deverá permitir:

- mover objetos;
- redimensionar objetos;
- editar textos;
- alterar fonte;
- alterar tamanho;
- alterar cor;
- alinhar objetos;
- adicionar boxes de maré (data, semana e horários juntos);
- escolher quantas boxes o template terá, até 30 dias;
- vincular cada box a uma data;
- alterar o dia e a quantidade de marés da box selecionada;
- controlar camadas (frente e fundo) de imagens, textos e boxes;
- adicionar textos;
- adicionar imagens;
- remover objetos;
- salvar template.

O editor deverá possuir uma área de canvas com proporção 16:9.

O canvas poderá ser visualmente reduzido para caber na interface, mas sua resolução lógica deverá ser a mesma escolhida para o PNG, em proporção 16:9. O padrão inicial é:

```text
1536 × 864
```

---

# 14. Preview

O preview deverá representar o resultado final o mais fielmente possível.

O usuário deverá conseguir alternar entre:

```text
Preview
Editor
```

Quando os dados forem atualizados, o preview deverá ser atualizado automaticamente.

---

# 15. Validação

Antes de gerar as imagens, o sistema deverá validar:

- template carregado;
- resolução correta;
- período válido;
- localização configurada;
- dados encontrados;
- datas presentes;
- horários válidos;
- alturas válidas;
- bindings existentes;
- nenhum campo obrigatório sem dados.

Caso exista problema, impedir a exportação e informar exatamente o motivo.

Exemplo:

```text
Não foi possível gerar as imagens.

17/08/2026:
- Dados de maré incompletos.
- Esperados 4 eventos.
- Recebidos 2 eventos.
```

---

# 16. Geração das imagens

Cada dia deverá gerar uma imagem independente.

Exemplo:

```text
output/
├── mare-15-08-2026.png
├── mare-16-08-2026.png
├── mare-17-08-2026.png
└── mare-18-08-2026.png
```

Resolução:

```text
a mesma do template ativo (16:9)
```

Formato inicial:

```text
PNG
```

Não reduzir a resolução durante a geração.

---

# 17. Exportação

O usuário deverá poder selecionar uma pasta de destino.

O sistema deverá também permitir selecionar uma unidade USB.

Exemplo:

```text
Dispositivos encontrados:

E:\

[ Exportar para E:\ ]
```

Antes da exportação:

```text
4 imagens serão exportadas.

[Cancelar] [Exportar]
```

Durante:

```text
Exportando...

1/4
2/4
3/4
4/4
```

Após:

```text
Exportação concluída.

4 arquivos exportados com sucesso.
```

---

# 18. Segurança do Electron

Seguir as boas práticas atuais do Electron.

Utilizar:

```text
contextIsolation: true
nodeIntegration: false
```

O renderer não deverá acessar diretamente:

```text
fs
path
process
child_process
```

Essas operações deverão passar pelo preload/IPC.

Não expor uma API Node completa ao renderer.

A documentação oficial do Electron recomenda separar adequadamente processos e utilizar preload/IPC para recursos privilegiados.

---

# 19. API key

A API poderá funcionar sem chave inicialmente.

Caso uma API key seja utilizada:

- nunca colocar a chave diretamente no código;
- nunca colocar a chave no Git;
- nunca colocar a chave em arquivos versionados;
- utilizar configuração local;
- criar `.env.example`;
- adicionar `.env` ao `.gitignore`.

Importante: como a aplicação será desktop, uma API key distribuída junto com o aplicativo não pode ser considerada um segredo absoluto.

---

# 20. Tratamento de erros

O sistema deverá tratar:

- ausência de internet;
- timeout;
- erro HTTP;
- erro 429;
- resposta inválida;
- API indisponível;
- dados incompletos;
- template corrompido;
- erro de gravação;
- pendrive removido durante exportação;
- falta de espaço;
- arquivo bloqueado.

As mensagens para o usuário devem ser simples.

Não mostrar stack trace para usuários comuns.

---

# 21. Cache

Implementar cache simples dos dados consultados.

Objetivo:

- evitar chamadas desnecessárias;
- permitir que o usuário continue visualizando dados previamente carregados;
- reduzir dependência da internet.

O cache deverá possuir:

```text
data
location
period
fetchedAt
source
```

O cache não deverá substituir uma atualização solicitada explicitamente pelo usuário.

---

# 22. Histórico

No MVP, não é necessário banco de dados.

Entretanto, o sistema deverá manter uma estrutura que permita futuramente registrar:

```text
data da geração
período
fonte
template
arquivos gerados
resultado
```

---

# 23. Testes

Utilizar testes automatizados para as partes críticas.

Prioridade:

1. parser da API;
2. normalização dos dados;
3. validação;
4. substituição de bindings;
5. geração de nomes;
6. regras de período;
7. exportação.

Não é necessário testar visualmente cada pixel no MVP.

---

# 24. Qualidade do código

Regras:

- TypeScript strict;
- evitar `any`;
- funções pequenas;
- responsabilidades bem separadas;
- evitar código duplicado;
- não criar abstrações sem necessidade;
- comentários apenas quando agregarem contexto;
- nomes descritivos;
- tratamento explícito de erros;
- interfaces para contratos importantes.

---

# 25. O que NÃO implementar no MVP

Não implementar:

- autenticação;
- usuários;
- banco de dados remoto;
- servidor web;
- sistema multi-hotel;
- IA;
- chat;
- sincronização em nuvem;
- edição avançada de fotos;
- filtros de imagem;
- Photoshop-like features;
- login de funcionários;
- sistema de permissões complexo;
- atualização automática do aplicativo.

Esses recursos podem ser considerados futuramente.

---

# 26. Roadmap

## Fase 1 — Fundação

- [x] Criar projeto Electron + React + TypeScript + Vite
- [x] Configurar Electron
- [x] Configurar preload
- [x] Configurar IPC
- [x] Configurar ESLint
- [x] Configurar Prettier
- [x] Configurar testes
- [x] Criar estrutura de diretórios

## Fase 2 — API

- [x] Criar TideProvider
- [x] Conectar à API
- [x] Descobrir/validar Porto de Cabedelo
- [x] Consultar período
- [x] Normalizar resposta
- [x] Criar tratamento de erros
- [x] Criar cache

## Fase 3 — Template

- [x] Integrar Fabric.js
- [x] Criar canvas 16:9 com resolução configurável
- [x] Criar objetos de texto
- [x] Criar imagens
- [x] Criar bindings
- [x] Salvar template
- [x] Carregar template

## Fase 4 — Bindings (project.mdc) / Editor

- [x] Mecanismo genérico `{{chave}}` → valor
- [x] `{{dia_1_mare_1_hora}}` resolvido a partir do `TidePeriod`
- [x] Template JSON preserva placeholders
- [x] Preview e PNG aplicam dados em tempo de renderização
- [x] Selecionar objetos
- [x] Mover
- [x] Redimensionar
- [x] Editar texto
- [x] Editar propriedades
- [x] Adicionar objetos
- [x] Remover objetos
- [x] Salvar template

## Fase 5 — Template da tábua (project.mdc) / Renderização

- [x] Layout 1536 × 864
- [x] Logo, título, período e localização
- [x] Quatro colunas/dias com horários e alturas
- [x] Elementos decorativos
- [x] Dados preenchidos pelo TideService
- [x] Aplicar dados da API
- [x] Atualizar bindings
- [x] Preview (mesmo recorte da primeira imagem gerada)
- [x] Exportar PNG

## Fase 6 — Preview e validação (project.mdc)

- [x] Preview da imagem final (mesmo renderer do PNG)
- [x] Validar antes de gerar: API, dados, template, datas, dados completos, canvas
- [x] Impedir a geração quando houver erro
- [x] Informar o motivo na interface

## Fase 7 — USB / pasta

- [x] Selecionar pasta
- [ ] Identificar drives
- [ ] Exportar para USB
- [ ] Mostrar progresso
- [ ] Validar arquivos

## Fase 8 — Empacotamento

- [ ] Configurar Electron Forge
- [ ] Criar build Windows
- [ ] Testar instalação
- [ ] Testar aplicação fora do ambiente de desenvolvimento

---

# 27. Critério de sucesso do MVP

O projeto será considerado funcional quando um funcionário conseguir:

```text
Abrir aplicativo
      ↓
Selecionar período
      ↓
Clicar "Atualizar"
      ↓
Dados de Porto de Cabedelo aparecem
      ↓
Preview da imagem é atualizado
      ↓
Clicar "Gerar imagens"
      ↓
PNGs na resolução do template são criados
      ↓
Conectar pendrive
      ↓
Selecionar pendrive
      ↓
Clicar "Exportar"
      ↓
Arquivos são copiados
```

sem precisar:

- abrir navegador;
- acessar manualmente o site;
- copiar dados;
- abrir Photoshop/Canva;
- editar textos;
- renomear arquivos;
- copiar manualmente os arquivos.

---

# 28. Princípio arquitetural principal

O projeto deve ser pensado como:

```text
DADOS
  +
TEMPLATE
  =
IMAGEM
```

e não como:

```text
IMAGEM
  +
edição manual
```

Essa distinção é fundamental para permitir que o projeto seja expandido posteriormente para outros displays do hotel.
