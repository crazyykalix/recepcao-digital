<div align="center">

# Recepção Digital

**Do formulário do site ao horário confirmado, sem ninguém digitar nada.**

Automação de atendimento para clínicas, escritórios de advocacia e contabilidade:
captura o lead no site, qualifica por regras, oferece horários livres, agenda e conduz
lembretes e follow-up no WhatsApp.

[**Ver a demonstração ao vivo**](https://crazyykalix.github.io/recepcao-digital/) ·
[Como funciona](#como-funciona) ·
[Novo cliente em 10 minutos](#novo-cliente-em-10-minutos) ·
[Modo real (API oficial)](#modo-real-api-oficial-do-whatsapp)

![Demonstração: formulário, painel da equipe e WhatsApp](docs/img/demo.gif)

</div>

---

## O problema que resolve

Em clínicas e escritórios pequenos, o lead do site chega quando a recepção está ocupada.
Ele espera horas por uma resposta, esquece, marca com o concorrente. Quem agenda falta
porque ninguém lembrou. E ninguém pede avaliação no Google depois do atendimento.

A Recepção Digital faz esse trabalho repetitivo sozinha, no tom da empresa, e deixa a
equipe só com o que precisa de gente: o lead quente, a negociação, o atendimento.

| Sem automação | Com a Recepção Digital |
|---|---|
| Lead espera horas pela primeira resposta | Resposta em segundos, já com 3 horários livres |
| A equipe não sabe quem priorizar | Pontuação de 0 a 100 com o motivo de cada ponto |
| "Vou ver e te falo" e o lead some | Follow-up em 1 e 3 dias, cancelado sozinho se ele agendar |
| Faltas sem aviso | Lembretes 24h e 2h antes, respeitando o horário comercial |
| Cancelou e ninguém remarcou | Convite para remarcar com novos horários |
| Poucas avaliações no Google | Pedido de avaliação depois do atendimento |

## O que tem dentro

- **Captura**: formulário pronto (página de demonstração e **widget** para colar em qualquer site), com consentimento LGPD obrigatório e registro de data e texto aceito.
- **Qualificação**: regras declarativas no JSON do cliente (serviço, urgência, palavras-chave, e-mail). Cada ponto vem com o motivo, para a equipe confiar no número. Lead quente gera alerta imediato para a equipe.
- **Agenda**: expediente com pausas, duração por serviço, capacidade (ex.: 2 cadeiras), antecedência mínima, feriados bloqueados e sugestão de horários espalhados por dias, respeitando a preferência manhã/tarde. Gera convite `.ics`.
- **Sequências**: boas-vindas, follow-up, alerta da equipe, confirmação, lembretes, pós-atendimento, remarcação e resgate de falta. Cada passo tem condição (`sem_agendamento`, `agendamento_ativo`, `compareceu`) checada **na hora do envio**, não na hora do agendamento.
- **Janela de envio**: follow-up e lembretes não saem às 23h nem no domingo. Follow-up é empurrado para a próxima abertura; lembrete antes do atendimento é adiantado, nunca atrasado. A resposta a quem acabou de preencher o formulário ou agendar sai na hora (`"foraDaJanela": true`).
- **Descadastro**: o contato responde `SAIR` e todas as mensagens pendentes dele são canceladas.
- **Painel**: leads pontuados, agenda com "compareceu / faltou / cancelar", fila de mensagens com a condição de cada uma e estimativa de minutos poupados da recepção.
- **IA opcional**: com uma chave gratuita do Gemini, cada lead ganha um resumo de uma linha para a equipe. Sem chave, tudo funciona só com regras. Telefone e e-mail nunca vão para a IA.

## Como funciona

```mermaid
flowchart LR
  A[Formulário no site] --> B{Qualificação<br/>por regras}
  B -->|quente| E[Alerta para a equipe]
  B --> C[Boas-vindas com<br/>3 horários livres]
  C -->|escolheu| D[Agendamento + .ics]
  C -->|não respondeu| F[Follow-up 1 e 3 dias]
  F -->|agendou| X[Follow-up cancelado]
  D --> G[Lembretes 24h e 2h]
  G -->|compareceu| H[Pedido de avaliação]
  G -->|faltou| I[Resgate com novos horários]
  G -->|cancelou| J[Convite para remarcar]
```

O mesmo motor roda em dois lugares, sem mudar uma linha:

| | Servidor (`npm start`) | Navegador (GitHub Pages) |
|---|---|---|
| Uso | Cliente real | Portfólio e apresentação de venda |
| Dados | `data/<cliente>.json` | `localStorage` |
| Envio | Demonstração ou API oficial | Sempre demonstração |

## Rodando em 1 minuto

Precisa só do Node.js 20 ou mais novo. **Zero dependências** para instalar.

```bash
git clone https://github.com/crazyykalix/recepcao-digital.git
cd recepcao-digital
npm start            # http://localhost:3000
npm test             # 30 testes
```

Na tela, clique em **Preencher com um exemplo**, envie, escolha um horário e use o
**relógio da demonstração** (+1 hora, +1 dia, próximo envio) para ver os lembretes e o
follow-up saírem. Troque entre **Clínica, Advocacia e Contabilidade** no topo.

> Por padrão o sistema está em **modo demonstração**: nenhuma mensagem é enviada a ninguém.
> As mensagens ficam registradas como "simuladas", cada uma com um link `wa.me` que só abre
> a conversa com o texto pronto, para revisão humana.

## Novo cliente em 10 minutos

Cada cliente é um arquivo em `clientes/`. Copie um exemplo e ajuste:

```bash
cp clientes/clinica-odonto.json clientes/clinica-sorriso.json
npm run validar      # aponta qualquer erro de configuração
```

O que se configura:

```jsonc
{
  "id": "clinica-sorriso",
  "fuso": "-03:00",
  "empresa": { "nome": "Clínica Sorriso", "atendente": "Júlia", "endereco": "..." },
  "equipe": { "whatsapp": "41999990000" },            // recebe o alerta de lead quente
  "marca": { "corPrimaria": "#1F4E5F", "tituloFormulario": "Agende sua avaliação" },
  "servicos": [{ "id": "implante", "nome": "Implante", "duracaoMin": 60, "peso": 40 }],
  "qualificacao": {
    "faixas": { "quente": 60, "morno": 30 },
    "regras": [
      { "campo": "urgencia", "igual": "dor", "pontos": 35, "motivo": "Está com dor" },
      { "campo": "mensagem", "contem": ["valor", "parcel"], "pontos": 10, "motivo": "Perguntou sobre valores" }
    ]
  },
  "agenda": {
    "expediente": { "seg": "08:00-12:00, 13:30-19:00", "sab": "08:00-12:00" },
    "intervaloMin": 30, "capacidade": 2, "antecedenciaHoras": 3, "bloqueios": ["2026-12-25"]
  },
  "janelaEnvio": { "horario": "08:00-20:00", "dias": ["seg","ter","qua","qui","sex","sab"] },
  "sequencias": {
    "novo_lead": [
      { "quando": "+0m", "mensagem": "boas_vindas" },
      { "quando": "+1d", "mensagem": "lembrete_agendar", "se": "sem_agendamento" }
    ],
    "agendamento": [
      { "quando": "imediato", "mensagem": "confirmacao" },
      { "quando": "-24h", "mensagem": "lembrete_24h", "se": "agendamento_ativo" }
    ]
  },
  "mensagens": {
    "boas_vindas": "Oi, {{primeiro_nome}}! Aqui é a {{atendente}}, da {{empresa}}.\n{{horarios_sugeridos}}"
  }
}
```

Variáveis disponíveis nas mensagens: `primeiro_nome`, `nome`, `empresa`, `atendente`,
`servico`, `data`, `hora`, `data_hora`, `endereco`, `link_mapa`, `link_avaliacao`,
`link_agenda`, `horarios_sugeridos`, `telefone_lead`, `pontos`, `faixa`, `motivos`,
`mensagem_lead`, `resumo_ia`.

### Colocar o formulário no site do cliente

```html
<div id="recepcao"></div>
<script src="https://SEU-SERVIDOR/widget.js" data-cliente="clinica-sorriso" data-alvo="#recepcao" defer></script>
```

O widget usa Shadow DOM: herda as cores do cliente e não quebra o CSS do site.

## Modo real (API oficial do WhatsApp)

> Para o cliente final: [**guia em português simples**](https://crazyykalix.github.io/recepcao-digital/guia-whatsapp.html) ([PDF](docs/guia-whatsapp.pdf)) com os 8 passos do lado dele (número, portfólio da Meta, verificação, cartão e aprovação dos textos).

O envio real usa **somente a [Cloud API oficial da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages)**.
Nada de automação de WhatsApp Web, que bane números.

1. Crie o app na Meta, cadastre um **número exclusivo** para a API e gere o token.
2. Mensagens que a empresa inicia fora da janela de 24h precisam de **modelo aprovado**
   (categoria utilidade para lembretes). Mapeie cada mensagem para o modelo:
   ```json
   "whatsapp": {
     "modelos": {
       "lembrete_24h": { "nome": "lembrete_consulta", "parametros": ["primeiro_nome", "data_hora"] }
     }
   }
   ```
3. Preencha o `.env` (veja `.env.example`) e ligue `ENVIO_REAL=1`.
4. Aponte o webhook da Meta para `https://SEU-SERVIDOR/webhook/<cliente>` com o mesmo
   `WHATSAPP_VERIFY_TOKEN`. É por ele que o `SAIR` chega.

Os custos de conversa da Meta são do cliente final.

## API HTTP

| Método | Rota | Uso |
|---|---|---|
| `GET` | `/api/clientes` | Lista os clientes configurados |
| `GET` | `/api/:cliente/config` | Configuração pública (sem números internos) |
| `POST` | `/api/:cliente/leads` | Novo lead. Retorna faixa e horários sugeridos |
| `GET` | `/api/:cliente/horarios?servico=&preferencia=` | Horários livres |
| `POST` | `/api/:cliente/agendamentos` | `{ leadId, inicio }` |
| `GET` | `/api/:cliente/agendamentos/:id/ics` | Convite de calendário |
| `POST` | `/api/:cliente/agendamentos/:id/cancelar` | Equipe (token) |
| `POST` | `/api/:cliente/agendamentos/:id/resultado` | `{ compareceu }`. Equipe (token) |
| `GET` | `/api/:cliente/painel` | Equipe (token) |
| `GET/POST` | `/webhook/:cliente` | Webhook da API oficial do WhatsApp |

Rotas da equipe exigem o cabeçalho `X-Painel-Token` quando `PAINEL_TOKEN` está definido.

## Estrutura

```
src/core/      motor puro (roda no Node e no navegador)
  motor.js        orquestra lead, agenda, sequências e fila
  qualificacao.js regras de pontuação
  agenda.js       horários livres e sugestões
  sequencias.js   planejamento das mensagens e janela de envio
  tempo.js        datas com fuso fixo, sem dependências
src/node/      servidor HTTP, arquivo JSON, WhatsApp Cloud API, Gemini
public/        tela de demonstração, painel e widget
clientes/      um JSON por cliente
docs/          versão estática para o GitHub Pages (npm run build:demo)
tests/         30 testes com node:test
```

Para trocar o armazenamento (SQLite, Postgres, Google Sheets), implemente três métodos:
`listar(colecao)`, `obter(colecao, id)` e `salvar(colecao, objeto)`.

## Decisões de projeto

- **Sem dependências**: instala em qualquer hospedagem com Node, sem `npm install` e sem vulnerabilidades de terceiros.
- **Regras antes de IA**: a pontuação é previsível e explicável. A IA só resume, e o sistema segue funcionando se ela falhar ou bater no limite gratuito.
- **Condição checada no envio**: se o lead agendou, desmarcou ou faltou, a mensagem certa sai e a errada é cancelada com o motivo registrado.
- **Seguro por padrão**: sem `ENVIO_REAL=1` não existe envio, e o relógio virtual da demonstração é desligado no modo real.

---

<div align="center">

Feito por **Alano Veiros** · Estratégia e Soluções Digitais<br>
Quer isso no seu negócio? Fale comigo.

<sub>Empresas, nomes e telefones da demonstração são fictícios. Licença MIT.</sub>

</div>
