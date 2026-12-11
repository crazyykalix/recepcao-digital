// Adaptadores que rodam em qualquer ambiente: armazenamento em memória e canal de demonstração.
import { linkWhatsApp } from './modelos.js';

export class StoreMemoria {
  constructor(inicial = {}) {
    this.dados = { leads: {}, agendamentos: {}, mensagens: {}, eventos: {}, ...structuredClone(inicial) };
  }
  async listar(colecao) {
    return Object.values(this.dados[colecao] || {}).map((o) => structuredClone(o));
  }
  async obter(colecao, id) {
    const o = this.dados[colecao]?.[id];
    return o ? structuredClone(o) : null;
  }
  async salvar(colecao, obj) {
    (this.dados[colecao] ||= {})[obj.id] = structuredClone(obj);
    return obj;
  }
  exportar() {
    return structuredClone(this.dados);
  }
}

/**
 * Canal de demonstração: NÃO envia nada a ninguém. Guarda a mensagem como "simulada"
 * e devolve um link wa.me, que só abre a conversa com o texto pronto para revisão humana.
 */
export class CanalDemo {
  async enviar({ para, texto }) {
    return { status: 'simulada', link: para ? linkWhatsApp(para, texto) : null };
  }
}
