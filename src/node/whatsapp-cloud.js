// Canal pela API oficial do WhatsApp (Cloud API da Meta).
// Só envia de verdade com ENVIO_REAL=1 + token + phone id. Sem isso, cai no modo demonstração.
// Mensagens iniciadas pela empresa fora da janela de 24h exigem MODELO APROVADO na Meta:
// mapeie cada mensagem da configuração para o nome do modelo em `whatsapp.modelos`.
import { CanalDemo } from '../core/adaptadores.js';

export class CanalWhatsAppCloud {
  constructor({ token, phoneId, versao = 'v23.0', modelos = {}, idioma = 'pt_BR', fetchImpl = globalThis.fetch }) {
    if (!token || !phoneId) throw new Error('WHATSAPP_TOKEN e WHATSAPP_PHONE_ID são obrigatórios para o envio real');
    Object.assign(this, { token, phoneId, versao, modelos, idioma, fetchImpl });
  }

  corpo({ para, texto, mensagem, variaveis }) {
    const modelo = this.modelos[mensagem];
    if (modelo) {
      return {
        messaging_product: 'whatsapp',
        to: para,
        type: 'template',
        template: {
          name: modelo.nome,
          language: { code: modelo.idioma || this.idioma },
          components: modelo.parametros?.length
            ? [{ type: 'body', parameters: modelo.parametros.map((p) => ({ type: 'text', text: String(variaveis[p] ?? '') })) }]
            : [],
        },
      };
    }
    // Texto livre: só é entregue se o contato falou com a empresa nas últimas 24h.
    return { messaging_product: 'whatsapp', to: para, type: 'text', text: { body: texto, preview_url: true } };
  }

  async enviar(dados) {
    const url = `https://graph.facebook.com/${this.versao}/${this.phoneId}/messages`;
    const r = await this.fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(this.corpo(dados)),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(json?.error?.message || `WhatsApp respondeu ${r.status}`);
    return { status: 'enviada', idExterno: json?.messages?.[0]?.id || null };
  }
}

/** Escolhe o canal conforme o ambiente. Por padrão, SEMPRE demonstração. */
export function criarCanal(config, env = process.env) {
  if (env.ENVIO_REAL === '1') {
    return new CanalWhatsAppCloud({
      token: env.WHATSAPP_TOKEN,
      phoneId: env.WHATSAPP_PHONE_ID,
      versao: env.WHATSAPP_API_VERSAO || 'v23.0',
      modelos: config.whatsapp?.modelos || {},
    });
  }
  return new CanalDemo();
}
