// Gera a versão estática em docs/ para o GitHub Pages: a mesma tela, com o motor rodando no navegador.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carregarClientes } from '../src/node/servidor.js';
import { configPublica } from '../src/core/config.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(raiz, 'docs');
for (const pasta of ['core', 'clientes']) fs.rmSync(path.join(docs, pasta), { recursive: true, force: true });
fs.mkdirSync(path.join(docs, 'clientes'), { recursive: true });

for (const f of fs.readdirSync(path.join(raiz, 'public'))) fs.copyFileSync(path.join(raiz, 'public', f), path.join(docs, f));
fs.cpSync(path.join(raiz, 'src/core'), path.join(docs, 'core'), { recursive: true });

const clientes = carregarClientes();
for (const c of clientes.values()) {
  // No navegador o alerta de equipe também é simulado; o número interno fica fictício.
  fs.writeFileSync(path.join(docs, 'clientes', `${c.id}.json`), JSON.stringify({ ...configPublica(c), equipe: c.equipe }, null, 2));
}
fs.writeFileSync(path.join(docs, 'clientes', 'index.json'), JSON.stringify([...clientes.keys()].sort((a, b) => (a === 'clinica-odonto' ? -1 : b === 'clinica-odonto' ? 1 : a.localeCompare(b)))));
fs.writeFileSync(path.join(docs, '.nojekyll'), '');
console.log(`Demo estática gerada em docs/ com ${clientes.size} clientes.`);
