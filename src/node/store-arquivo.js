// Armazenamento em arquivo JSON: zero instalação, bom para começar e para demos.
// Para volume maior, troque por SQLite/Postgres implementando os mesmos 3 métodos.
import fs from 'node:fs';
import path from 'node:path';
import { StoreMemoria } from '../core/adaptadores.js';

export class StoreArquivo extends StoreMemoria {
  constructor(arquivo) {
    const inicial = fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : {};
    super(inicial);
    this.arquivo = arquivo;
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  }
  async salvar(colecao, obj) {
    await super.salvar(colecao, obj);
    const tmp = `${this.arquivo}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.dados, null, 2));
    fs.renameSync(tmp, this.arquivo); // escrita atômica
    return obj;
  }
}
