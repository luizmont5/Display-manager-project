# Nínive Display Manager — API Documentation

## 1. Objetivo

Este documento define como o Nínive Display Manager deverá se comunicar com a API de dados de maré.

A fonte inicial de dados será a **Tábua de Marés API V2**.

Documentação oficial:

https://tabuamare.api.br/docs

Base URL:

```text
https://tabuamare.api.br/api/v2
```

A API atualmente está documentada como V2 e possui formato JSON.

---

# 2. Princípio de integração

O restante da aplicação não deve depender diretamente da estrutura da API externa.

Fluxo:

```text
Tábua de Marés API
        ↓
TabuaMareApiProvider
        ↓
TideService
        ↓
Modelo interno
        ↓
Renderer
```

Nunca utilizar diretamente objetos retornados pela API dentro dos componentes React.

---

# 3. Provider

Criar:

```text
TabuaMareApiProvider
```

Implementando:

```typescript
interface TideProvider {
  getTides(harborId: string, dates: Date[]): Promise<TideDay[]>;
}
```

O Provider é responsável por:

- HTTP;
- autenticação;
- URLs;
- parsing;
- erros HTTP;
- resposta externa.

O `TideService` é responsável pelas regras de negócio.

---

# 4. Base URL

```text
https://tabuamare.api.br/api/v2
```

A URL não deve ser espalhada pelo código.

Utilizar configuração:

```text
TIDE_API_BASE_URL
```

Default:

```text
https://tabuamare.api.br/api/v2
```

A documentação atual informa que a API está ativa e utiliza JSON.

---

# 5. Autenticação

A API permite utilização sem API key.

Sem chave, a documentação informa:

```text
16 requisições/minuto
cota mensal ilimitada
```

Com API key gratuita:

```text
64 requisições/minuto
32.000 requisições/mês
```

A autenticação pode ser enviada através de:

```http
Authorization: Bearer <api_key>
```

ou:

```http
X-Api-Key: <api_key>
```

Para o MVP, API key deve ser opcional.

---

# 6. Endpoint — Estados

## Request

```http
GET /states
```

URL completa:

```text
https://tabuamare.api.br/api/v2/states
```

Esse endpoint retorna os estados costeiros disponíveis.

A documentação lista, entre outros:

```text
PB - Paraíba
```

---

# 7. Endpoint — Portos por estado

## Request

```http
GET /harbor_names/{state}
```

Exemplo:

```http
GET /harbor_names/pb
```

URL:

```text
https://tabuamare.api.br/api/v2/harbor_names/pb
```

O parâmetro `state` deve utilizar a sigla do estado em minúsculo.

Exemplo:

```text
pb
```

Esse endpoint é utilizado para descobrir os portos disponíveis na Paraíba.

---

# 8. Descoberta do Porto de Cabedelo

O aplicativo deve identificar o porto de Cabedelo através da API.

Fluxo recomendado:

```text
GET /harbor_names/pb
        ↓
localizar Porto de Cabedelo
        ↓
obter ID correspondente
        ↓
armazenar ID em configuração
```

Não assumir permanentemente que o ID será `pb01`.

A documentação apresenta `pb01` como exemplo de ID, mas o aplicativo deverá validar o ID através da API.

---

# 9. Endpoint — Informações do porto

## Request

```http
GET /harbors/{ids}
```

Exemplo documentado:

```http
GET /harbors/[pb01]
```

Esse endpoint pode ser utilizado para obter informações detalhadas de um porto.

---

# 10. Endpoint principal — Tábua de Maré

## Request

```http
GET /tabua-mare/{harbor}/{month}/{days}
```

Exemplo:

```http
GET /tabua-mare/pb01/1/[1,2,3]
```

URL:

```text
https://tabuamare.api.br/api/v2/tabua-mare/pb01/1/[1,2,3]
```

Parâmetros:

### harbor

ID do porto.

Exemplo:

```text
pb01
```

### month

Mês entre:

```text
1-12
```

### days

Dias específicos ou intervalos.

Exemplos:

```text
[1,2,3]
```

ou:

```text
[1,5-13]
```

A documentação informa que o endpoint aceita dias específicos e intervalos.

---

# 11. Estratégia de consulta

Para um período como:

```text
15/08/2026
até
18/08/2026
```

o serviço deve identificar:

```text
ano = 2026
mês = 8
dias = [15,16,17,18]
```

e realizar uma consulta equivalente a:

```text
/tabua-mare/{harbor}/8/[15,16,17,18]
```

Se um período atravessar dois meses, realizar consultas separadas.

Exemplo:

```text
30/08 → 02/09
```

deve ser dividido em:

```text
Agosto:
30,31

Setembro:
1,2
```

Não assumir que um endpoint mensal aceitará datas de meses diferentes.

---

# 12. Regra crítica: validar resposta real

A documentação pública atual da API possui alguns exemplos de resposta apresentados como placeholders.

Portanto:

**NUNCA inventar o schema da resposta.**

Antes de implementar o parser:

1. realizar uma requisição real;
2. inspecionar o JSON;
3. registrar sua estrutura;
4. criar os tipos TypeScript;
5. implementar o normalizador;
6. criar testes com uma resposta real sanitizada.

Se a estrutura mudar futuramente, somente o Provider/normalizador deverá precisar ser alterado.

## Resposta real observada em 17/08/2026

A documentação pública ainda contém placeholders. As chamadas reais usadas nesta fase devolveram:

### `GET /harbor_names/pb`

O ID de Cabedelo **não** é o número `27` do exemplo da documentação. O identificador atual é a string `pb01`:

```json
{
  "data": [
    {
      "id": "pb01",
      "year": 2026,
      "harbor_name": "PORTO DE CABEDELO (ESTADO DA PARAÍBA)",
      "data_collection_institution": "DNPVN"
    }
  ],
  "total": 1
}
```

### `GET /harbors/[pb01]`

```json
{
  "data": [
    {
      "id": "pb01",
      "year": 2026,
      "harbor_name": "PORTO DE CABEDELO (ESTADO DA PARAÍBA)",
      "state": "pb",
      "timezone": "UTC -03.0",
      "card": "830",
      "mean_level": 1.34
    }
  ],
  "total": 1
}
```

### `GET /tabua-mare/pb01/8/[15,16,17,18]`

Estrutura observada:

```text
data[0].year
data[0].harbor_name
data[0].mean_level
data[0].months[].month
data[0].months[].days[].day
data[0].months[].days[].hours[].hour   -> "HH:mm:ss"
data[0].months[].days[].hours[].level  -> number
```

O endpoint **não recebe o ano** na URL. O ano vem no JSON (`year: 2026`).

O dia 16/08/2026 veio **duplicado** na lista `days`. O normalizador mantém apenas a primeira ocorrência.

Nascer do sol, pôr do sol e fase lunar **não existem** nesse endpoint. O aplicativo lê `geo_location` em `GET /harbors/{ids}` e calcula esses valores localmente a partir da data e das coordenadas do porto.

### Erro HTTP observado

`GET /tabua-mare/invalid-harbor/8/[1]` retornou **400**, não 404:

```json
{
  "data": [],
  "total": 0,
  "error": {
    "code": 400,
    "message": "error: Nenhum dado de porto encontrado para o ID especificado"
  }
}
```

A fixture sanitizada está em `tests/fixtures/tide-api-response.json`.

---

# 13. Modelo interno

Independentemente da resposta externa, o aplicativo deverá utilizar:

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
  harborId: string;
  startDate: string;
  endDate: string;
  days: TideDay[];
}
```

Os nomes podem ser ajustados caso a estrutura real dos dados exija alguma diferença.

---

# 14. Normalização

O Provider deverá converter:

```text
API Response
```

em:

```text
TideDay[]
```

O restante da aplicação não deve saber:

- qual campo da API representa horário;
- qual campo representa altura;
- como a data vem formatada;
- como os eventos são agrupados.

Isso pertence ao normalizador.

---

# 15. Datas

Internamente, utilizar formato ISO para datas:

```text
YYYY-MM-DD
```

Exemplo:

```text
2026-08-15
```

Horários devem ser armazenados separadamente:

```text
06:02
```

Não misturar data e horário em strings destinadas à apresentação visual.

---

# 16. Dia da semana

O dia da semana deve ser derivado da data quando possível.

Exemplo:

```text
2026-08-15
↓
sábado
```

Não confiar cegamente em texto recebido da API para lógica interna.

A apresentação poderá utilizar:

```text
SÁBADO
```

---

# 17. Formatação visual

O modelo interno deve armazenar valores sem formatação visual desnecessária.

Exemplo:

```typescript
{
  time: "06:02",
  height: 2.7
}
```

A interface poderá apresentar:

```text
2.7
```

ou:

```text
2,7
```

conforme a configuração visual.

Não armazenar:

```text
"2,7 m"
```

como dado bruto.

---

# 18. Validação

Após normalização, validar:

### Data

```text
data válida
```

### Horário

```text
HH:mm
```

### Altura

Deve ser um número finito.

### Eventos

Cada evento deve possuir horário e altura válidos.

### Dia

Cada dia solicitado deve estar presente.

---

# 19. Dados incompletos

Se o período solicitado retornar dados incompletos:

```text
TideService
    ↓
detecta inconsistência
    ↓
retorna erro estruturado
```

Exemplo:

```typescript
{
  code: "INCOMPLETE_TIDE_DATA",
  date: "2026-08-17",
  expected: 4,
  received: 2
}
```

A aplicação não deve gerar a imagem sem que o usuário confirme uma situação excepcional.

No MVP, a recomendação é bloquear a geração.

---

# 20. Rate limiting

A documentação informa que:

```text
429 Too Many Requests
```

significa limite excedido.

O header:

```text
Retry-After
```

indica quantos segundos aguardar.

O Provider deve interpretar:

```text
429
```

e retornar um erro específico:

```typescript
RATE_LIMIT;
```

A interface deverá informar algo como:

```text
Limite da API atingido.

Tente novamente em aproximadamente X segundos.
```

Não executar retries agressivos.

---

# 21. Retry

Para:

```text
429
500
```

poderá existir retry controlado.

Não fazer retry infinito.

Sugestão inicial:

```text
tentativa 1
↓
aguardar
↓
tentativa 2
↓
falhou
↓
retornar erro
```

Para:

```text
400
401
403
404
```

não realizar retry automático.

---

# 22. Códigos HTTP

A API documenta:

```text
400 Bad Request
401 Unauthorized
403 Forbidden
404 Not Found
410 Gone
429 Too Many Requests
500 Internal Server Error
```

Mapear esses erros para erros internos da aplicação.

Exemplo:

```typescript
type TideApiErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'API_GONE'
  | 'RATE_LIMIT'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR';
```

---

# 23. Erro de rede

Diferenciar:

```text
API respondeu com erro
```

de:

```text
não foi possível conectar à API
```

Exemplo:

```text
NETWORK_ERROR
```

pode significar:

- sem internet;
- DNS;
- timeout;
- conexão recusada.

---

# 24. Timeout

As requisições não devem ficar penduradas indefinidamente.

Utilizar `AbortController`.

Timeout inicial sugerido:

```text
10 segundos
```

Esse valor poderá ser alterado posteriormente.

---

# 25. Cache

Os dados obtidos poderão ser armazenados localmente.

Exemplo:

```text
data/cache/tides/
```

Um cache deve identificar:

```json
{
  "source": "tabuamare",
  "harborId": "pb01",
  "startDate": "2026-08-15",
  "endDate": "2026-08-18",
  "fetchedAt": "2026-08-17T10:00:00-03:00",
  "data": []
}
```

O formato real deve utilizar os tipos internos do projeto.

---

# 26. Atualização manual

Quando o usuário clicar:

```text
Atualizar dados
```

o sistema deverá realizar uma nova consulta.

Não utilizar silenciosamente o cache como resposta final.

O cache pode ser utilizado como fallback se a API estiver indisponível, desde que o usuário seja informado.

Exemplo:

```text
⚠ Não foi possível atualizar os dados.

Exibindo dados armazenados de:
17/08/2026 10:00
```

---

# 27. Fallback

O MVP deverá possuir apenas a API principal.

Não implementar automaticamente uma segunda fonte de dados sem necessidade.

Futuramente poderá existir:

```text
Primary Provider
       ↓
falhou?
       ↓
Fallback Provider
```

Possíveis fontes futuras:

```text
Marinha
Outro provedor
Arquivo oficial
```

A arquitetura `TideProvider` deve permitir isso sem modificar o restante do sistema.

---

# 28. API Key

A API key deve ser opcional.

Configuração:

```text
TIDE_API_KEY=
```

Quando preenchida:

```http
Authorization: Bearer TIDE_API_KEY
```

Nunca colocar a chave diretamente no código.

---

# 29. Uso da cota

A API possui endpoint:

```http
GET /usage
```

que permite consultar o consumo da API key.

Esse recurso não é necessário para o MVP.

Poderá ser utilizado futuramente na tela de configurações.

A documentação informa que esse endpoint não consome a cota mensal.

---

# 30. Logs

O Provider deverá registrar informações úteis para debugging:

```text
request
endpoint
status
tempo de resposta
erro
```

Não registrar:

```text
API key
```

ou outros segredos.

Logs detalhados devem ser destinados ao ambiente de desenvolvimento/debug, não apresentados ao usuário final.

---

# 31. Testes

Criar testes para:

### Provider

```text
requisição bem sucedida
erro 400
erro 404
erro 429
erro 500
timeout
network error
```

### Normalizador

```text
resposta válida
resposta incompleta
campos ausentes
valores inválidos
```

### TideService

```text
período de um mês
período atravessando mês
cache
atualização manual
```

---

# 32. Mock de API

Os testes não devem depender da API real.

Criar fixtures:

```text
tests/
└── fixtures/
    └── tide-api-response.json
```

A fixture deve ser baseada em uma resposta real da API.

Antes de criar a fixture, consultar a API e verificar seu formato atual.

---

# 33. Não acoplar UI à API

A UI nunca deverá fazer:

```typescript
fetch('https://tabuamare.api.br/...');
```

diretamente.

A UI deverá chamar:

```typescript
window.api.tides.getPeriod(...)
```

e receber o modelo interno.

---

# 34. Fluxo completo

```text
┌─────────────────┐
│     React       │
│   Dashboard     │
└────────┬────────┘
         │
         │ IPC
         ▼
┌─────────────────┐
│  Tide IPC       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Tide Service   │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Tide Provider   │
└────────┬────────┘
         │
         │ HTTPS
         ▼
┌──────────────────────────┐
│ Tábua de Marés API V2    │
└──────────────────────────┘
         │
         │ JSON
         ▼
┌─────────────────┐
│   Normalizer    │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ TidePeriod      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Template Engine │
└─────────────────┘
```

---

# 35. Regra fundamental para o Cursor

Ao implementar a integração:

**não inventar dados ou schemas da API.**

O agente deverá:

1. consultar a documentação atual;
2. realizar uma chamada real quando necessário;
3. verificar a resposta;
4. criar os tipos;
5. implementar o parser;
6. criar testes;
7. só então integrar à interface.

Se a documentação e a resposta real forem diferentes, priorizar a resposta real atual e documentar a divergência.

---

# 36. Fonte oficial

Documentação principal:

https://tabuamare.api.br/docs

Base URL:

```text
https://tabuamare.api.br/api/v2
```

A documentação oficial consultada em agosto de 2026 identifica a V2 como a versão estável/atual.
