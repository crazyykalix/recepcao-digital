// Valida todos os JSON em clientes/ e mostra um resumo. Uso: npm run validar
import { carregarClientes } from '../src/node/servidor.js';

try {
  for (const c of carregarClientes().values()) {
    console.log(`✓ ${c.id.padEnd(16)} ${c.empresa.nome} · ${c.servicos.length} serviços · ${Object.keys(c.mensagens).length} mensagens`);
  }
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
