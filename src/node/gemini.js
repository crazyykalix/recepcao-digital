// Enriquecimento opcional com IA (Gemini, plano gratuito). Se não houver chave, o sistema
// funciona só com as regras. Telefone e e-mail NUNCA vão para a IA.
export class IaGemini {
  constructor({ chave, modelo = 'gemini-flash-latest', fetchImpl = globalThis.fetch }) {
    Object.assign(this, { chave, modelo, fetchImpl });
  }

  async analisar(lead, config) {
    const servico = config.servicos.find((s) => s.id === lead.servico)?.nome;
    const prompt = [
      `Você ajuda a recepção de: ${config.empresa.nome} (${config.nicho}).`,
      'Resuma o pedido do contato em uma frase curta, em português, para a equipe.',
      'Classifique a intenção em: agendar, orcamento, duvida, urgencia, outro.',
      'Responda só JSON: {"resumo": "...", "intencao": "..."}',
      `Serviço escolhido: ${servico}. Urgência: ${lead.urgencia || 'não informada'}.`,
      `Mensagem: """${(lead.mensagem || '').slice(0, 800)}"""`,
    ].join('\n');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.modelo}:generateContent`;
    const r = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.chave },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!r.ok) throw new Error(`Gemini respondeu ${r.status}`);
    const json = await r.json();
    const texto = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const { resumo, intencao } = JSON.parse(texto);
    return { resumo: String(resumo || '').slice(0, 240), intencao: String(intencao || 'outro') };
  }
}

export function criarIa(env = process.env) {
  return env.GEMINI_API_KEY ? new IaGemini({ chave: env.GEMINI_API_KEY, modelo: env.GEMINI_MODELO || undefined }) : null;
}
