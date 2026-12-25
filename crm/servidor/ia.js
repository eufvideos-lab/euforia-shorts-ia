// A inteligência que escreve as respostas. Devolve o texto e o consumo; quem confere o texto é motor/cerebro.js.
const Anthropic = require('@anthropic-ai/sdk');

module.exports = function ia({ modelo = 'claude-sonnet-5-6', cliente } = {}) {
  let c = cliente;
  return async function perguntar(instrucoes, contexto) {
    c = c || new Anthropic({ timeout: 40e3, maxRetries: 1 });
    const r = await c.messages.create({
      model: modelo, max_tokens: 4000, output_config: { effort: 'low' },
      system: [{ type: 'text', text: instrucoes, cache_control: { type: 'ephemeral' } }], // igual em toda conversa do cliente: sai mais barato
      messages: [{ role: 'user', content: contexto }]
    });
    const u = r.usage;
    return {
      // recusa ou resposta cortada vira texto vazio, e a conversa vai para uma pessoa
      texto: r.stop_reason === 'end_turn' ? r.content.filter(b => b.type === 'text').map(b => b.text).join('') : '',
      uso: { ia_entrada: u.input_tokens, ia_guardada: u.cache_read_input_tokens || 0, ia_guardar: u.cache_creation_input_tokens || 0, ia_saida: u.output_tokens }
    };
  };
};
