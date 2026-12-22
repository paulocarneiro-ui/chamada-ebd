/* Painel da secretaria: login, relatórios, sessões, cadastros e usuários.
   O que cada papel pode ver ou mudar é garantido pelo banco (supabase/schema.sql).
   Aqui as telas só escondem o que o papel não pode usar. */
(function () {
  const U = Chamada.util;
  const D = Chamada.dados;
  const cfg = Chamada.CONFIG;
  const esc = U.esc;
  const raiz = document.getElementById("raiz");

  const PAPEIS = {
    pendente: "Aguardando liberação",
    leitor: "Leitura",
    secretaria: "Secretaria",
    admin: "Administração"
  };
  const DESCR_PAPEIS = {
    pendente: "Não vê nada até ser liberado.",
    leitor: "Vê relatórios e o livro de chamada. Pode ficar limitado a uma área.",
    secretaria: "Abre e encerra chamadas, corrige registros, importa planilhas e mantém os cadastros.",
    admin: "Tudo o que a secretaria faz, e também libera e altera acessos."
  };
  const ABAS = [
    { id: "sessao", nome: "Sessão", papeis: ["leitor", "secretaria", "admin"] },
    { id: "livro", nome: "Livro de chamada", papeis: ["leitor", "secretaria", "admin"] },
    { id: "comparativo", nome: "Comparativo", papeis: ["leitor", "secretaria", "admin"] },
    { id: "sessoes", nome: "Sessões", papeis: ["secretaria", "admin"] },
    { id: "cadastros", nome: "Cadastros", papeis: ["secretaria", "admin"] },
    { id: "usuarios", nome: "Usuários", papeis: ["admin"] }
  ];
  const GRUPOS = { funcao: "Funções na EBD", classe: "Classes", funcao_ecl: "Funções eclesiásticas" };

  /* Segurança do login */
  const CHAVE_FALHAS = "chamada-ebd-tentativas";
  const MAX_TENTATIVAS = 3;
  const BLOQUEIO_MIN = 15;
  const INATIVIDADE_MIN = 30;

  function lerFalhas() {
    try { return JSON.parse(localStorage.getItem(CHAVE_FALHAS)) || { n: 0, ate: 0 }; } catch (e) { return { n: 0, ate: 0 }; }
  }
  function bloqueadoAte() { const f = lerFalhas(); return f.ate > Date.now() ? f.ate : 0; }
  function registrarFalha() {
    const f = lerFalhas();
    f.n = (f.ate && f.ate <= Date.now() ? 0 : f.n) + 1;
    if (f.n >= MAX_TENTATIVAS) { f.ate = Date.now() + BLOQUEIO_MIN * 60000; f.n = 0; } else f.ate = 0;
    localStorage.setItem(CHAVE_FALHAS, JSON.stringify(f));
    return f;
  }
  function limparFalhas() { localStorage.removeItem(CHAVE_FALHAS); }

  /* Verificação contra robôs (Cloudflare Turnstile), só se configurada */
  let captchaToken = null, captchaWidget = null;
  function montarCaptcha(lugar) {
    captchaToken = null; captchaWidget = null;
    if (!cfg.TURNSTILE_SITE_KEY || !lugar) return;
    const desenhar = () => {
      captchaWidget = window.turnstile.render(lugar, {
        sitekey: cfg.TURNSTILE_SITE_KEY, language: "pt-br",
        callback: (t) => { captchaToken = t; },
        "expired-callback": () => { captchaToken = null; },
        "error-callback": () => { captchaToken = null; }
      });
    };
    if (window.turnstile) return desenhar();
    window.aoCarregarTurnstile = desenhar;
    if (!document.getElementById("script-turnstile")) {
      const sc = document.createElement("script");
      sc.id = "script-turnstile";
      sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=aoCarregarTurnstile";
      sc.async = true;
      document.head.appendChild(sc);
    }
  }
  function renovarCaptcha() {
    captchaToken = null;
    if (window.turnstile && captchaWidget !== null) window.turnstile.reset(captchaWidget);
  }

  /* Saída automática depois de um tempo sem uso */
  let ultimoUso = Date.now(), vigia = null, vigiaLigada = false;
  function vigiarInatividade() {
    if (!vigiaLigada) {
      const marcar = () => { ultimoUso = Date.now(); };
      ["mousemove", "keydown", "click", "touchstart", "scroll"].forEach((ev) => document.addEventListener(ev, marcar, { passive: true }));
      vigiaLigada = true;
    }
    ultimoUso = Date.now();
    clearInterval(vigia);
    vigia = setInterval(() => {
      if (eu && Date.now() - ultimoUso > INATIVIDADE_MIN * 60000) sair(`Por segurança, o login foi encerrado depois de ${INATIVIDADE_MIN} minutos sem uso.`);
    }, 20000);
  }

  /* Botões sem código embutido no HTML (exigência da política de segurança da página) */
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-recarregar]")) location.reload();
    if (e.target.closest("[data-imprimir]")) window.print();
  });

  let eu = null;
  const st = {
    aba: "sessao",
    sessoes: [],
    opcoes: [],
    sessaoId: null,
    pres: [],
    todas: null,
    fSessao: { busca: "", area: "", funcao: "" },
    fLivro: { busca: "", area: "", congregacao: "", funcao: "", mostrar: "todos", periodo: "8" },
    cadGrupo: "area-1"
  };

  const papel = () => (eu && eu.perfil ? eu.perfil.papel : "pendente");
  const ehEquipe = () => ["secretaria", "admin"].includes(papel());
  const areaLimite = () => (papel() === "leitor" && eu.perfil.area ? Number(eu.perfil.area) : null);
  const sessaoAtual = () => st.sessoes.find((s) => s.id === st.sessaoId) || null;
  const urlFormulario = () => new URL("index.html", location.href).href;
  const opcoesDe = (grupo, todas) => st.opcoes.filter((o) => o.grupo === grupo && (todas || o.ativo)).sort((a, b) => (a.area || 0) - (b.area || 0) || a.ordem - b.ordem || a.valor.localeCompare(b.valor));
  const areasExistentes = () => {
    const lim = areaLimite();
    const nums = [...new Set(st.opcoes.filter((o) => o.grupo === "congregacao").map((o) => o.area))].sort((a, b) => a - b);
    return lim ? nums.filter((a) => a === lim) : nums;
  };

  /* ───────────── utilidades de tela ───────────── */
  function avisar(texto, erro) {
    const caixa = document.getElementById("avisos");
    const el = document.createElement("div");
    el.className = "aviso" + (erro ? " erro" : "");
    el.innerHTML = `<span>${esc(texto)}</span>`;
    caixa.appendChild(el);
    setTimeout(() => el.remove(), erro ? 7000 : 4000);
  }

  function icone(nome) {
    const p = {
      mais: "M12 5v14M5 12h14",
      baixar: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
      subir: "M12 20V9m0 0-4 4m4-4 4 4M5 4h14",
      imprimir: "M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z",
      copiar: "M9 9h10v10H9zM5 15V5h10",
      qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2",
      atualizar: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"
    }[nome];
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
  }

  /* Janela com formulário. aoEnviar(form) pode lançar erro: a mensagem aparece na própria janela. */
  function abrirJanela(html, aoEnviar, aoAbrir) {
    const dlg = document.createElement("dialog");
    dlg.className = "janela";
    dlg.innerHTML = `<form novalidate>${html}<p class="erro-campo" data-erro hidden></p></form>`;
    document.body.appendChild(dlg);
    const form = dlg.querySelector("form");
    const fechar = () => { dlg.close(); dlg.remove(); };
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); fechar(); });
    form.addEventListener("click", (e) => { if (e.target.closest("[data-fechar]")) fechar(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const erro = form.querySelector("[data-erro]");
      const botao = form.querySelector("[type=submit]");
      erro.hidden = true;
      if (botao) botao.disabled = true;
      try {
        await aoEnviar(form);
        fechar();
      } catch (err) {
        erro.textContent = Chamada.traduzirErro(err);
        erro.hidden = false;
        if (botao) botao.disabled = false;
      }
    });
    dlg.showModal();
    if (aoAbrir) aoAbrir(form, fechar);
    return { dlg, form, fechar };
  }

  /* Dica flutuante para barras, colunas e células (mouse e teclado) */
  (function dicas() {
    const dica = document.getElementById("dica");
    const mostrar = (el, x, y) => {
      dica.innerHTML = el.getAttribute("data-dica");
      dica.hidden = false;
      const r = dica.getBoundingClientRect();
      dica.style.left = Math.min(window.innerWidth - r.width - 8, x + 14) + "px";
      dica.style.top = Math.max(8, y - r.height - 12) + "px";
    };
    document.addEventListener("mousemove", (e) => {
      const el = e.target.closest && e.target.closest("[data-dica]");
      if (el) mostrar(el, e.clientX, e.clientY); else dica.hidden = true;
    });
    document.addEventListener("focusin", (e) => {
      const el = e.target.closest && e.target.closest("[data-dica]");
      if (!el) return;
      const r = el.getBoundingClientRect();
      mostrar(el, r.left + r.width / 2, r.top);
    });
    document.addEventListener("focusout", () => { dica.hidden = true; });
    document.addEventListener("scroll", () => { dica.hidden = true; }, true);
  })();

  /* ───────────── login ───────────── */
  function telaLogin(modo, mensagem) {
    modo = modo || "entrar";
    const demo = D.modo === "demo";
    const titulos = { entrar: "Entrar", pedir: "Pedir acesso", recuperar: "Recuperar senha" };
    raiz.innerHTML = `
      <main class="tela-login">
        <section class="cartao-login" aria-labelledby="t-login">
          <span class="olho">${esc(cfg.NOME_ORGANIZACAO)}</span>
          <h1 class="display" id="t-login">${titulos[modo]}</h1>
          <p>${modo === "entrar" ? `Painel da chamada do ${esc(cfg.NOME_ESTUDO)}.` :
              modo === "pedir" ? "Crie sua senha. A administração libera o acesso depois." :
              "Enviaremos um link para você criar uma senha nova."}</p>
          ${mensagem ? `<p class="resumo-importacao" role="status" style="margin-bottom:16px">${esc(mensagem)}</p>` : ""}
          ${demo && modo === "entrar" ? `<p class="resumo-importacao alerta" style="margin-bottom:16px">Modo demonstração: entre com qualquer e-mail e senha.</p>` : ""}
          <p class="resumo-importacao alerta" id="aviso-bloqueio" role="alert" style="margin-bottom:16px" hidden></p>
          <form id="f-login" novalidate>
            ${modo === "pedir" ? `<label class="campo"><span>Seu nome</span><input class="entrada" name="nome" autocomplete="name" required></label>` : ""}
            <label class="campo"><span>E-mail</span><input class="entrada" type="email" name="email" autocomplete="email" required ${demo ? 'value="secretaria@exemplo.org"' : ""}></label>
            ${modo !== "recuperar" ? `<label class="campo"><span>Senha</span><input class="entrada" type="password" name="senha" autocomplete="${modo === "pedir" ? "new-password" : "current-password"}" required ${demo ? 'value="demonstracao"' : ""}>${modo === "pedir" ? "<small>Pelo menos 8 caracteres, com letra minúscula, letra maiúscula e número.</small>" : ""}</label>` : ""}
            ${cfg.TURNSTILE_SITE_KEY && !demo ? `<div class="captcha" id="captcha"></div>` : ""}
            <p class="erro-campo" id="erro-login" role="alert" hidden></p>
            <button class="btn btn-principal" type="submit">${modo === "entrar" ? "Entrar" : modo === "pedir" ? "Pedir acesso" : "Enviar link"}</button>
            <div class="acoes-login">
              ${modo === "entrar" ? `<button type="button" class="btn btn-texto" data-modo="pedir">Pedir acesso</button><button type="button" class="btn btn-texto" data-modo="recuperar">Esqueci minha senha</button>` :
                `<button type="button" class="btn btn-texto" data-modo="entrar">Voltar para entrar</button>`}
              <a class="btn btn-texto" href="index.html">Formulário de presença</a>
            </div>
          </form>
        </section>
      </main>`;
    raiz.querySelectorAll("[data-modo]").forEach((b) => b.addEventListener("click", () => telaLogin(b.dataset.modo)));
    const form = document.getElementById("f-login");
    montarCaptcha(document.getElementById("captcha"));

    // 3 senhas erradas bloqueiam o login neste aparelho por 15 minutos
    const avisoBloqueio = document.getElementById("aviso-bloqueio");
    const conferirBloqueio = () => {
      const ate = modo === "entrar" ? bloqueadoAte() : 0;
      form.querySelectorAll("input, button[type=submit]").forEach((el) => { el.disabled = !!ate; });
      avisoBloqueio.hidden = !ate;
      if (ate) {
        const min = Math.max(1, Math.ceil((ate - Date.now()) / 60000));
        avisoBloqueio.textContent = `Login bloqueado neste aparelho depois de ${MAX_TENTATIVAS} tentativas com senha errada. Tente de novo em ${min} ${min === 1 ? "minuto" : "minutos"}.`;
        setTimeout(() => { if (document.getElementById("f-login") === form) conferirBloqueio(); }, 15000);
      }
      return !!ate;
    };
    if (!conferirBloqueio()) form.querySelector("input").focus();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const erro = document.getElementById("erro-login");
      const botao = form.querySelector("[type=submit]");
      const v = Object.fromEntries(new FormData(form));
      erro.hidden = true;
      if (conferirBloqueio()) return;
      if (!v.email || (modo !== "recuperar" && !v.senha) || (modo === "pedir" && !v.nome)) {
        erro.textContent = "Preencha todos os campos."; erro.hidden = false; return;
      }
      if (modo === "pedir" && D.modo !== "demo") {
        const fraca = U.problemaNaSenha(v.senha);
        if (fraca) { erro.textContent = fraca; erro.hidden = false; return; }
      }
      if (cfg.TURNSTILE_SITE_KEY && D.modo !== "demo" && !captchaToken) {
        erro.textContent = "Confirme a verificação de segurança antes de continuar."; erro.hidden = false; return;
      }
      botao.disabled = true;
      try {
        if (modo === "entrar") {
          eu = await D.entrar(v.email.trim(), v.senha, captchaToken);
          limparFalhas();
          iniciarPainel();
        } else if (modo === "pedir") {
          const r = await D.pedirAcesso(v.nome.trim(), v.email.trim(), v.senha, captchaToken);
          if (r.precisaConfirmar) telaLogin("entrar", "Pedido enviado. Confirme seu e-mail pelo link que mandamos e aguarde a liberação.");
          else { eu = await D.usuarioAtual(); iniciarPainel(); }
        } else {
          await D.recuperarSenha(v.email.trim(), captchaToken);
          telaLogin("entrar", "Se o e-mail estiver cadastrado, o link para criar a senha nova chega em alguns minutos.");
        }
      } catch (err) {
        const msg = Chamada.traduzirErro(err);
        renovarCaptcha();
        botao.disabled = false;
        if (modo === "entrar" && /incorretos/.test(msg)) {
          const f = registrarFalha();
          if (conferirBloqueio()) { erro.hidden = true; return; }
          const restam = MAX_TENTATIVAS - f.n;
          erro.textContent = `${msg} ${restam === 1 ? "Resta 1 tentativa" : `Restam ${restam} tentativas`} antes do bloqueio de ${BLOQUEIO_MIN} minutos.`;
        } else erro.textContent = msg;
        erro.hidden = false;
      }
    });
  }

  function telaPendente() {
    raiz.innerHTML = `
      <main class="tela-login">
        <section class="cartao-login aviso-pendente">
          <span class="olho">Acesso solicitado</span>
          <h2>Falta a liberação</h2>
          <p>Seu pedido de acesso (${esc(eu.perfil.email || eu.user.email)}) chegou à administração. Assim que alguém liberar, este painel abre normalmente.</p>
          <div class="acoes-login">
            <button class="btn" type="button" id="recarregar">Verificar de novo</button>
            <button class="btn btn-texto" type="button" id="sair">Sair</button>
          </div>
        </section>
      </main>`;
    document.getElementById("recarregar").onclick = async () => { eu = await D.usuarioAtual(); iniciarPainel(); };
    document.getElementById("sair").onclick = () => sair();
  }

  async function sair(mensagem) {
    clearInterval(vigia);
    document.querySelectorAll("dialog").forEach((d) => d.remove());
    try { await D.sair(); } catch (e) { /* já estava fora */ }
    eu = null;
    st.todas = null;
    st.pres = [];
    telaLogin("entrar", typeof mensagem === "string" ? mensagem : undefined);
  }

  function janelaNovaSenha() {
    abrirJanela(`
      <h2>Criar senha nova</h2>
      <label class="campo"><span>Senha nova</span><input class="entrada" type="password" name="senha" autocomplete="new-password" required><small>Pelo menos 8 caracteres, com letra minúscula, letra maiúscula e número.</small></label>
      <div class="rodape-janela"><button class="btn btn-principal" type="submit">Salvar senha</button></div>`,
      async (f) => {
        const senha = f.senha.value;
        const fraca = U.problemaNaSenha(senha);
        if (fraca) throw new Error(fraca);
        await D.definirSenha(senha);
        avisar("Senha salva.");
      });
  }

  /* ───────────── estrutura do painel ───────────── */
  async function iniciarPainel() {
    if (!eu) return telaLogin();
    if (papel() === "pendente") return telaPendente();
    raiz.innerHTML = `<p class="carregando">Carregando…</p>`;
    try {
      const [sessoes, opcoes] = await Promise.all([D.sessoes(), D.catalogo({ todos: ehEquipe() })]);
      st.sessoes = sessoes;
      st.opcoes = opcoes;
    } catch (err) {
      raiz.innerHTML = `<main class="tela-login"><section class="cartao-login"><h2>Não foi possível carregar</h2><p>${esc(Chamada.traduzirErro(err))}</p><div class="acoes-login"><button class="btn" data-recarregar>Tentar de novo</button></div></section></main>`;
      return;
    }
    const aberta = st.sessoes.find((s) => s.status === "aberta");
    const comDados = st.sessoes.find((s) => s.status !== "rascunho");
    st.sessaoId = (aberta || comDados || st.sessoes[0] || {}).id || null;

    const abas = ABAS.filter((a) => a.papeis.includes(papel()));
    const pedida = location.hash.replace("#", "");
    st.aba = abas.some((a) => a.id === pedida) ? pedida : "sessao";
    const lim = areaLimite();

    raiz.innerHTML = `
      <header class="topo">
        <div class="marca"><span class="display">Chamada</span><span class="olho">${esc(cfg.NOME_ESTUDO)}</span></div>
        <div class="usuario">
          <span>${esc(eu.perfil.nome || eu.perfil.email)}</span>
          <span class="papel">${esc(PAPEIS[papel()])}${lim ? " · Área " + U.area2(lim) : ""}</span>
          <button class="btn btn-texto btn-p" type="button" id="sair">Sair</button>
        </div>
      </header>
      <nav class="abas" role="tablist" aria-label="Seções do painel">
        ${abas.map((a) => `<button role="tab" type="button" data-aba="${a.id}" aria-selected="${a.id === st.aba}">${a.nome}</button>`).join("")}
      </nav>
      <main class="conteudo" id="conteudo" role="tabpanel"></main>`;
    document.getElementById("sair").onclick = () => sair();
    vigiarInatividade();
    raiz.querySelectorAll("[data-aba]").forEach((b) => b.addEventListener("click", () => irPara(b.dataset.aba)));
    irPara(st.aba);
  }

  function irPara(aba) {
    st.aba = aba;
    history.replaceState(null, "", "#" + aba);
    raiz.querySelectorAll("[data-aba]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.aba === aba)));
    desenhar();
  }

  async function desenhar() {
    const c = document.getElementById("conteudo");
    if (!c) return;
    c.innerHTML = `<p class="carregando">Carregando…</p>`;
    try {
      if (st.aba === "sessao") await abaSessao(c);
      else if (st.aba === "livro") await abaLivro(c);
      else if (st.aba === "comparativo") await abaComparativo(c);
      else if (st.aba === "sessoes") await abaSessoes(c);
      else if (st.aba === "cadastros") abaCadastros(c);
      else if (st.aba === "usuarios") await abaUsuarios(c);
    } catch (err) {
      c.innerHTML = `<div class="painel"><h3>Não foi possível carregar esta parte</h3><p class="sub">${esc(Chamada.traduzirErro(err))}</p><button class="btn" type="button" data-recarregar>Recarregar</button></div>`;
    }
  }

  async function carregarTodas(forcar) {
    if (!st.todas || forcar) st.todas = await D.presencas();
    return st.todas;
  }
  function invalidar() { st.todas = null; }

  /* ───────────── gráficos simples (uma série, um tom) ───────────── */
  function barras(itens, classe, rotuloDica) {
    const max = Math.max(1, ...itens.map((i) => i.valor));
    return `<div class="barras ${classe || ""}">${itens.map((i) => {
      const pct = (i.valor / max) * 100;
      const dica = `<b>${esc(i.dica || i.rotulo)}</b><br>${i.valor} ${i.valor === 1 ? "pessoa" : "pessoas"}${rotuloDica ? " · " + rotuloDica(i) : ""}`;
      return `<div class="barra ${i.valor ? "" : "zero"}" tabindex="0" data-dica="${esc(dica)}">
        <span class="rot">${esc(i.rotulo)}</span>
        <span class="trilho"><span class="preench" style="width:${pct}%"></span></span>
        <span class="val">${i.valor}</span></div>`;
    }).join("")}</div>`;
  }

  /* ───────────── aba: Sessão ───────────── */
  function seletorSessao() {
    const visiveis = st.sessoes;
    if (!visiveis.length) return "";
    return `<label class="seletor-sessao"><span class="so-leitor">Sessão</span>
      <select class="entrada" id="sel-sessao">${visiveis.map((s) => `<option value="${s.id}" ${s.id === st.sessaoId ? "selected" : ""}>${U.dataCurta(s.data)} · ${esc(s.titulo)}${s.status === "aberta" ? " (aberta)" : s.status === "rascunho" ? " (rascunho)" : ""}</option>`).join("")}</select></label>`;
  }

  async function abaSessao(c) {
    const s = sessaoAtual();
    if (!s) {
      c.innerHTML = `<div class="painel vazio-tabela"><h3>Nenhuma sessão cadastrada</h3><p class="sub">Cada estudo é uma sessão. Crie a primeira para abrir a chamada.</p>${ehEquipe() ? `<button class="btn btn-principal" type="button" id="nova">${icone("mais")} Nova sessão</button>` : ""}</div>`;
      const b = document.getElementById("nova"); if (b) b.onclick = () => janelaSessao();
      return;
    }
    st.pres = await D.presencas({ sessaoId: s.id });
    const lim = areaLimite();
    const pres = lim ? st.pres.filter((p) => p.area === lim) : st.pres;

    const areas = areasExistentes();
    const porArea = U.contar(pres, (p) => p.area);
    const congsTotal = st.opcoes.filter((o) => o.grupo === "congregacao" && o.ativo && areas.includes(o.area));
    const congsCom = new Set(pres.map((p) => p.area + "|" + p.congregacao));
    const semRegistro = congsTotal.filter((o) => !congsCom.has(o.area + "|" + o.valor));
    const funcoes = opcoesDe("funcao", true);
    const professores = pres.filter((p) => (funcoes.find((f) => f.valor === p.funcao) || {}).pede_classe).length;
    const ultima = pres.reduce((m, p) => (p.registrado_em > m ? p.registrado_em : m), "");
    const pelaSecretaria = pres.filter((p) => p.origem && p.origem !== "formulario").length;
    const areasCom = new Set(pres.map((p) => p.area)).size;

    const porFuncao = U.contar(pres, (p) => p.funcao);
    const porClasse = U.contar(pres.filter((p) => p.classe), (p) => p.classe);
    const porEcl = U.contar(pres, (p) => p.funcao_ecl);
    const itensDe = (grupo, mapa) => {
      const conhecidos = opcoesDe(grupo, true).map((o) => ({ rotulo: o.valor, valor: mapa.get(o.valor) || 0 }));
      const extras = [...mapa.keys()].filter((k) => !conhecidos.some((x) => x.rotulo === k)).map((k) => ({ rotulo: k, valor: mapa.get(k) }));
      return conhecidos.concat(extras);
    };

    const aberta = s.status === "aberta";
    c.innerHTML = `
      <div class="cab-secao">
        <div>
          <span class="olho">Relatório da sessão</span>
          <div class="acoes" style="margin-top:8px">${seletorSessao()} <span class="selo ${s.status}">${s.status === "aberta" ? "Chamada aberta" : s.status === "encerrada" ? "Encerrada" : "Rascunho"}</span></div>
        </div>
        <div class="acoes">
          ${ehEquipe() ? (aberta
            ? `<button class="btn" type="button" data-acao="encerrar">Encerrar chamada</button>`
            : `<button class="btn btn-principal" type="button" data-acao="abrir">${s.status === "encerrada" ? "Reabrir chamada" : "Abrir chamada"}</button>`) : ""}
          ${ehEquipe() ? `<button class="btn" type="button" data-acao="adicionar">${icone("mais")} Adicionar presença</button>
          <button class="btn" type="button" data-acao="importar">${icone("subir")} Importar planilha</button>` : ""}
          <button class="btn" type="button" data-acao="exportar">${icone("baixar")} Exportar CSV</button>
          <button class="btn" type="button" data-acao="imprimir">${icone("imprimir")} Imprimir</button>
        </div>
      </div>

      <h1 class="cab-imprimir">${esc(s.titulo)} · ${U.dataCurta(s.data)}${lim ? " · Área " + U.area2(lim) : ""}</h1>

      <section class="painel manchete">
        <span class="olho">${U.dataCurta(s.data)}${s.local ? " · " + esc(s.local) : ""}${lim ? " · só a Área " + U.area2(lim) : ""}</span>
        <h2>${pres.length
          ? `<span class="num">${pres.length}</span> ${pres.length === 1 ? "presença" : "presenças"}, de <span class="num">${congsCom.size}</span> das ${congsTotal.length} congregações, em <span class="num">${areasCom}</span> ${areasCom === 1 ? "área" : "áreas"}.`
          : aberta ? "Nenhuma presença registrada ainda. A chamada está aberta e recebendo registros." : "Nenhuma presença registrada nesta sessão."}</h2>
        <div class="linha-info">
          <span>Professores <b>${professores}</b></span>
          <span>Dirigentes e secretários <b>${pres.length - professores}</b></span>
          <span>Registradas pela secretaria <b>${pelaSecretaria}</b></span>
          ${ultima ? `<span>Último registro <b>${U.horaDe(ultima)}</b></span>` : ""}
        </div>
        ${aberta && ehEquipe() ? `<div class="link-formulario">
          <code>${esc(urlFormulario())}</code>
          <button class="btn btn-p" type="button" data-acao="copiar">${icone("copiar")} Copiar link</button>
          <button class="btn btn-p" type="button" data-acao="qr">${icone("qr")} QR Code</button>
        </div>` : ""}
      </section>

      <div class="grade-2">
        <section class="painel">
          <h3>Presenças por área</h3>
          <p class="sub">${areas.length > 1 ? "Áreas sem nenhum registro aparecem com zero." : "Área sob sua responsabilidade."}</p>
          ${barras(areas.map((a) => ({ rotulo: U.area2(a), dica: "Área " + U.area2(a), valor: porArea.get(a) || 0 })), "areas")}
        </section>
        <div>
          <section class="painel">
            <h3>Por função na EBD</h3>
            <p class="sub">Como cada pessoa se identificou no registro.</p>
            ${barras(itensDe("funcao", porFuncao))}
          </section>
          <section class="painel">
            <h3>Professores por classe</h3>
            <p class="sub">Só quem marcou a função de professor.</p>
            ${barras(itensDe("classe", porClasse))}
          </section>
          <section class="painel">
            <h3>Por função eclesiástica</h3>
            ${barras(itensDe("funcao_ecl", porEcl))}
          </section>
        </div>
      </div>

      <section class="painel">
        <h3>Congregações sem registro (${semRegistro.length})</h3>
        <p class="sub">${semRegistro.length ? "Nenhuma pessoa destas congregações registrou presença nesta sessão." : "Todas as congregações têm pelo menos uma presença."}</p>
        ${semRegistro.length ? `<div class="sem-registro">${areas.map((a) => {
          const l = semRegistro.filter((o) => o.area === a);
          return l.length ? `<div><b>Área ${U.area2(a)}</b>${l.map((o) => `<span>${esc(o.valor)}</span>`).join("")}</div>` : "";
        }).join("")}</div>` : ""}
      </section>

      <section class="painel" id="registros">
        <h3>Registros</h3>
        <p class="sub">Cada linha é uma presença. ${ehEquipe() ? "Corrija ou exclua pelos botões no fim da linha." : ""}</p>
        <div class="filtros nao-imprimir">
          <input class="entrada" type="search" id="f-busca" placeholder="Buscar nome ou congregação" value="${esc(st.fSessao.busca)}" aria-label="Buscar nome ou congregação">
          ${areas.length > 1 ? `<select class="entrada" id="f-area" aria-label="Filtrar por área"><option value="">Todas as áreas</option>${areas.map((a) => `<option value="${a}" ${String(a) === st.fSessao.area ? "selected" : ""}>Área ${U.area2(a)}</option>`).join("")}</select>` : ""}
          <select class="entrada" id="f-funcao" aria-label="Filtrar por função"><option value="">Todas as funções</option>${opcoesDe("funcao", true).map((f) => `<option ${f.valor === st.fSessao.funcao ? "selected" : ""}>${esc(f.valor)}</option>`).join("")}</select>
          <span class="contagem" id="contagem"></span>
        </div>
        <div class="rolagem"><table class="tabela">
          <thead><tr><th>Hora</th><th>Nome</th><th>Área</th><th>Congregação</th><th class="ocultar-p">Função</th><th class="ocultar-p">Classe</th><th class="ocultar-p">Função ecl.</th>${ehEquipe() ? "<th></th>" : ""}</tr></thead>
          <tbody id="linhas"></tbody>
        </table></div>
      </section>`;

    const sel = document.getElementById("sel-sessao");
    if (sel) sel.onchange = () => { st.sessaoId = sel.value; desenhar(); };
    const linhas = () => {
      const f = st.fSessao, b = U.chave(f.busca);
      const lista = pres
        .filter((p) => (!f.area || String(p.area) === f.area) && (!f.funcao || p.funcao === f.funcao) && (!b || U.chave(p.nome + " " + p.congregacao).includes(b)))
        .sort((a, b2) => a.area - b2.area || a.congregacao.localeCompare(b2.congregacao) || a.nome.localeCompare(b2.nome));
      document.getElementById("contagem").textContent = lista.length + " de " + pres.length;
      document.getElementById("linhas").innerHTML = lista.length ? lista.map((p) => `
        <tr>
          <td class="num">${U.horaDe(p.registrado_em).split(" ").pop()}</td>
          <td><b>${esc(p.nome)}</b></td>
          <td class="num">${U.area2(p.area)}</td>
          <td>${esc(p.congregacao)}</td>
          <td class="ocultar-p">${esc(p.funcao)}</td>
          <td class="ocultar-p">${esc(p.classe || "")}</td>
          <td class="ocultar-p">${esc(p.funcao_ecl)}</td>
          ${ehEquipe() ? `<td class="acoes-linha"><button class="btn btn-texto btn-p" data-editar="${p.id}">Corrigir</button><button class="btn btn-texto btn-p btn-perigo" data-excluir="${p.id}">Excluir</button></td>` : ""}
        </tr>`).join("") : `<tr><td colspan="8" class="vazio-tabela">${pres.length ? "Nenhum registro com estes filtros." : "Os registros aparecem aqui assim que as pessoas enviarem o formulário."}</td></tr>`;
    };
    linhas();
    document.getElementById("f-busca").oninput = (e) => { st.fSessao.busca = e.target.value; linhas(); };
    const fa = document.getElementById("f-area"); if (fa) fa.onchange = (e) => { st.fSessao.area = e.target.value; linhas(); };
    document.getElementById("f-funcao").onchange = (e) => { st.fSessao.funcao = e.target.value; linhas(); };

    document.getElementById("linhas").addEventListener("click", async (e) => {
      const ed = e.target.closest("[data-editar]");
      const ex = e.target.closest("[data-excluir]");
      if (ed) janelaPresenca(st.pres.find((p) => p.id === ed.dataset.editar));
      if (ex) {
        const p = st.pres.find((x) => x.id === ex.dataset.excluir);
        if (!confirm(`Excluir a presença de ${p.nome}?`)) return;
        try { await D.excluirPresenca(p.id); invalidar(); avisar("Presença excluída."); desenhar(); }
        catch (err) { avisar(Chamada.traduzirErro(err), true); }
      }
    });

    c.querySelectorAll("[data-acao]").forEach((b) => b.addEventListener("click", async () => {
      const a = b.dataset.acao;
      try {
        if (a === "abrir") { await D.mudarStatus(s.id, "aberta"); st.sessoes = await D.sessoes(); avisar("Chamada aberta. O formulário já aceita registros."); desenhar(); }
        if (a === "encerrar") {
          if (!confirm("Encerrar a chamada? O formulário deixa de aceitar registros.")) return;
          await D.mudarStatus(s.id, "encerrada"); st.sessoes = await D.sessoes(); avisar("Chamada encerrada."); desenhar();
        }
        if (a === "adicionar") janelaPresenca(null);
        if (a === "importar") janelaImportar(s);
        if (a === "exportar") exportarSessao(s, pres);
        if (a === "imprimir") window.print();
        if (a === "copiar") { await navigator.clipboard.writeText(urlFormulario()); avisar("Link copiado."); }
        if (a === "qr") janelaQR(s);
      } catch (err) { avisar(Chamada.traduzirErro(err), true); }
    }));
  }

  function exportarSessao(s, pres) {
    const linhas = [...pres].sort((a, b) => a.area - b.area || a.congregacao.localeCompare(b.congregacao) || a.nome.localeCompare(b.nome))
      .map((p) => [U.dataCurta(s.data), U.horaDe(p.registrado_em), p.nome, U.area2(p.area), p.congregacao, p.funcao, p.classe || "", p.funcao_ecl, p.origem || ""]);
    U.baixarCSV(`presencas-${s.data}.csv`, ["Data do estudo", "Registrado em", "Nome", "Área", "Congregação", "Função", "Classe", "Função eclesiástica", "Origem"], linhas);
  }

  function janelaQR(s) {
    let svg = "";
    if (window.qrcode) {
      const q = window.qrcode(0, "M");
      q.addData(urlFormulario());
      q.make();
      svg = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    }
    abrirJanela(`
      <h2>QR Code da chamada</h2>
      <p class="ajuda">Projete ou imprima para as pessoas abrirem o formulário pelo celular.</p>
      <div style="width:min(100%,320px);margin:0 auto">${svg || "<p class='erro-campo'>Não foi possível gerar o QR Code (sem internet?). Use o link.</p>"}</div>
      <p class="num" style="text-align:center;font-size:13px;overflow-wrap:anywhere">${esc(urlFormulario())}</p>
      <div class="rodape-janela"><button class="btn" type="button" data-fechar>Fechar</button><button class="btn btn-principal" type="submit">${icone("imprimir")} Imprimir</button></div>`,
      async () => {
        const w = window.open("", "_blank");
        if (!w) throw new Error("O navegador bloqueou a janela de impressão. Permita janelas para este site e tente de novo.");
        w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code</title></head><body style="font-family:sans-serif;text-align:center;padding:40px"><h1>${esc(s.titulo)}</h1><p style="font-size:22px">${U.dataCurta(s.data)} · Registre sua presença</p><div style="width:420px;margin:30px auto">${svg}</div><p>${esc(urlFormulario())}</p></body></html>`);
        w.document.close();
        w.focus();
        setTimeout(() => w.print(), 300);
      });
  }

  /* presença: incluir ou corrigir */
  function janelaPresenca(p) {
    const s = sessaoAtual();
    const areas = areasExistentes();
    const v = p || { area: areas[0], congregacao: "", funcao: "", classe: "", funcao_ecl: "", nome: "" };
    abrirJanela(`
      <h2>${p ? "Corrigir presença" : "Adicionar presença"}</h2>
      <p class="ajuda">${esc(s.titulo)} · ${U.dataCurta(s.data)}</p>
      <label class="campo"><span>Nome completo</span><input class="entrada" name="nome" required maxlength="120" value="${esc(v.nome)}"></label>
      <div class="duas">
        <label class="campo"><span>Área</span><select class="entrada" name="area">${areas.map((a) => `<option value="${a}" ${a === Number(v.area) ? "selected" : ""}>${U.area2(a)}</option>`).join("")}</select></label>
        <label class="campo"><span>Congregação</span><select class="entrada" name="congregacao"></select></label>
      </div>
      <div class="duas">
        <label class="campo"><span>Função na EBD</span><select class="entrada" name="funcao"><option value="">Escolha</option>${opcoesDe("funcao").map((f) => `<option ${f.valor === v.funcao ? "selected" : ""}>${esc(f.valor)}</option>`).join("")}</select></label>
        <label class="campo" data-classe><span>Classe</span><select class="entrada" name="classe"><option value="">Escolha</option>${opcoesDe("classe").map((f) => `<option ${f.valor === v.classe ? "selected" : ""}>${esc(f.valor)}</option>`).join("")}</select></label>
      </div>
      <label class="campo"><span>Função eclesiástica</span><select class="entrada" name="funcao_ecl"><option value="">Escolha</option>${opcoesDe("funcao_ecl").map((f) => `<option ${f.valor === v.funcao_ecl ? "selected" : ""}>${esc(f.valor)}</option>`).join("")}</select></label>
      <div class="rodape-janela"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn btn-principal" type="submit">${p ? "Salvar correção" : "Adicionar presença"}</button></div>`,
      async (f) => {
        const dados = { id: p && p.id, sessao_id: s.id, nome: f.nome.value, area: Number(f.area.value), congregacao: f.congregacao.value, funcao: f.funcao.value, classe: f.classe.value || null, funcao_ecl: f.funcao_ecl.value };
        if (U.limparNome(dados.nome).length < 3) throw new Error("Informe o nome completo.");
        if (!dados.congregacao || !dados.funcao || !dados.funcao_ecl) throw new Error("Preencha congregação, função e função eclesiástica.");
        const fn = opcoesDe("funcao", true).find((x) => x.valor === dados.funcao);
        if (fn && fn.pede_classe && !dados.classe) throw new Error("Informe a classe em que leciona.");
        if (fn && !fn.pede_classe) dados.classe = null;
        await D.salvarPresenca(dados);
        invalidar();
        avisar(p ? "Correção salva." : "Presença adicionada.");
        desenhar();
      },
      (f) => {
        const congs = () => {
          const a = Number(f.area.value);
          f.congregacao.innerHTML = `<option value="">Escolha</option>` + opcoesDe("congregacao", !!p).filter((o) => o.area === a)
            .map((o) => `<option ${o.valor === v.congregacao ? "selected" : ""}>${esc(o.valor)}</option>`).join("");
        };
        const classe = () => {
          const fn = opcoesDe("funcao", true).find((x) => x.valor === f.funcao.value);
          f.querySelector("[data-classe]").style.visibility = fn && fn.pede_classe ? "visible" : "hidden";
        };
        congs(); classe();
        f.area.onchange = congs;
        f.funcao.onchange = classe;
        f.nome.focus();
      });
  }

  /* importar respostas exportadas do Google Formulários (ou planilha no mesmo formato) */
  function janelaImportar(s) {
    let prontas = [];
    abrirJanela(`
      <h2>Importar planilha</h2>
      <p class="ajuda">Use o CSV das respostas do Google Formulários (Planilhas → Arquivo → Fazer download → CSV). As colunas reconhecidas são: Carimbo de data/hora, Área, Congregação, Função, Classe, Função eclesiástica e Nome. Registros repetidos são ignorados.</p>
      <label class="campo"><span>Arquivo CSV</span><input class="entrada" type="file" name="arquivo" accept=".csv,text/csv"></label>
      <label class="linha-lembrar"><input type="checkbox" name="soDia" checked> Só as respostas enviadas em ${U.dataCurta(s.data)}</label>
      <div id="previa"></div>
      <div class="rodape-janela"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn btn-principal" type="submit" disabled>Importar</button></div>`,
      async () => {
        if (!prontas.length) throw new Error("Nenhuma linha válida para importar.");
        const r = await D.importarPresencas(prontas);
        invalidar();
        avisar(`${r.inseridos} presenças importadas${r.ignorados ? `, ${r.ignorados} já existiam` : ""}.`);
        desenhar();
      },
      (f) => {
        const botao = f.querySelector("[type=submit]");
        const analisar = async () => {
          const arq = f.arquivo.files[0];
          if (!arq) return;
          const linhas = U.lerCSV(await arq.text());
          const r = interpretarPlanilha(linhas, s, f.soDia.checked);
          prontas = r.validas;
          botao.disabled = !prontas.length;
          botao.textContent = prontas.length ? `Importar ${prontas.length} ${prontas.length === 1 ? "registro" : "registros"}` : "Importar";
          document.getElementById("previa").innerHTML = `
            <p class="resumo-importacao ${r.problemas.length ? "alerta" : ""}">${r.erroCabecalho ? esc(r.erroCabecalho) :
              `${prontas.length} linhas prontas para importar.` + (r.problemas.length ? " " + r.problemas.map(esc).join(" ") : "")}</p>
            ${prontas.length ? `<div class="previa-importacao"><table class="tabela"><thead><tr><th>Nome</th><th>Área</th><th>Congregação</th><th>Função</th></tr></thead><tbody>
              ${prontas.slice(0, 8).map((p) => `<tr><td>${esc(p.nome)}</td><td class="num">${U.area2(p.area)}</td><td>${esc(p.congregacao)}</td><td>${esc(p.funcao)}</td></tr>`).join("")}
              ${prontas.length > 8 ? `<tr><td colspan="4" class="ajuda">e mais ${prontas.length - 8}…</td></tr>` : ""}</tbody></table></div>` : ""}`;
        };
        f.arquivo.onchange = analisar;
        f.soDia.onchange = analisar;
      });
  }

  function interpretarPlanilha(linhas, s, soDia) {
    const vazio = { validas: [], problemas: [] };
    if (linhas.length < 2) return { ...vazio, erroCabecalho: "A planilha está vazia." };
    const cab = linhas[0].map(U.chave);
    const col = (teste) => cab.findIndex(teste);
    const iData = col((h) => h.startsWith("carimbo") || h === "data" || h.startsWith("timestamp"));
    const iArea = col((h) => h === "area");
    const iCongs = cab.map((h, i) => (h.startsWith("congregacao") ? i : -1)).filter((i) => i >= 0);
    const iFuncao = col((h) => h === "funcao" || h === "funcao na ebd");
    const iClasse = col((h) => h.startsWith("classe"));
    const iEcl = col((h) => h.startsWith("funcao eclesiastica"));
    const iNome = col((h) => h === "nome" || h.startsWith("nome completo"));
    if (iArea < 0 || !iCongs.length || iNome < 0) return { ...vazio, erroCabecalho: "Não encontrei as colunas Área, Congregação e Nome na primeira linha da planilha." };

    const funcoes = opcoesDe("funcao", true), classes = opcoesDe("classe", true), ecls = opcoesDe("funcao_ecl", true), congs = opcoesDe("congregacao", true);
    const achar = (lista, valor) => lista.find((o) => U.chave(o.valor) === U.chave(valor));
    let outrasDatas = 0, semNome = 0, foraCadastro = 0;
    const validas = [];
    linhas.slice(1).forEach((l) => {
      const nome = U.limparNome(l[iNome]);
      if (!nome) { semNome++; return; }
      let registrado = null;
      if (iData >= 0 && l[iData]) {
        const m = String(l[iData]).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
        if (m) {
          const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
          if (soDia && iso !== s.data) { outrasDatas++; return; }
          registrado = `${iso}T${(m[4] || "12").padStart(2, "0")}:${m[5] || "00"}:${m[6] || "00"}-03:00`;
        }
      }
      const area = parseInt(l[iArea], 10);
      const congBruta = iCongs.map((i) => (l[i] || "").trim()).find((x) => x);
      const cong = congs.find((o) => o.area === area && U.chave(o.valor) === U.chave(congBruta));
      if (!area || !congBruta) { foraCadastro++; return; }
      if (!cong) foraCadastro++;
      const fn = iFuncao >= 0 ? achar(funcoes, l[iFuncao]) : null;
      const cl = iClasse >= 0 ? achar(classes, l[iClasse]) : null;
      const ec = iEcl >= 0 ? achar(ecls, l[iEcl]) : null;
      validas.push({
        sessao_id: s.id, area, congregacao: cong ? cong.valor : congBruta.toUpperCase(), nome,
        funcao: fn ? fn.valor : (iFuncao >= 0 ? (l[iFuncao] || "").trim() : ""),
        classe: fn && fn.pede_classe ? (cl ? cl.valor : (l[iClasse] || "").trim() || null) : null,
        funcao_ecl: ec ? ec.valor : (iEcl >= 0 ? (l[iEcl] || "").trim() : ""),
        ...(registrado ? { registrado_em: registrado } : {})
      });
    });
    const lim = areaLimite();
    const problemas = [];
    if (outrasDatas) problemas.push(`${outrasDatas} de outras datas ficaram de fora.`);
    if (semNome) problemas.push(`${semNome} sem nome ficaram de fora.`);
    if (foraCadastro) problemas.push(`${foraCadastro} com área ou congregação fora dos cadastros (as que têm congregação entram como estão escritas).`);
    return { validas: lim ? validas.filter((v) => v.area === lim) : validas, problemas };
  }

  /* ───────────── aba: Livro de chamada ───────────── */
  function sessoesDoLivro() {
    const todas = st.sessoes.filter((s) => s.status !== "rascunho").sort((a, b) => a.data.localeCompare(b.data));
    const n = st.fLivro.periodo === "todas" ? todas.length : Number(st.fLivro.periodo);
    return todas.slice(-n);
  }

  function montarPessoas(todas, colunas) {
    const dataSessao = new Map(st.sessoes.map((s) => [s.id, s.data]));
    const pessoas = new Map();
    todas.forEach((p) => {
      const d = dataSessao.get(p.sessao_id);
      if (!d) return;
      const k = p.nome_chave + "|" + p.congregacao;
      let x = pessoas.get(k);
      if (!x) { x = { k, primeira: d, ultima: "", presentes: new Set() }; pessoas.set(k, x); }
      if (d < x.primeira) x.primeira = d;
      if (d >= x.ultima) Object.assign(x, { ultima: d, nome: p.nome, area: p.area, congregacao: p.congregacao, funcao: p.funcao, classe: p.classe });
      x.presentes.add(p.sessao_id);
    });
    const lista = [...pessoas.values()];
    lista.forEach((x) => {
      x.marcas = colunas.map((s) => (x.presentes.has(s.id) ? "P" : s.data < x.primeira ? "N" : "F"));
      x.esperadas = x.marcas.filter((m) => m !== "N").length;
      x.feitas = x.marcas.filter((m) => m === "P").length;
      x.freq = x.esperadas ? x.feitas / x.esperadas : null;
    });
    return lista.filter((x) => x.esperadas > 0);
  }

  async function abaLivro(c) {
    const todas = await carregarTodas();
    const colunas = sessoesDoLivro();
    const lim = areaLimite();
    const areas = areasExistentes();
    let pessoas = montarPessoas(lim ? todas.filter((p) => p.area === lim) : todas, colunas)
      .sort((a, b) => a.area - b.area || a.congregacao.localeCompare(b.congregacao) || a.nome.localeCompare(b.nome));
    const f = st.fLivro;

    c.innerHTML = `
      <div class="cab-secao">
        <div>
          <h2>Livro de chamada</h2>
          <p class="sub">Cada linha é uma pessoa e cada coluna é um estudo. A frequência conta a partir do primeiro estudo em que a pessoa apareceu.</p>
        </div>
        <div class="acoes">
          <button class="btn" type="button" id="l-atualizar">${icone("atualizar")} Atualizar</button>
          <button class="btn" type="button" id="l-exportar">${icone("baixar")} Exportar CSV</button>
          <button class="btn" type="button" data-imprimir>${icone("imprimir")} Imprimir</button>
        </div>
      </div>
      <h1 class="cab-imprimir">Livro de chamada · ${esc(cfg.NOME_ESTUDO)}${lim ? " · Área " + U.area2(lim) : ""}</h1>
      <div class="filtros nao-imprimir">
        <input class="entrada" type="search" id="lf-busca" placeholder="Buscar nome" value="${esc(f.busca)}" aria-label="Buscar nome">
        ${areas.length > 1 ? `<select class="entrada" id="lf-area" aria-label="Área"><option value="">Todas as áreas</option>${areas.map((a) => `<option value="${a}" ${String(a) === f.area ? "selected" : ""}>Área ${U.area2(a)}</option>`).join("")}</select>` : ""}
        <select class="entrada" id="lf-cong" aria-label="Congregação"></select>
        <select class="entrada" id="lf-funcao" aria-label="Função"><option value="">Todas as funções</option>${opcoesDe("funcao", true).map((o) => `<option ${o.valor === f.funcao ? "selected" : ""}>${esc(o.valor)}</option>`).join("")}</select>
        <select class="entrada" id="lf-mostrar" aria-label="Mostrar">
          <option value="todos" ${f.mostrar === "todos" ? "selected" : ""}>Todas as pessoas</option>
          <option value="faltou" ${f.mostrar === "faltou" ? "selected" : ""}>Faltaram no último estudo</option>
          <option value="baixa" ${f.mostrar === "baixa" ? "selected" : ""}>Frequência abaixo de 75%</option>
        </select>
        <select class="entrada" id="lf-periodo" aria-label="Período">
          ${["4", "8", "12", "todas"].map((p) => `<option value="${p}" ${f.periodo === p ? "selected" : ""}>${p === "todas" ? "Todos os estudos" : "Últimos " + p + " estudos"}</option>`).join("")}
        </select>
        <span class="contagem" id="l-contagem"></span>
      </div>
      <div class="livro-moldura" id="livro"></div>
      <div class="legenda-livro">
        <span><i class="mk mk-p">P</i> presente</span>
        <span><i class="mk mk-f">F</i> falta</span>
        <span><i class="mk mk-n">–</i> antes da primeira presença (não conta)</span>
      </div>`;

    const preencherCongs = () => {
      const sel = document.getElementById("lf-cong");
      const nomes = [...new Set(pessoas.filter((p) => !f.area || String(p.area) === f.area).map((p) => p.congregacao))].sort();
      if (!nomes.includes(f.congregacao)) f.congregacao = "";
      sel.innerHTML = `<option value="">Todas as congregações</option>` + nomes.map((n) => `<option ${n === f.congregacao ? "selected" : ""}>${esc(n)}</option>`).join("");
    };

    const filtradas = () => {
      const b = U.chave(f.busca);
      return pessoas.filter((p) =>
        (!f.area || String(p.area) === f.area) && (!f.congregacao || p.congregacao === f.congregacao) &&
        (!f.funcao || p.funcao === f.funcao) && (!b || p.k.includes(b)) &&
        (f.mostrar !== "faltou" || p.marcas[p.marcas.length - 1] === "F") &&
        (f.mostrar !== "baixa" || (p.freq !== null && p.freq < 0.75)));
    };

    const tabela = () => {
      const lista = filtradas();
      document.getElementById("l-contagem").textContent = `${lista.length} ${lista.length === 1 ? "pessoa" : "pessoas"}`;
      if (!colunas.length) { document.getElementById("livro").innerHTML = `<p class="vazio-tabela">Ainda não há estudos com chamada. Abra a primeira chamada na aba Sessões.</p>`; return; }
      if (!lista.length) { document.getElementById("livro").innerHTML = `<p class="vazio-tabela">Ninguém com estes filtros.</p>`; return; }
      let areaAtual = null;
      const corpo = lista.map((p) => {
        let grupo = "";
        if (p.area !== areaAtual) {
          areaAtual = p.area;
          grupo = `<tr class="grupo"><th colspan="${colunas.length + 2}">Área ${U.area2(p.area)}</th></tr>`;
        }
        const pct = p.freq === null ? null : Math.round(p.freq * 100);
        return grupo + `<tr>
          <th class="col-nome" scope="row"><b>${esc(p.nome)}</b><small>${esc(p.congregacao)} · ${esc(p.funcao)}${p.classe ? " · " + esc(p.classe) : ""}</small></th>
          ${p.marcas.map((m, i) => `<td class="marca-cel">${m === "P" ? `<i class="mk mk-p" aria-label="Presente em ${U.dataCurta(colunas[i].data)}">P</i>` : m === "F" ? `<i class="mk mk-f" aria-label="Falta em ${U.dataCurta(colunas[i].data)}">F</i>` : `<i class="mk mk-n" aria-hidden="true">–</i>`}</td>`).join("")}
          <td class="freq"><div class="freq-barra ${pct !== null && pct < 75 ? "baixa" : ""}"><span class="trilho"><i style="width:${pct || 0}%"></i></span><span class="num">${pct === null ? "" : pct + "%"}</span></div></td>
        </tr>`;
      }).join("");
      document.getElementById("livro").innerHTML = `<table class="livro">
        <thead><tr><th class="col-nome" scope="col">Pessoa</th>${colunas.map((s) => `<th scope="col" title="${esc(s.titulo)}">${U.dataColuna(s.data)}${s.status === "aberta" ? "<br><span class='selo aberta' style='margin-top:4px'>aberta</span>" : ""}</th>`).join("")}<th scope="col">Frequência</th></tr></thead>
        <tbody>${corpo}</tbody></table>`;
    };

    preencherCongs();
    tabela();
    document.getElementById("lf-busca").oninput = (e) => { f.busca = e.target.value; tabela(); };
    const la = document.getElementById("lf-area"); if (la) la.onchange = (e) => { f.area = e.target.value; preencherCongs(); tabela(); };
    document.getElementById("lf-cong").onchange = (e) => { f.congregacao = e.target.value; tabela(); };
    document.getElementById("lf-funcao").onchange = (e) => { f.funcao = e.target.value; tabela(); };
    document.getElementById("lf-mostrar").onchange = (e) => { f.mostrar = e.target.value; tabela(); };
    document.getElementById("lf-periodo").onchange = (e) => { f.periodo = e.target.value; desenhar(); };
    document.getElementById("l-atualizar").onclick = async () => { await carregarTodas(true); desenhar(); };
    document.getElementById("l-exportar").onclick = () => {
      const lista = filtradas();
      U.baixarCSV("livro-de-chamada.csv",
        ["Nome", "Área", "Congregação", "Função", "Classe", ...colunas.map((s) => U.dataCurta(s.data)), "Presenças", "Estudos considerados", "Frequência %"],
        lista.map((p) => [p.nome, U.area2(p.area), p.congregacao, p.funcao, p.classe || "", ...p.marcas.map((m) => (m === "N" ? "" : m)), p.feitas, p.esperadas, p.freq === null ? "" : Math.round(p.freq * 100)]));
    };
  }

  /* ───────────── aba: Comparativo ───────────── */
  async function abaComparativo(c) {
    const lim = areaLimite();
    let todas = await carregarTodas();
    if (lim) todas = todas.filter((p) => p.area === lim);
    const colunas = st.sessoes.filter((s) => s.status !== "rascunho").sort((a, b) => a.data.localeCompare(b.data));
    const porSessao = U.contar(todas, (p) => p.sessao_id);
    const areas = areasExistentes();
    const max = Math.max(1, ...colunas.map((s) => porSessao.get(s.id) || 0));
    const cel = new Map();
    todas.forEach((p) => { const k = p.area + "|" + p.sessao_id; cel.set(k, (cel.get(k) || 0) + 1); });
    const maxCel = Math.max(1, ...cel.values());
    const classe = (v) => (v ? "c" + Math.max(1, Math.ceil((v / maxCel) * 6)) : "c0");

    c.innerHTML = `
      <div class="cab-secao">
        <div><h2>Comparativo entre estudos</h2><p class="sub">Presenças de todos os estudos com chamada${lim ? ", só da Área " + U.area2(lim) : ""}.</p></div>
        <div class="acoes"><button class="btn" type="button" id="c-exportar">${icone("baixar")} Exportar CSV</button><button class="btn" type="button" data-imprimir>${icone("imprimir")} Imprimir</button></div>
      </div>
      ${colunas.length ? `
      <section class="painel">
        <h3>Presenças por estudo</h3>
        <p class="sub">Total de pessoas registradas em cada data.</p>
        <div class="rolagem">
          <div class="colunas">${colunas.map((s) => {
            const v = porSessao.get(s.id) || 0;
            return `<div class="coluna" tabindex="0" data-dica="<b>${U.dataCurta(s.data)}</b><br>${v} presenças${s.status === "aberta" ? " · chamada aberta" : ""}"><span class="val">${v}</span><span class="preench" style="height:${(v / max) * 82}%"></span></div>`;
          }).join("")}</div>
          <div class="rotulos-colunas">${colunas.map((s) => `<span>${U.dataColuna(s.data)}<br>${U.dataLocal(s.data).getFullYear()}</span>`).join("")}</div>
        </div>
      </section>
      <section class="painel">
        <h3>Presenças por área em cada estudo</h3>
        <p class="sub">Quanto mais escura a célula, mais presenças. Passe o mouse para ver os detalhes.</p>
        <div class="rolagem"><table class="calor">
          <thead><tr><th scope="col">Área</th>${colunas.map((s) => `<th scope="col">${U.dataColuna(s.data)}</th>`).join("")}<th scope="col">Média</th></tr></thead>
          <tbody>${areas.map((a) => {
            const vals = colunas.map((s) => cel.get(a + "|" + s.id) || 0);
            const media = vals.reduce((x, y) => x + y, 0) / (vals.length || 1);
            return `<tr><th scope="row">${U.area2(a)}</th>${vals.map((v, i) => `<td class="${classe(v)}" tabindex="0" data-dica="<b>Área ${U.area2(a)}</b> · ${U.dataCurta(colunas[i].data)}<br>${v} presenças">${v}</td>`).join("")}<td class="num" style="font-weight:400;color:var(--tinta-2)">${media.toFixed(1).replace(".", ",")}</td></tr>`;
          }).join("")}</tbody>
        </table></div>
        <div class="legenda-calor"><span>Menos</span>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<i style="background:var(${i ? "--r" + i : "--papel"})"></i>`).join("")}<span>Mais</span></div>
      </section>` : `<div class="painel vazio-tabela">Ainda não há estudos com chamada para comparar.</div>`}`;

    const b = document.getElementById("c-exportar");
    if (b) b.onclick = () => U.baixarCSV("comparativo-por-area.csv", ["Área", ...colunas.map((s) => U.dataCurta(s.data))],
      [...areas.map((a) => [U.area2(a), ...colunas.map((s) => cel.get(a + "|" + s.id) || 0)]), ["Total", ...colunas.map((s) => porSessao.get(s.id) || 0)]]);
  }

  /* ───────────── aba: Sessões ───────────── */
  async function abaSessoes(c) {
    const todas = await carregarTodas();
    const porSessao = U.contar(todas, (p) => p.sessao_id);
    c.innerHTML = `
      <div class="cab-secao">
        <div><h2>Sessões</h2><p class="sub">Cada estudo é uma sessão. Só uma chamada fica aberta por vez: abrir uma encerra a anterior.</p></div>
        <div class="acoes"><button class="btn btn-principal" type="button" id="nova">${icone("mais")} Nova sessão</button></div>
      </div>
      <section class="painel"><div class="rolagem"><table class="tabela">
        <thead><tr><th>Data</th><th>Estudo</th><th class="ocultar-p">Local</th><th>Situação</th><th>Presenças</th><th></th></tr></thead>
        <tbody>${st.sessoes.length ? st.sessoes.map((s) => `
          <tr>
            <td class="num">${U.dataCurta(s.data)}</td>
            <td><b>${esc(s.titulo)}</b></td>
            <td class="ocultar-p">${esc(s.local || "")}</td>
            <td><span class="selo ${s.status}">${s.status === "aberta" ? "Chamada aberta" : s.status === "encerrada" ? "Encerrada" : "Rascunho"}</span></td>
            <td class="num">${porSessao.get(s.id) || 0}</td>
            <td class="acoes-linha">
              ${s.status === "aberta" ? `<button class="btn btn-texto btn-p" data-status="encerrada" data-id="${s.id}">Encerrar</button>` : `<button class="btn btn-texto btn-p" data-status="aberta" data-id="${s.id}">${s.status === "encerrada" ? "Reabrir" : "Abrir chamada"}</button>`}
              <button class="btn btn-texto btn-p" data-ver="${s.id}">Relatório</button>
              <button class="btn btn-texto btn-p" data-editar="${s.id}">Editar</button>
              <button class="btn btn-texto btn-p btn-perigo" data-excluir="${s.id}">Excluir</button>
            </td>
          </tr>`).join("") : `<tr><td colspan="6" class="vazio-tabela">Nenhuma sessão ainda. Crie a primeira pelo botão “Nova sessão”.</td></tr>`}</tbody>
      </table></div></section>`;

    document.getElementById("nova").onclick = () => janelaSessao();
    c.querySelector("tbody").addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const id = b.dataset.id || b.dataset.ver || b.dataset.editar || b.dataset.excluir;
      const s = st.sessoes.find((x) => x.id === id);
      try {
        if (b.dataset.status) {
          if (b.dataset.status === "encerrada" && !confirm("Encerrar a chamada? O formulário deixa de aceitar registros.")) return;
          await D.mudarStatus(id, b.dataset.status);
          st.sessoes = await D.sessoes();
          avisar(b.dataset.status === "aberta" ? "Chamada aberta." : "Chamada encerrada.");
          desenhar();
        } else if (b.dataset.ver) { st.sessaoId = id; irPara("sessao"); }
        else if (b.dataset.editar) janelaSessao(s);
        else if (b.dataset.excluir) {
          const n = porSessao.get(id) || 0;
          if (!confirm(`Excluir a sessão de ${U.dataCurta(s.data)}${n ? ` e as ${n} presenças registradas nela` : ""}? Não dá para desfazer.`)) return;
          await D.excluirSessao(id);
          st.sessoes = await D.sessoes();
          if (st.sessaoId === id) st.sessaoId = (st.sessoes[0] || {}).id || null;
          invalidar();
          avisar("Sessão excluída.");
          desenhar();
        }
      } catch (err) { avisar(Chamada.traduzirErro(err), true); }
    });
  }

  function janelaSessao(s) {
    abrirJanela(`
      <h2>${s ? "Editar sessão" : "Nova sessão"}</h2>
      <label class="campo"><span>Nome do estudo</span><input class="entrada" name="titulo" required maxlength="120" value="${esc(s ? s.titulo : cfg.NOME_ESTUDO)}"></label>
      <div class="duas">
        <label class="campo"><span>Data</span><input class="entrada" type="date" name="data" required value="${s ? s.data : U.hojeISO()}"></label>
        <label class="campo"><span>Local <small>(opcional)</small></span><input class="entrada" name="local" maxlength="120" value="${esc(s ? s.local || "" : "")}"></label>
      </div>
      ${s ? "" : `<p class="ajuda">A sessão nasce como rascunho. O formulário só aceita registros depois que você abrir a chamada.</p>`}
      <div class="rodape-janela"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn btn-principal" type="submit">${s ? "Salvar" : "Criar sessão"}</button></div>`,
      async (f) => {
        if (!f.titulo.value.trim() || !f.data.value) throw new Error("Informe o nome e a data do estudo.");
        const salva = await D.salvarSessao({ id: s && s.id, titulo: f.titulo.value.trim(), data: f.data.value, local: f.local.value.trim() });
        st.sessoes = await D.sessoes();
        if (!s) st.sessaoId = salva.id;
        avisar(s ? "Sessão salva." : "Sessão criada.");
        desenhar();
      },
      (f) => f.titulo.focus());
  }

  /* ───────────── aba: Cadastros ───────────── */
  function abaCadastros(c) {
    const areas = [...new Set(st.opcoes.filter((o) => o.grupo === "congregacao").map((o) => o.area))].sort((a, b) => a - b);
    const g = st.cadGrupo;
    const ehArea = g.startsWith("area-");
    const area = ehArea ? Number(g.slice(5)) : null;
    const grupo = ehArea ? "congregacao" : g;
    const itens = st.opcoes.filter((o) => o.grupo === grupo && (!ehArea || o.area === area)).sort((a, b) => a.ordem - b.ordem || a.valor.localeCompare(b.valor));
    const conta = (gr, ar) => st.opcoes.filter((o) => o.grupo === gr && o.ativo && (ar == null || o.area === ar)).length;
    const titulo = ehArea ? `Congregações da Área ${U.area2(area)}` : GRUPOS[g];

    c.innerHTML = `
      <div class="cab-secao">
        <div><h2>Cadastros</h2><p class="sub">As opções que aparecem no formulário. Itens desativados somem do formulário, mas continuam nos registros antigos.</p></div>
      </div>
      <div class="cadastro-grupos">
        <nav class="lista-grupos" aria-label="Grupos de cadastro">
          ${areas.map((a) => `<button type="button" data-g="area-${a}" aria-current="${g === "area-" + a}"><span>Área ${U.area2(a)}</span><span class="num">${conta("congregacao", a)}</span></button>`).join("")}
          <button type="button" data-nova-area><span>+ Nova área</span></button>
          <hr>
          ${Object.keys(GRUPOS).map((k) => `<button type="button" data-g="${k}" aria-current="${g === k}"><span>${GRUPOS[k]}</span><span class="num">${conta(k)}</span></button>`).join("")}
        </nav>
        <section class="painel">
          <div class="cab-secao" style="margin-bottom:12px"><h3>${titulo}</h3><button class="btn btn-principal btn-p" type="button" id="add">${icone("mais")} Adicionar</button></div>
          <table class="tabela">
            <thead><tr><th>Ordem</th><th>Nome</th>${grupo === "funcao" ? "<th>Pede classe</th>" : ""}<th></th></tr></thead>
            <tbody>${itens.length ? itens.map((o) => `
              <tr class="${o.ativo ? "" : "inativo"}">
                <td class="num">${o.ordem}</td>
                <td>${esc(o.valor)}</td>
                ${grupo === "funcao" ? `<td>${o.pede_classe ? "Sim" : "Não"}</td>` : ""}
                <td class="acoes-linha"><button class="btn btn-texto btn-p" data-editar="${o.id}">Editar</button><button class="btn btn-texto btn-p" data-alternar="${o.id}">${o.ativo ? "Desativar" : "Ativar"}</button></td>
              </tr>`).join("") : `<tr><td colspan="4" class="vazio-tabela">Nenhum item. Use “Adicionar”.</td></tr>`}</tbody>
          </table>
        </section>
      </div>`;

    c.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => { st.cadGrupo = b.dataset.g; abaCadastros(c); }));
    c.querySelector("[data-nova-area]").onclick = () => {
      const prox = (areas[areas.length - 1] || 0) + 1;
      janelaOpcao({ grupo: "congregacao", area: prox, ordem: 1, ativo: true }, `Primeira congregação da Área ${U.area2(prox)}`, c);
    };
    document.getElementById("add").onclick = () => janelaOpcao({ grupo, area, ordem: (itens[itens.length - 1] || { ordem: 0 }).ordem + 1, ativo: true }, "Adicionar em " + titulo, c);
    c.querySelector("tbody").addEventListener("click", async (e) => {
      const ed = e.target.closest("[data-editar]"), al = e.target.closest("[data-alternar]");
      if (ed) janelaOpcao(st.opcoes.find((o) => String(o.id) === ed.dataset.editar), "Editar item", c);
      if (al) {
        const o = st.opcoes.find((x) => String(x.id) === al.dataset.alternar);
        try { await D.salvarOpcao({ ...o, ativo: !o.ativo }); st.opcoes = await D.catalogo({ todos: true }); abaCadastros(c); }
        catch (err) { avisar(Chamada.traduzirErro(err), true); }
      }
    });
  }

  function janelaOpcao(o, titulo, c) {
    abrirJanela(`
      <h2>${esc(titulo)}</h2>
      <label class="campo"><span>Nome</span><input class="entrada" name="valor" required maxlength="80" value="${esc(o.valor || "")}">${o.id ? "<small>Mudar o nome não altera os registros antigos, que guardam o nome da época.</small>" : ""}</label>
      <label class="campo"><span>Ordem no formulário</span><input class="entrada" type="number" name="ordem" min="0" value="${o.ordem || 0}" style="max-width:140px"></label>
      ${o.grupo === "funcao" ? `<label class="linha-lembrar"><input type="checkbox" name="pede_classe" ${o.pede_classe ? "checked" : ""}> Quem escolhe esta função informa a classe em que leciona</label>` : ""}
      <div class="rodape-janela"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn btn-principal" type="submit">Salvar</button></div>`,
      async (f) => {
        if (!f.valor.value.trim()) throw new Error("Informe o nome.");
        await D.salvarOpcao({ ...o, valor: f.valor.value, ordem: Number(f.ordem.value) || 0, pede_classe: f.pede_classe ? f.pede_classe.checked : false });
        st.opcoes = await D.catalogo({ todos: true });
        if (o.grupo === "congregacao") st.cadGrupo = "area-" + o.area;
        avisar("Cadastro salvo.");
        abaCadastros(c);
      },
      (f) => f.valor.focus());
  }

  /* ───────────── aba: Usuários ───────────── */
  async function abaUsuarios(c) {
    const perfis = (await D.perfis()).sort((a, b) => (a.papel === "pendente" ? -1 : 0) - (b.papel === "pendente" ? -1 : 0) || String(a.nome).localeCompare(String(b.nome)));
    const pend = perfis.filter((p) => p.papel === "pendente").length;
    c.innerHTML = `
      <div class="cab-secao">
        <div><h2>Usuários</h2><p class="sub">${pend ? `${pend} ${pend === 1 ? "pedido aguarda" : "pedidos aguardam"} liberação.` : "Nenhum pedido aguardando liberação."} Para dar acesso a alguém, peça que a pessoa abra este painel e clique em “Pedir acesso”. Depois defina o papel aqui.</p></div>
        <div class="acoes"><button class="btn" type="button" id="copiar-painel">${icone("copiar")} Copiar link do painel</button></div>
      </div>
      <section class="painel"><div class="rolagem"><table class="tabela">
        <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Área</th><th class="ocultar-p">Desde</th><th></th></tr></thead>
        <tbody>${perfis.map((p) => `
          <tr>
            <td><b>${esc(p.nome || "")}</b>${p.id === eu.perfil.id ? " <span class='ajuda'>(você)</span>" : ""}</td>
            <td>${esc(p.email || "")}</td>
            <td><span class="selo ${p.papel}">${PAPEIS[p.papel] || p.papel}</span></td>
            <td class="num">${p.papel === "leitor" ? (p.area ? U.area2(p.area) : "Todas") : p.papel === "pendente" ? "" : "Todas"}</td>
            <td class="num ocultar-p">${p.criado_em ? U.dataCurta(p.criado_em) : ""}</td>
            <td class="acoes-linha">${p.id === eu.perfil.id ? "" : `<button class="btn ${p.papel === "pendente" ? "btn-principal" : "btn-texto"} btn-p" data-editar="${p.id}">${p.papel === "pendente" ? "Liberar" : "Alterar"}</button><button class="btn btn-texto btn-p btn-perigo" data-remover="${p.id}">${p.papel === "pendente" ? "Recusar" : "Remover"}</button>`}</td>
          </tr>`).join("")}</tbody>
      </table></div></section>
      <section class="painel">
        <h3>O que cada papel pode fazer</h3>
        <table class="tabela"><tbody>${Object.keys(PAPEIS).map((k) => `<tr><td style="width:200px"><span class="selo ${k}">${PAPEIS[k]}</span></td><td>${DESCR_PAPEIS[k]}</td></tr>`).join("")}</tbody></table>
      </section>`;

    document.getElementById("copiar-painel").onclick = async () => { await navigator.clipboard.writeText(location.href.split("#")[0]); avisar("Link do painel copiado."); };
    c.querySelector("tbody").addEventListener("click", async (e) => {
      const rm = e.target.closest("[data-remover]");
      if (rm) {
        const alvo = perfis.find((x) => x.id === rm.dataset.remover);
        const quem = alvo.nome || alvo.email;
        if (!confirm(alvo.papel === "pendente"
          ? `Recusar o pedido de acesso de ${quem}? A conta é apagada.`
          : `Remover o acesso de ${quem}? A conta é apagada e a pessoa não entra mais no painel.`)) return;
        try { await D.excluirUsuario(alvo.id); avisar(alvo.papel === "pendente" ? "Pedido recusado." : "Acesso removido."); desenhar(); }
        catch (err) { avisar(Chamada.traduzirErro(err), true); }
        return;
      }
      const b = e.target.closest("[data-editar]");
      if (!b) return;
      const p = perfis.find((x) => x.id === b.dataset.editar);
      const areas = [...new Set(st.opcoes.filter((o) => o.grupo === "congregacao").map((o) => o.area))].sort((a, b2) => a - b2);
      abrirJanela(`
        <h2>Acesso de ${esc(p.nome || p.email)}</h2>
        <p class="ajuda">${esc(p.email || "")}</p>
        <label class="campo"><span>Nome</span><input class="entrada" name="nome" value="${esc(p.nome || "")}"></label>
        <fieldset class="bloco" style="border:0;padding:0;margin:0">
          <legend class="rotulo" style="margin-bottom:8px">Papel</legend>
          ${Object.keys(PAPEIS).map((k) => `<label class="opcao" style="margin-bottom:6px"><input type="radio" name="papel" value="${k}" ${p.papel === k ? "checked" : ""}><span><b>${PAPEIS[k]}</b>&nbsp;— ${DESCR_PAPEIS[k]}</span></label>`).join("")}
        </fieldset>
        <label class="campo" data-area><span>Limitar à área</span><select class="entrada" name="area"><option value="">Todas as áreas</option>${areas.map((a) => `<option value="${a}" ${Number(p.area) === a ? "selected" : ""}>Área ${U.area2(a)}</option>`).join("")}</select><small>Útil para dirigentes de área: verão só os dados da própria área.</small></label>
        <div class="rodape-janela"><button class="btn" type="button" data-fechar>Cancelar</button><button class="btn btn-principal" type="submit">Salvar acesso</button></div>`,
        async (f) => {
          const papelNovo = f.querySelector("[name=papel]:checked").value;
          await D.salvarPerfil({ id: p.id, nome: f.nome.value.trim(), papel: papelNovo, area: papelNovo === "leitor" && f.area.value ? Number(f.area.value) : null });
          avisar("Acesso salvo.");
          desenhar();
        },
        (f) => {
          const atualizar = () => { f.querySelector("[data-area]").hidden = f.querySelector("[name=papel]:checked").value !== "leitor"; };
          f.querySelectorAll("[name=papel]").forEach((r) => r.addEventListener("change", atualizar));
          atualizar();
        });
    });
  }

  /* ───────────── início ───────────── */
  async function iniciar() {
    if (D.modo === "demo") {
      document.getElementById("faixa-demo").hidden = false;
      document.getElementById("reiniciar-demo").onclick = () => {
        if (!confirm("Apagar o que foi feito na demonstração e voltar aos dados de exemplo?")) return;
        D.reiniciarDemo(); location.reload();
      };
    }
    D.aoMudarAuth((evento) => { if (evento === "PASSWORD_RECOVERY") janelaNovaSenha(); });
    window.addEventListener("hashchange", () => {
      const aba = location.hash.replace("#", "");
      if (eu && aba !== st.aba && document.querySelector(`[data-aba="${aba}"]`)) irPara(aba);
    });
    try { eu = await D.usuarioAtual(); }
    catch (err) { eu = null; }
    if (eu) iniciarPainel(); else telaLogin("entrar");
  }

  iniciar();
})();
