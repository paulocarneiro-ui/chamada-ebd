/* Página pública: registrar presença na chamada aberta. */
(function () {
  const U = Chamada.util;
  const D = Chamada.dados;
  const cfg = Chamada.CONFIG;
  const app = document.getElementById("app");
  const CHAVE_LEMBRAR = "chamada-ebd-meus-dados";

  let sessao = null;
  let cat = { congregacao: [], funcao: [], classe: [], funcao_ecl: [] };
  let escolha = { area: null, congregacao: null, funcao: null, classe: null, funcao_ecl: null, nome: "" };

  if (D.modo === "demo") document.getElementById("faixa-demo").hidden = false;
  document.addEventListener("click", (e) => { if (e.target.closest("[data-recarregar]")) location.reload(); });

  function avisar(texto, erro) {
    const caixa = document.getElementById("avisos");
    const el = document.createElement("div");
    el.className = "aviso" + (erro ? " erro" : "");
    el.textContent = texto;
    caixa.appendChild(el);
    setTimeout(() => el.remove(), 5000);
  }

  function cabecalho(aberta) {
    const d = sessao ? U.dataExtensa(sessao.data) : null;
    return `
      <header class="cabeca-folha">
        <span class="olho">${U.esc(cfg.NOME_ORGANIZACAO)}</span>
        <h1>${U.esc(sessao ? sessao.titulo : cfg.NOME_ESTUDO)}</h1>
        ${d ? `<div class="data-grande"><span class="display">${d.dia} ${d.num} ${d.mes}</span><span class="num">${d.ano}${sessao.local ? " · " + U.esc(sessao.local) : ""}</span></div>` : ""}
        <span class="estado ${aberta ? "" : "fechado"}">${aberta ? "Chamada aberta" : "Chamada fechada"}</span>
      </header>`;
  }

  function rodape() {
    return `<footer class="rodape-registro"><span>Dúvidas? Fale com a secretaria da sua área.</span><a href="admin.html">Área da secretaria</a></footer>`;
  }

  function opcao(nome, valor, texto, marcado) {
    return `<label class="opcao"><input type="radio" name="${nome}" value="${U.esc(valor)}" ${marcado ? "checked" : ""}><span>${U.esc(texto)}</span></label>`;
  }

  function areas() {
    const nums = [...new Set(cat.congregacao.map((c) => c.area))].sort((a, b) => a - b);
    return nums;
  }

  function telaFechada() {
    app.innerHTML = cabecalho(false) + `
      <section class="vazio-registro">
        <h2>Nenhuma chamada aberta agora</h2>
        <p>A chamada é aberta pela secretaria no dia do estudo. Se o estudo já começou, peça para a secretaria abrir a chamada e atualize esta página.</p>
        <p><button class="btn" type="button" data-recarregar>Atualizar página</button></p>
      </section>` + rodape();
  }

  function telaFormulario() {
    const funcao = cat.funcao.find((f) => f.valor === escolha.funcao);
    const pedeClasse = !!(funcao && funcao.pede_classe);
    const lembrar = localStorage.getItem(CHAVE_LEMBRAR) !== null || localStorage.getItem(CHAVE_LEMBRAR + "-off") === null;

    app.innerHTML = cabecalho(true) + `
      <form class="form-registro" id="form" novalidate>
        <fieldset class="bloco" id="b-area">
          <legend>Área</legend>
          <div class="grade-areas">${areas().map((a) => opcao("area", a, U.area2(a), escolha.area === a)).join("")}</div>
        </fieldset>

        <fieldset class="bloco" id="b-congregacao" ${escolha.area ? "" : "hidden"}>
          <legend>Congregação</legend>
          <div class="lista-opcoes" id="lista-congregacoes"></div>
        </fieldset>

        <fieldset class="bloco" id="b-funcao" ${escolha.congregacao ? "" : "hidden"}>
          <legend>Função na EBD</legend>
          <div class="lista-opcoes">${cat.funcao.map((f) => opcao("funcao", f.valor, f.valor, escolha.funcao === f.valor)).join("")}</div>
        </fieldset>

        <fieldset class="bloco" id="b-classe" ${escolha.funcao && pedeClasse ? "" : "hidden"}>
          <legend>Classe em que leciona</legend>
          <div class="lista-opcoes estreita">${cat.classe.map((c) => opcao("classe", c.valor, c.valor, escolha.classe === c.valor)).join("")}</div>
        </fieldset>

        <fieldset class="bloco" id="b-ecl" ${podeMostrarEcl() ? "" : "hidden"}>
          <legend>Função eclesiástica</legend>
          <div class="lista-opcoes estreita">${cat.funcao_ecl.map((c) => opcao("funcao_ecl", c.valor, c.valor, escolha.funcao_ecl === c.valor)).join("")}</div>
        </fieldset>

        <div class="bloco" id="b-nome" ${escolha.funcao_ecl && podeMostrarEcl() ? "" : "hidden"}>
          <label class="campo">
            <span>Nome completo</span>
            <input class="entrada" id="nome" name="nome" autocomplete="name" maxlength="120" value="${U.esc(escolha.nome)}" placeholder="Como está no seu cadastro da igreja">
            <small>Só letras, sem números ou símbolos.</small>
          </label>
          <label class="linha-lembrar"><input type="checkbox" id="lembrar" ${lembrar ? "checked" : ""}> Lembrar meus dados neste aparelho</label>
          <div id="erro-envio" class="erro-envio" role="alert" hidden></div>
          <button class="btn btn-principal btn-registrar" type="submit" id="enviar">Registrar presença</button>
        </div>
      </form>` + rodape();

    preencherCongregacoes();
    const form = document.getElementById("form");
    form.addEventListener("change", aoMudar);
    form.addEventListener("submit", enviar);
  }

  function podeMostrarEcl() {
    const f = cat.funcao.find((x) => x.valor === escolha.funcao);
    if (!f) return false;
    return f.pede_classe ? !!escolha.classe : true;
  }

  function preencherCongregacoes() {
    const lista = document.getElementById("lista-congregacoes");
    if (!lista) return;
    const daArea = cat.congregacao.filter((c) => c.area === escolha.area);
    lista.innerHTML = daArea.map((c) => opcao("congregacao", c.valor, c.valor, escolha.congregacao === c.valor)).join("");
  }

  function mostrar(id, sim) {
    const el = document.getElementById(id);
    if (!el) return;
    const estava = !el.hidden;
    el.hidden = !sim;
    if (sim && !estava) {
      // leva o próximo passo para a vista no celular
      requestAnimationFrame(() => el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" }));
    }
  }

  function aoMudar(e) {
    const t = e.target;
    if (t.name === "area") {
      escolha.area = Number(t.value);
      escolha.congregacao = null;
      preencherCongregacoes();
    } else if (t.name === "congregacao") escolha.congregacao = t.value;
    else if (t.name === "funcao") {
      escolha.funcao = t.value;
      const f = cat.funcao.find((x) => x.valor === t.value);
      if (!f || !f.pede_classe) escolha.classe = null;
    } else if (t.name === "classe") escolha.classe = t.value;
    else if (t.name === "funcao_ecl") escolha.funcao_ecl = t.value;
    else return;

    const f = cat.funcao.find((x) => x.valor === escolha.funcao);
    mostrar("b-congregacao", !!escolha.area);
    mostrar("b-funcao", !!escolha.congregacao);
    mostrar("b-classe", !!(escolha.congregacao && f && f.pede_classe));
    mostrar("b-ecl", !!escolha.congregacao && podeMostrarEcl());
    mostrar("b-nome", !!escolha.congregacao && podeMostrarEcl() && !!escolha.funcao_ecl);
    if (!document.getElementById("b-nome").hidden && t.name === "funcao_ecl" && !escolha.nome) {
      setTimeout(() => document.getElementById("nome").focus({ preventScroll: true }), 250);
    }
  }

  async function enviar(e) {
    e.preventDefault();
    const erro = document.getElementById("erro-envio");
    const botao = document.getElementById("enviar");
    escolha.nome = U.limparNome(document.getElementById("nome").value);
    erro.hidden = true;

    let falta = null;
    if (!escolha.congregacao) falta = "Escolha a congregação.";
    else if (!escolha.funcao) falta = "Escolha a função na EBD.";
    else if (!podeMostrarEcl()) falta = "Escolha a classe em que leciona.";
    else if (!escolha.funcao_ecl) falta = "Escolha a função eclesiástica.";
    else falta = U.problemaNoNome(escolha.nome);
    if (falta) {
      erro.textContent = falta; erro.hidden = false;
      if (/nome/.test(falta)) document.getElementById("nome").focus();
      return;
    }

    if (document.getElementById("lembrar").checked) {
      localStorage.setItem(CHAVE_LEMBRAR, JSON.stringify(escolha));
      localStorage.removeItem(CHAVE_LEMBRAR + "-off");
    } else {
      localStorage.removeItem(CHAVE_LEMBRAR);
      localStorage.setItem(CHAVE_LEMBRAR + "-off", "1");
    }

    botao.disabled = true;
    botao.textContent = "Registrando…";
    try {
      const r = await D.registrar(escolha);
      if (r.status === "sem_sessao") { sessao = null; telaFechada(); avisar("A chamada foi encerrada antes do envio.", true); return; }
      if (r.status === "aguarde") {
        erro.textContent = "Muitos registros seguidos vindos desta mesma rede. Aguarde um minuto e toque em “Registrar presença” de novo.";
        erro.hidden = false; botao.disabled = false; botao.textContent = "Registrar presença";
        return;
      }
      telaResultado(r);
    } catch (err) {
      erro.textContent = Chamada.traduzirErro(err);
      erro.hidden = false;
      botao.disabled = false;
      botao.textContent = "Registrar presença";
    }
  }

  function telaResultado(r) {
    const dup = r.status === "duplicado";
    app.innerHTML = cabecalho(true) + `
      <section class="resultado ${dup ? "duplicado" : ""}">
        <div class="carimbo bater" aria-hidden="true">
          <b>${dup ? "Já consta" : "Presente"}</b>
          <i>${U.dataCurta(r.data || sessao.data)}</i>
        </div>
        <div>
          <p class="nome-registrado">${U.esc(r.nome)}</p>
          <p class="detalhe">${U.esc(escolha.congregacao)} · Área ${U.area2(escolha.area)}</p>
        </div>
        <p class="detalhe" role="status">${dup
          ? "Sua presença neste estudo já estava registrada. Não é preciso enviar de novo."
          : "Presença registrada. Pode fechar esta página."}</p>
        <button class="btn" type="button" id="outra">Registrar outra pessoa</button>
      </section>` + rodape();
    window.scrollTo(0, 0);
    document.getElementById("outra").addEventListener("click", () => {
      // mantém área e congregação: quem registra vários costuma ser da mesma congregação
      escolha = { area: escolha.area, congregacao: escolha.congregacao, funcao: null, classe: null, funcao_ecl: null, nome: "" };
      telaFormulario();
      window.scrollTo(0, 0);
    });
    document.getElementById("outra").focus({ preventScroll: true });
  }

  async function iniciar() {
    try {
      const [s, opcoes] = await Promise.all([D.sessaoAberta(), D.catalogo()]);
      sessao = s;
      opcoes.forEach((o) => { if (cat[o.grupo]) cat[o.grupo].push(o); });
      Object.values(cat).forEach((l) => l.sort((a, b) => (a.area || 0) - (b.area || 0) || a.ordem - b.ordem));
      if (!sessao) return telaFechada();
      try {
        const salvo = JSON.parse(localStorage.getItem(CHAVE_LEMBRAR));
        if (salvo && salvo.area) {
          // só reaproveita o que ainda existe nos cadastros
          const okCong = cat.congregacao.some((c) => c.area === salvo.area && c.valor === salvo.congregacao);
          const okFun = cat.funcao.some((c) => c.valor === salvo.funcao);
          escolha = {
            area: salvo.area,
            congregacao: okCong ? salvo.congregacao : null,
            funcao: okCong && okFun ? salvo.funcao : null,
            classe: cat.classe.some((c) => c.valor === salvo.classe) ? salvo.classe : null,
            funcao_ecl: cat.funcao_ecl.some((c) => c.valor === salvo.funcao_ecl) ? salvo.funcao_ecl : null,
            nome: salvo.nome || ""
          };
        }
      } catch (e) { /* sem dados salvos */ }
      telaFormulario();
    } catch (err) {
      app.innerHTML = cabecalho(false) + `<section class="vazio-registro"><h2>Não foi possível abrir a chamada</h2><p>${U.esc(Chamada.traduzirErro(err))}</p><p><button class="btn" data-recarregar>Tentar de novo</button></p></section>`;
    }
  }

  iniciar();
})();
