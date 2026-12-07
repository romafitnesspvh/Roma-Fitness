/* Roma Fitness — sincroniza Preços e Estoque com a Planilha Google da loja.
   As páginas continuam salvando neste aparelho; este arquivo copia para a planilha
   e traz o que outros aparelhos alteraram. */
(function () {
  // Endereço do script da planilha (termina em /exec). Pode ficar vazio: a página pergunta.
  const URL_PADRAO = "https://script.google.com/macros/s/AKfycbygMsuv73rX_SSvgaQn_-FrpUdNH8lhEMgC-gQS3NgR7hIxORjEQws-jbxjTvdK7PX8/exec";
  const KEYS = { precos: "romaFitness", estoque: "romaEstoque", vitrine: "romaVitrine" };
  const GRAVA = { dono: ["precos", "estoque", "vitrine"], loja: ["estoque"] };
  const podeGravar = k => GRAVA[cfg().papel || "dono"].includes(k);
  const CFG = "romaSyncCfg", META = "romaSyncMeta";

  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const raw = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); } catch (e) {} };
  const cfg = () => { const c = load(CFG) || {}; if (URL_PADRAO) c.url = URL_PADRAO; return c; };
  const meta = () => { let m = load(META) || {}; const u = cfg().url || "";
    if (m.url !== undefined && m.url !== u) m = { pend: Object.keys(KEYS).filter(k => raw(KEYS[k])) }; // planilha nova: reenviar o que este aparelho tem
    m.url = u; m.versao = m.versao || {}; m.enviado = m.enviado || {}; m.pend = m.pend || []; return m; };
  const ready = () => { const c = cfg(); return !!(c.url && c.senha); };

  let timer = null, working = false;

  async function call(body) {
    const c = cfg();
    const r = await fetch(c.url, { method: "POST", body: JSON.stringify(Object.assign({ senha: c.senha }, body)) });
    if (!r.ok) throw new Error("http " + r.status);
    return r.json();
  }

  /* -------- interface: botão no canto e painel de conexão -------- */
  const css = `.rs-pill{position:fixed;right:14px;bottom:14px;z-index:50;display:flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:999px;border:1.5px solid var(--line,#ddd);background:var(--card,#fff);color:var(--ink,#222);font:600 14px Inter,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.18);cursor:pointer;max-width:calc(100vw - 28px)}
.rs-pill i{width:10px;height:10px;border-radius:50%;background:#999;flex:none}.rs-pill span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rs-pill.ok i{background:#1d9a5a}.rs-pill.busy i{background:#e0a020}.rs-pill.off i,.rs-pill.err i{background:#d23b2e}
.rs-back{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;padding:16px}
.rs-box{background:var(--card,#fff);color:var(--ink,#222);border-radius:18px;padding:22px;width:min(460px,100%);font:15px/1.5 Inter,system-ui,sans-serif;max-height:90vh;overflow:auto}
.rs-box h3{font:800 20px Archivo,Inter,sans-serif;margin:0 0 6px}.rs-box p{margin:6px 0 12px;color:var(--mute,#666);font-size:14px}
.rs-box label{display:block;font-weight:600;font-size:14px;margin:10px 0 4px}
.rs-box .rs-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.rs-box .rs-msg{min-height:20px;font-size:14px;margin-top:10px;font-weight:600}
@media(min-width:600px){.rs-back{align-items:center}}
@media(max-width:600px){.rs-pill{right:10px;bottom:10px;min-width:44px;padding:0 17px}.rs-pill span{display:none}body{padding-bottom:64px}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const pill = document.createElement("button");
  pill.type = "button"; pill.className = "rs-pill"; pill.innerHTML = "<i></i><span></span>";
  document.body.appendChild(pill);
  function status(text, kind) { pill.className = "rs-pill " + (kind || ""); pill.querySelector("span").textContent = text; pill.title = text; }

  function panel() {
    const c = cfg(), back = document.createElement("div");
    back.className = "rs-back";
    back.innerHTML = `<div class="rs-box" role="dialog" aria-modal="true" aria-labelledby="rs-t">
      <h3 id="rs-t">Dados da loja na nuvem</h3>
      <p>Com a planilha conectada, modelos, preços e estoque ficam iguais em qualquer celular ou computador. Cada aparelho precisa da senha uma vez: a da gestão libera tudo; a da equipe libera só o Estoque, sem custos.</p>
      <div ${URL_PADRAO ? "hidden" : ""}><label for="rs-url">Endereço do script da planilha</label><input id="rs-url" placeholder="https://script.google.com/macros/s/.../exec"></div>
      <label for="rs-senha">Senha (da gestão ou da equipe)</label><input id="rs-senha" type="password" autocomplete="current-password">
      <div class="rs-acts"><button type="button" id="rs-ok">Conectar</button><button type="button" class="ghost" id="rs-now">Sincronizar agora</button><button type="button" class="ghost" id="rs-off">Desconectar este aparelho</button><button type="button" class="ghost" id="rs-x">Fechar</button></div>
      <div class="rs-msg" id="rs-msg"></div></div>`;
    document.body.appendChild(back);
    const $ = id => back.querySelector("#" + id), msg = (t, bad) => { $("rs-msg").textContent = t; $("rs-msg").style.color = bad ? "var(--bad,#c0261c)" : "var(--ok,#1d7a4a)"; };
    $("rs-url").value = c.url || ""; $("rs-senha").value = c.senha || "";
    $("rs-now").hidden = $("rs-off").hidden = !ready();
    const close = () => back.remove();
    $("rs-x").onclick = close; back.addEventListener("click", e => { if (e.target === back) close(); });
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    $("rs-ok").onclick = async () => {
      const url = ($("rs-url").value || URL_PADRAO).trim(), senha = $("rs-senha").value.trim();
      if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { msg("Cole o endereço do script (começa com https://script.google.com).", true); return; }
      if (!senha) { msg("Digite a senha.", true); return; }
      put(CFG, { url, senha }); msg("Conectando…");
      if (typeof window.romaPapel === "function") window.romaPapel(null);
      const r = await pull(true);
      if (r === "ok") { msg(cfg().papel === "loja" ? "Conectado como equipe: acesso ao Estoque." : "Conectado como gestão: acesso completo."); setTimeout(close, 1400); }
      else if (r === "senha") msg("Senha incorreta.", true);
      else msg("Não consegui falar com a planilha. Confira o endereço e a internet.", true);
    };
    $("rs-now").onclick = async () => { msg("Sincronizando…"); const r = await pull(true); msg(r === "ok" ? "Tudo sincronizado." : "Não consegui sincronizar agora.", r !== "ok"); };
    $("rs-off").onclick = () => { close(); logout(); };
    setTimeout(() => (URL_PADRAO ? $("rs-senha") : $("rs-url")).focus(), 50);
  }
  pill.onclick = panel;

  /* -------- tela de entrada (as duas páginas) -------- */
  const ACESSO = window.ROMA_ACESSO || ["dono", "loja"];
  const lcss = `.rs-login{position:fixed;inset:0;z-index:45;background:var(--band,#6b2c4f);color:#fff;overflow:auto;padding:max(24px,4vh) 20px}
.rs-login .in{max-width:820px;margin:0 auto}.rs-login .b{font:800 18px Archivo,Inter,sans-serif;margin-bottom:10px}
.rs-login h1{font:800 clamp(30px,5vw,44px)/1.05 Archivo,Inter,sans-serif;margin:0 0 8px;color:#fff}.rs-login .sub{opacity:.88;margin:0 0 24px}
.rs-login .duo{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.rs-login form{background:rgba(255,255,255,.1);border:1.5px solid rgba(255,255,255,.18);border-radius:18px;padding:20px;display:flex;flex-direction:column}
.rs-login form.on{background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.5)}
.rs-login h2{font:800 22px Archivo,Inter,sans-serif;margin:0 0 4px;color:#fff}.rs-login form p{margin:0 0 16px;opacity:.85;font-size:14px;flex:1}
.rs-login label{color:#fff}.rs-login input{margin-bottom:12px}.rs-login button{width:100%;background:#fff;color:#6b2c4f;border-color:#fff}
.rs-login .m{min-height:22px;font-weight:600;margin-top:10px;font-size:14px}
@media(max-width:640px){.rs-login .duo{grid-template-columns:minmax(0,1fr)}}
body:not(.rs-ok) .rs-pill{display:none!important}.rs-sair{background:transparent!important;border:0!important;color:#fff!important;font-weight:600;padding:8px 2px!important;min-height:0!important;text-decoration:underline;text-underline-offset:3px;cursor:pointer}`;
  const ls = document.createElement("style"); ls.textContent = lcss; document.head.appendChild(ls);
  const aqui = ACESSO.includes("loja") ? "estoque" : "gestao";
  const login = document.createElement("div");
  login.className = "rs-login"; login.hidden = true;
  login.innerHTML = `<div class="in"><div class="b">Roma Fitness</div><h1>Entrar</h1><p class="sub">Escolha seu acesso e digite a senha.</p>
   <div class="duo">
    <form data-dest="gestao" class="${aqui === "gestao" ? "on" : ""}"><h2>Gestão</h2><p>Preços, custos, lucro e estoque.</p>
     <label for="rs-g">Senha da gestão</label><input id="rs-g" type="password" autocomplete="current-password">
     <button type="submit">Entrar na gestão</button><div class="m" role="status"></div></form>
    <form data-dest="estoque" class="${aqui === "estoque" ? "on" : ""}"><h2>Equipe</h2><p>Estoque, vendas e preço de venda.</p>
     <label for="rs-e">Senha da equipe</label><input id="rs-e" type="password" autocomplete="current-password">
     <button type="submit">Entrar no estoque</button><div class="m" role="status"></div></form>
   </div></div>`;
  document.body.appendChild(login);
  const lmsg = (t, dest) => { login.querySelector(`form[data-dest="${dest || aqui}"] .m`).textContent = t; };

  function gate() {
    const c = load(CFG) || {}, ok = !!(c.senha && ACESSO.includes(c.papel));
    document.body.classList.toggle("rs-ok", ok);
    login.hidden = ok;
    document.documentElement.style.overflow = ok ? "" : "hidden";
    if (!ok && c.papel && c.senha && !ACESSO.includes(c.papel)) lmsg("Essa senha é da equipe. Use o acesso Equipe.", "gestao");
    let sair = document.querySelector(".rs-sair");
    const nav = document.querySelector(".nav");
    if (ok && nav && !sair) { sair = document.createElement("button"); sair.type = "button"; sair.className = "rs-sair"; sair.textContent = "Sair"; sair.onclick = logout; nav.appendChild(sair); }
    if (sair) sair.hidden = !ok;
    if (!ok) setTimeout(() => { const i = login.querySelector(`form[data-dest="${aqui}"] input`); if (i && !login.contains(document.activeElement)) i.focus(); }, 50);
  }
  login.querySelectorAll("form").forEach(f => f.addEventListener("submit", async e => {
    e.preventDefault();
    const dest = f.dataset.dest, inp = f.querySelector("input"), senha = inp.value.trim();
    login.querySelectorAll(".m").forEach(m => m.textContent = "");
    if (!senha) { lmsg("Digite a senha.", dest); return; }
    const btn = f.querySelector("button"); btn.disabled = true; lmsg("Conferindo…", dest);
    const r = await window.romaSync.connect(senha); btn.disabled = false;
    const c = load(CFG) || {};
    if (r === "ok" && dest === "gestao" && c.papel !== "dono") { lmsg("Essa é a senha da equipe. Use o acesso Equipe, ao lado.", dest); return; }
    if (r === "ok") {
      inp.value = ""; lmsg("", dest);
      const pagina = dest === "gestao" ? "index.html" : "estoque.html";
      if (dest !== aqui) { location.href = pagina; return; }
      gate(); if (typeof window.romaRefresh === "function") window.romaRefresh();
    }
    else if (r === "senha") lmsg("Senha incorreta.", dest);
    else lmsg("Sem conexão com a planilha. Confira a internet.", dest);
  }));

  async function logout() {
    await flush();
    if (meta().pend.length && ready()) {
      status("Há alterações ainda não enviadas", "err");
      const c = load(CFG) || {};
      if (!document.querySelector(".rs-warn")) {
        const w = document.createElement("div"); w.className = "rs-back rs-warn";
        w.innerHTML = '<div class="rs-box"><h3>Alterações não enviadas</h3><p>Algumas alterações deste aparelho ainda não chegaram à planilha (sem internet?). Se sair agora, elas se perdem.</p><div class="rs-acts"><button type="button" class="ghost" data-a="ficar">Ficar e tentar de novo</button><button type="button" data-a="sair">Sair mesmo assim</button></div></div>';
        document.body.appendChild(w);
        w.addEventListener("click", ev => { const a = ev.target.dataset.a; if (a === "ficar") { w.remove(); pull(true); } if (a === "sair") { w.remove(); limpar(); } });
      }
      return;
    }
    limpar();
  }
  function limpar() {
    for (const k in KEYS) { try { localStorage.removeItem(KEYS[k]); } catch (e) {} }
    try { localStorage.removeItem(CFG); localStorage.removeItem(META); } catch (e) {}
    location.reload();
  }

  /* -------- sincronização -------- */
  function setPapel(papel) {
    if (!papel) return;
    const c = load(CFG) || {}; const antes = c.papel;
    c.papel = papel; put(CFG, c);
    if (papel === "loja") { // aparelho da equipe: apaga qualquer custo que tenha ficado salvo aqui
      try { localStorage.removeItem(KEYS.precos); } catch (e) {}
      const m = meta(); m.pend = m.pend.filter(k => podeGravar(k)); delete m.versao.precos; delete m.enviado.precos; put(META, m);
    }
    if (antes !== papel && typeof window.romaPapel === "function") window.romaPapel(papel);
    gate();
  }

  function apply(dados, force) {
    const m = meta(); let mudou = false;
    for (const k in KEYS) {
      const d = dados[k];
      if (!d || !d.valor) continue;
      if (!force && m.pend.includes(k)) continue; // alteração local ainda não enviada
      m.versao[k] = d.versao; m.enviado[k] = d.valor;
      if (raw(KEYS[k]) !== d.valor) { put(KEYS[k], d.valor); mudou = true; }
    }
    put(META, m);
    if (mudou && typeof window.romaRefresh === "function") window.romaRefresh();
  }

  async function pull(manual) {
    if (!ready()) { status("Conectar à planilha", "off"); return "cfg"; }
    if (working) return "busy";
    working = true; status("Atualizando…", "busy");
    try {
      const r = await call({ acao: "ler" });
      if (!r.ok) {
        status(r.erro === "senha" ? "Senha incorreta" : "Erro na planilha", "err");
        if (r.erro === "senha") { const c = load(CFG) || {}; delete c.senha; delete c.papel; put(CFG, c); gate(); }
        return r.erro || "erro";
      }
      setPapel(r.papel);
      const dados = r.dados || {}, m = meta();
      for (const k in KEYS) if (podeGravar(k) && !(dados[k] && dados[k].valor) && raw(KEYS[k])) { m.versao[k] = 0; delete m.enviado[k]; if (!m.pend.includes(k)) m.pend.push(k); }
      put(META, m);
      apply(dados);
      working = false;
      await flush();
      return "ok";
    } catch (e) {
      status("Sem internet · salvo neste aparelho", "off"); return "rede";
    } finally { working = false; }
  }

  async function flush() {
    if (!ready() || working) return;
    let m = meta();
    if (!m.pend.length) { status("Sincronizado", "ok"); return; }
    working = true; status("Salvando…", "busy");
    try {
      for (const k of m.pend.slice()) {
        const valor = raw(KEYS[k]);
        m = meta();
        if (!valor || valor === m.enviado[k] || !podeGravar(k)) { m.pend = m.pend.filter(x => x !== k); put(META, m); continue; }
        let tabelas = null;
        try { tabelas = typeof window.romaTabelas === "function" ? window.romaTabelas(k) : null; if (Array.isArray(tabelas)) tabelas = { "Preços": tabelas }; } catch (e) {}
        const r = await call({ acao: "salvar", chave: k, valor, versao: m.versao[k] || 0, tabelas });
        m = meta();
        if (r.ok) { m.versao[k] = r.versao; m.enviado[k] = valor; m.pend = m.pend.filter(x => x !== k); put(META, m); }
        else if (r.erro === "permissao") { setPapel(r.papel); m.pend = m.pend.filter(x => x !== k); put(META, m); continue; }
        else if (r.erro === "conflito") {
          m.pend = m.pend.filter(x => x !== k); put(META, m);
          apply(r.dados || {}, true);
          status("Outro aparelho alterou os dados. Confira sua última alteração.", "err");
          return;
        } else { status(r.erro === "senha" ? "Senha incorreta" : "Erro na planilha", "err"); return; }
      }
      status("Sincronizado", "ok");
    } catch (e) {
      status("Sem internet · salvo neste aparelho", "off");
    } finally { working = false; }
  }

  window.romaSync = {
    async connect(senha) {
      const c = load(CFG) || {}; put(CFG, { url: c.url || URL_PADRAO, senha });
      return pull(true);
    },
    changed(k) {
      if (!KEYS[k] || (ready() && !podeGravar(k))) return;
      const m = meta(); if (!m.pend.includes(k)) m.pend.push(k); put(META, m);
      if (!ready()) { status("Conectar à planilha", "off"); return; }
      status("Salvando…", "busy");
      clearTimeout(timer); timer = setTimeout(flush, 800);
    }
  };

  document.addEventListener("visibilitychange", () => { if (!document.hidden) pull(); });
  window.addEventListener("online", () => pull());
  setInterval(() => { if (!document.hidden) pull(); }, 45000);
  gate();
  if (ready()) pull(); else status("Conectar à planilha", "off");
})();
