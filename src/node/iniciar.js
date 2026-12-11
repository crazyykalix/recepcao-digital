// Ponto de entrada: carrega o .env (se existir) e sobe o servidor.
import { criarServidor } from './servidor.js';

try { process.loadEnvFile?.('.env'); } catch { /* sem .env: segue no modo demonstração */ }

const porta = Number(process.env.PORT) || 3000;
criarServidor().listen(porta, () => {
  const modo = process.env.ENVIO_REAL === '1' ? 'ENVIO REAL pela API oficial do WhatsApp' : 'demonstração (nada é enviado)';
  console.log(`\n  Recepção Digital rodando em http://localhost:${porta}\n  Modo: ${modo}\n`);
});
