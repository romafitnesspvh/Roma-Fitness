/**
 * Roma Fitness — sincronização das páginas de Preços e Estoque com esta planilha.
 *
 * COMO INSTALAR (uma vez só):
 * 1. Troque as duas senhas abaixo (só letras e números, sem espaços):
 *    SENHA_DONO  → acesso total: Preços, custos, lucro e Estoque.
 *    SENHA_LOJA  → para a equipe: só Estoque, com o preço de venda final. Custos nunca são enviados.
 * 2. Salve (ícone de disquete).
 * 3. Implantar → Nova implantação → tipo "App da Web".
 *    Executar como: Eu  ·  Quem pode acessar: Qualquer pessoa
 * 4. Autorize e copie o "URL do app da Web" (termina em /exec).
 *
 * As abas "Preços", "Estoque" e "Movimentos" são só para leitura: elas são
 * reescritas a cada alteração feita nas páginas. A aba oculta "_dados" guarda
 * tudo; não a edite.
 */
const SENHA_DONO = 'TROQUE-SENHA-DONA';
const SENHA_LOJA = 'TROQUE-SENHA-EQUIPE';

// Só preencha se você criou o script em script.google.com (fora da planilha):
// cole aqui o código da planilha, o trecho do endereço entre /d/ e /edit.
const PLANILHA_ID = '';

const PARTE = 40000; // tamanho de cada pedaço de texto por célula (limite do Google é 50.000)
const CHAVES = ['precos', 'estoque', 'vitrine'];
// o que cada senha pode ler e gravar
const PODE = {
  dono: { ler: ['precos', 'estoque', 'vitrine'], gravar: ['precos', 'estoque', 'vitrine'], tabelas: ['Preços', 'Estoque', 'Movimentos'] },
  loja: { ler: ['estoque', 'vitrine'], gravar: ['estoque'], tabelas: ['Estoque', 'Movimentos'] }
};

function papelDa(senha) {
  if (!senha) return null;
  if (SENHA_DONO.indexOf('TROQUE') !== 0 && senha === SENHA_DONO) return 'dono';
  if (SENHA_LOJA.indexOf('TROQUE') !== 0 && senha === SENHA_LOJA) return 'loja';
  return null;
}

function filtrar(dados, papel) {
  const out = {};
  PODE[papel].ler.forEach(function (k) { if (dados[k]) out[k] = dados[k]; });
  return out;
}

function doGet() {
  return saida({ ok: true, app: 'Roma Fitness' });
}

function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (err) { return saida({ ok: false, erro: 'pedido' }); }
  const papel = papelDa(p.senha);
  if (!papel) return saida({ ok: false, erro: 'senha' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (p.acao === 'ler') return saida({ ok: true, papel: papel, dados: filtrar(lerTudo(), papel) });

    if (p.acao === 'salvar') {
      if (CHAVES.indexOf(p.chave) < 0) return saida({ ok: false, erro: 'chave' });
      if (PODE[papel].gravar.indexOf(p.chave) < 0) return saida({ ok: false, erro: 'permissao', papel: papel });
      const atual = lerTudo();
      const versao = (atual[p.chave] && atual[p.chave].versao) || 0;
      if (Number(p.versao || 0) !== versao) return saida({ ok: false, erro: 'conflito', papel: papel, dados: filtrar(atual, papel) });
      gravar(p.chave, String(p.valor || ''), versao + 1);
      if (p.tabelas) Object.keys(p.tabelas).forEach(function (nome) {
        if (PODE[papel].tabelas.indexOf(nome) >= 0) tabela(nome, p.tabelas[nome]);
      });
      return saida({ ok: true, papel: papel, versao: versao + 1 });
    }
    return saida({ ok: false, erro: 'acao' });
  } finally {
    lock.releaseLock();
  }
}

function aba(nome) {
  const ss = PLANILHA_ID ? SpreadsheetApp.openById(PLANILHA_ID) : SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    if (nome === '_dados') sh.hideSheet();
  }
  return sh;
}

function lerTudo() {
  const sh = aba('_dados'), n = sh.getLastRow(), out = {};
  if (!n) return out;
  const vals = sh.getRange(1, 1, n, sh.getLastColumn()).getValues();
  vals.forEach(function (r) {
    if (CHAVES.indexOf(r[0]) < 0) return;
    // cada pedaço foi gravado com um "x" na frente, para o Google nunca convertê-lo em número ou fórmula
    const valor = r.slice(3).filter(function (c) { return c !== ''; }).map(function (c) { return String(c).slice(1); }).join('');
    out[r[0]] = { versao: Number(r[1]) || 0, valor: valor, atualizado: r[2] };
  });
  return out;
}

function gravar(chave, valor, versao) {
  const sh = aba('_dados');
  const n = sh.getLastRow();
  let linha = 0;
  if (n) {
    const ks = sh.getRange(1, 1, n, 1).getValues();
    for (let i = 0; i < ks.length; i++) if (ks[i][0] === chave) { linha = i + 1; break; }
  }
  if (!linha) linha = n + 1;
  const partes = [];
  for (let i = 0; i < valor.length; i += PARTE) partes.push('x' + valor.slice(i, i + PARTE));
  const row = [chave, versao, new Date()].concat(partes);
  if (sh.getMaxColumns() < row.length) sh.insertColumnsAfter(sh.getMaxColumns(), row.length - sh.getMaxColumns());
  sh.getRange(linha, 1, 1, sh.getMaxColumns()).clearContent();
  sh.getRange(linha, 4, 1, sh.getMaxColumns() - 3).setNumberFormat('@');
  sh.getRange(linha, 1, 1, row.length).setValues([row]);
}

function tabela(nome, linhas) {
  if (!Array.isArray(linhas) || !linhas.length) return;
  const sh = aba(nome);
  sh.clearContents();
  const w = Math.max.apply(null, linhas.map(function (r) { return r.length; }));
  const dados = linhas.map(function (r) {
    const out = [];
    for (let i = 0; i < w; i++) {
      let v = r[i] === undefined || r[i] === null ? '' : r[i];
      if (typeof v === 'string' && /^[=+\-@]/.test(v)) v = "'" + v; // evita que um nome vire fórmula
      out.push(v);
    }
    return out;
  });
  sh.getRange(1, 1, dados.length, w).setValues(dados);
  sh.getRange(1, 1, 1, w).setFontWeight('bold');
  sh.setFrozenRows(1);
}

function saida(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
