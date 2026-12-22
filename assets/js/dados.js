/* Acesso aos dados. Duas implementações com as mesmas funções:
   - Supabase (produção): banco Postgres com login e regras de acesso por papel.
   - Demonstração: tudo no localStorage deste navegador, com dados de exemplo.
   As telas só conversam com Chamada.dados e não sabem qual das duas está ativa. */
window.Chamada = window.Chamada || {};

(function () {
  const U = Chamada.util;
  const cfg = Chamada.CONFIG || {};
  const usarSupabase = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);

  function traduzir(err) {
    const m = (err && (err.message || err.error_description || err.msg)) || String(err);
    if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
    if (/Email not confirmed/i.test(m)) return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
    if (/User already registered/i.test(m)) return "Já existe um acesso com este e-mail. Use “Esqueci minha senha” se precisar.";
    if (/Password should|weak_password|weak password/i.test(m)) return "Senha fraca: use pelo menos 8 caracteres, com letra minúscula, letra maiúscula e número.";
    if (/captcha/i.test(m)) return "Confirme a verificação de segurança e tente de novo.";
    if (/banned/i.test(m)) return "Este acesso está bloqueado no momento. Fale com a administração.";
    if (/rate limit|too many|over_request|429/i.test(m)) return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
    if (/sessoes_uma_aberta/i.test(m)) return "Já existe outra chamada aberta. Encerre-a antes de abrir esta.";
    if (/duplicate key|23505/i.test(m)) return "Este registro já existe.";
    if (/row-level security|permission denied|42501/i.test(m)) return "Seu acesso não permite esta ação.";
    if (/Failed to fetch|NetworkError/i.test(m)) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
    return m;
  }

  /* ───────────────────────── Supabase ───────────────────────── */
  function criarSupabase() {
    // A sessão fica no sessionStorage: fechar a aba ou o navegador encerra o login.
    // Assim ninguém encontra um login esquecido num computador compartilhado.
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const comCaptcha = (captcha, extra) => (captcha ? { ...(extra || {}), captchaToken: captcha } : extra);
    const ok = (r) => { if (r.error) throw new Error(traduzir(r.error)); return r.data; };

    async function todasAsLinhas(montar) {
      const passo = 1000;
      let de = 0, todas = [];
      for (;;) {
        const lote = ok(await montar().range(de, de + passo - 1));
        todas = todas.concat(lote);
        if (lote.length < passo) return todas;
        de += passo;
      }
    }

    return {
      modo: "supabase",

      async sessaoAberta() {
        return ok(await sb.from("sessoes").select("id,titulo,data,local").eq("status", "aberta").maybeSingle());
      },
      async catalogo({ todos = false } = {}) {
        let q = sb.from("opcoes").select("*").order("grupo").order("area", { nullsFirst: true }).order("ordem").order("valor");
        if (!todos) q = q.eq("ativo", true);
        return ok(await q);
      },
      async registrar(p) {
        const r = await sb.rpc("registrar_presenca", {
          p_area: p.area, p_congregacao: p.congregacao, p_funcao: p.funcao,
          p_classe: p.classe || null, p_funcao_ecl: p.funcao_ecl, p_nome: p.nome
        });
        return ok(r);
      },

      async usuarioAtual() {
        const { data } = await sb.auth.getSession();
        const user = data && data.session && data.session.user;
        if (!user) return null;
        const perfil = ok(await sb.from("perfis").select("*").eq("id", user.id).maybeSingle());
        return { user, perfil: perfil || { id: user.id, email: user.email, papel: "pendente" } };
      },
      async entrar(email, senha, captcha) {
        ok(await sb.auth.signInWithPassword({ email, password: senha, options: comCaptcha(captcha) }));
        return this.usuarioAtual();
      },
      async sair() { await sb.auth.signOut(); },
      async pedirAcesso(nome, email, senha, captcha) {
        const r = ok(await sb.auth.signUp({
          email, password: senha,
          options: comCaptcha(captcha, { data: { nome }, emailRedirectTo: location.href.split("#")[0] })
        }));
        return { precisaConfirmar: !r.session };
      },
      async recuperarSenha(email, captcha) {
        ok(await sb.auth.resetPasswordForEmail(email, comCaptcha(captcha, { redirectTo: location.href.split("#")[0] })));
      },
      async definirSenha(nova) { ok(await sb.auth.updateUser({ password: nova })); },
      aoMudarAuth(cb) { sb.auth.onAuthStateChange((evento) => cb(evento)); },

      async sessoes() {
        return ok(await sb.from("sessoes").select("*").order("data", { ascending: false }));
      },
      async salvarSessao(s) {
        const dados = { titulo: s.titulo, data: s.data, local: s.local || null };
        if (s.id) return ok(await sb.from("sessoes").update(dados).eq("id", s.id).select().single());
        return ok(await sb.from("sessoes").insert({ ...dados, status: "rascunho" }).select().single());
      },
      async excluirSessao(id) { ok(await sb.from("sessoes").delete().eq("id", id)); },
      async mudarStatus(id, status) {
        if (status === "aberta") ok(await sb.from("sessoes").update({ status: "encerrada" }).eq("status", "aberta").neq("id", id));
        return ok(await sb.from("sessoes").update({ status }).eq("id", id).select().single());
      },

      async presencas({ sessaoId } = {}) {
        return todasAsLinhas(() => {
          let q = sb.from("presencas").select("*").order("registrado_em");
          if (sessaoId) q = q.eq("sessao_id", sessaoId);
          return q;
        });
      },
      async salvarPresenca(p) {
        const dados = {
          sessao_id: p.sessao_id, area: p.area, congregacao: p.congregacao, funcao: p.funcao,
          classe: p.classe || null, funcao_ecl: p.funcao_ecl, nome: U.limparNome(p.nome)
        };
        if (p.id) return ok(await sb.from("presencas").update(dados).eq("id", p.id).select().single());
        return ok(await sb.from("presencas").insert({ ...dados, origem: "secretaria" }).select().single());
      },
      async excluirPresenca(id) { ok(await sb.from("presencas").delete().eq("id", id)); },
      async importarPresencas(lista) {
        let inseridos = 0;
        for (let i = 0; i < lista.length; i += 500) {
          const lote = lista.slice(i, i + 500).map((p) => ({ ...p, origem: "importacao" }));
          const r = ok(await sb.from("presencas")
            .upsert(lote, { onConflict: "sessao_id,nome_chave,congregacao", ignoreDuplicates: true })
            .select("id"));
          inseridos += r.length;
        }
        return { inseridos, ignorados: lista.length - inseridos };
      },

      async salvarOpcao(o) {
        const dados = { grupo: o.grupo, valor: o.valor.trim(), area: o.area || null, ordem: o.ordem || 0, ativo: o.ativo !== false, pede_classe: !!o.pede_classe };
        if (o.id) return ok(await sb.from("opcoes").update(dados).eq("id", o.id).select().single());
        return ok(await sb.from("opcoes").insert(dados).select().single());
      },

      async perfis() { return ok(await sb.from("perfis").select("*").order("criado_em")); },
      async salvarPerfil(p) {
        return ok(await sb.from("perfis").update({ papel: p.papel, area: p.area || null, nome: p.nome }).eq("id", p.id).select().single());
      },
      async excluirUsuario(id) { ok(await sb.rpc("excluir_usuario", { p_id: id })); }
    };
  }

  /* ─────────────────────── Demonstração ─────────────────────── */
  function criarDemo() {
    const CHAVE = "chamada-ebd-demo-v1";
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now());
    const espera = (v) => new Promise((r) => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 60));

    function carregar() {
      try {
        const salvo = JSON.parse(localStorage.getItem(CHAVE));
        if (salvo && salvo.opcoes) return salvo;
      } catch (e) { /* recomeça */ }
      const novo = semear();
      localStorage.setItem(CHAVE, JSON.stringify(novo));
      return novo;
    }
    function gravar() { localStorage.setItem(CHAVE, JSON.stringify(db)); }
    let db = carregar();

    function semear() {
      // números pseudoaleatórios com semente fixa: os dados de exemplo saem sempre iguais
      let s = 20261114;
      const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const pega = (arr) => arr[Math.floor(rnd() * arr.length)];
      const opcoes = Chamada.opcoesDoCatalogo(Chamada.CATALOGO_PADRAO);
      const sessoes = [
        { id: uid(), titulo: "Estudo para Professores", data: "2026-09-12", local: "Templo Central", status: "encerrada", criado_em: "2026-09-01T12:00:00Z" },
        { id: uid(), titulo: "Estudo para Professores", data: "2026-10-10", local: "Templo Central", status: "encerrada", criado_em: "2026-10-01T12:00:00Z" },
        { id: uid(), titulo: "Estudo para Professores", data: "2026-11-14", local: "Templo Central", status: "encerrada", criado_em: "2026-11-01T12:00:00Z" },
        { id: uid(), titulo: "Estudo para Professores", data: "2026-12-12", local: "Templo Central", status: "aberta", criado_em: "2026-12-01T12:00:00Z" }
      ];
      const nomes = ["Ana", "Maria", "José", "João", "Francisca", "Antônio", "Josefa", "Paulo", "Rita", "Pedro", "Luzia", "Francisco", "Cícera", "Raimundo", "Lúcia", "Marcos", "Joana", "Severino", "Débora", "Daniel", "Raquel", "Samuel", "Ester", "Elias", "Sara", "Davi", "Rute", "Isaque", "Noemi", "Tiago"];
      const sobrenomes = ["da Silva", "Santos", "Oliveira", "Souza", "Lima", "Pereira", "Ferreira", "Alves", "Rodrigues", "Gomes", "Ribeiro", "Barbosa", "Cavalcanti", "Nascimento", "Araújo", "Coelho", "Amorim", "Bezerra", "Macedo", "Torres"];
      const funcoes = opcoes.filter((o) => o.grupo === "funcao");
      const classes = opcoes.filter((o) => o.grupo === "classe").map((o) => o.valor).slice(1);
      const ecl = opcoes.filter((o) => o.grupo === "funcao_ecl").map((o) => o.valor);
      const pessoas = [];
      const usados = new Set();
      for (let area = 1; area <= 20; area++) {
        const congs = opcoes.filter((o) => o.grupo === "congregacao" && o.area === area);
        const qtd = 4 + Math.floor(rnd() * 7);
        for (let i = 0; i < qtd; i++) {
          let nome;
          do { nome = pega(nomes) + " " + pega(sobrenomes) + (rnd() < 0.4 ? " " + pega(sobrenomes) : ""); } while (usados.has(nome));
          usados.add(nome);
          const r = rnd();
          const funcao = r < 0.68 ? funcoes[4] : r < 0.8 ? funcoes[0] : r < 0.87 ? funcoes[1] : r < 0.94 ? funcoes[2] : funcoes[3];
          pessoas.push({
            area, nome, congregacao: pega(congs).valor, funcao: funcao.valor,
            classe: funcao.pede_classe ? pega(classes) : null,
            funcao_ecl: rnd() < 0.5 ? "Membro" : pega(ecl), assiduidade: 0.45 + rnd() * 0.55
          });
        }
      }
      const presencas = [];
      sessoes.forEach((sessao, si) => {
        pessoas.forEach((p) => {
          if (rnd() > p.assiduidade) return;
          if (si === 3 && rnd() < 0.35) return; // a chamada aberta ainda está recebendo registros
          const h = 8 + Math.floor(rnd() * 2), min = Math.floor(rnd() * 60);
          presencas.push({
            id: uid(), sessao_id: sessao.id, area: p.area, congregacao: p.congregacao, funcao: p.funcao,
            classe: p.classe, funcao_ecl: p.funcao_ecl, nome: p.nome, nome_chave: U.chave(p.nome),
            origem: "formulario", registrado_em: sessao.data + "T" + String(h).padStart(2, "0") + ":" + String(min).padStart(2, "0") + ":00-03:00"
          });
        });
      });
      const perfis = [
        { id: "demo-admin", email: "secretaria@exemplo.org", nome: "Secretaria Geral", papel: "admin", area: null, criado_em: "2026-09-01T12:00:00Z" },
        { id: uid(), email: "area03@exemplo.org", nome: "Dirigente da Área 03", papel: "leitor", area: 3, criado_em: "2026-09-02T12:00:00Z" },
        { id: uid(), email: "novo.acesso@exemplo.org", nome: "Pedido de acesso", papel: "pendente", area: null, criado_em: "2026-12-20T12:00:00Z" }
      ];
      return { opcoes, sessoes, presencas, perfis };
    }

    function validar(p) {
      const nome = U.limparNome(p.nome);
      if (nome.length < 3) throw new Error("Informe o nome completo.");
      if (!db.opcoes.some((o) => o.grupo === "congregacao" && o.area === Number(p.area) && o.valor === p.congregacao)) throw new Error("Escolha uma congregação da área informada.");
      const f = db.opcoes.find((o) => o.grupo === "funcao" && o.valor === p.funcao);
      if (!f) throw new Error("Escolha a função.");
      if (f.pede_classe && !db.opcoes.some((o) => o.grupo === "classe" && o.valor === p.classe)) throw new Error("Escolha a classe em que leciona.");
      if (!db.opcoes.some((o) => o.grupo === "funcao_ecl" && o.valor === p.funcao_ecl)) throw new Error("Escolha a função eclesiástica.");
      return { nome, classe: f.pede_classe ? p.classe : null };
    }
    const duplicada = (sessaoId, chave, cong, ignorarId) =>
      db.presencas.some((x) => x.sessao_id === sessaoId && x.nome_chave === chave && x.congregacao === cong && x.id !== ignorarId);

    return {
      modo: "demo",
      reiniciarDemo() { localStorage.removeItem(CHAVE); db = carregar(); },

      async sessaoAberta() {
        const s = db.sessoes.find((x) => x.status === "aberta");
        return espera(s ? { id: s.id, titulo: s.titulo, data: s.data, local: s.local } : null);
      },
      async catalogo({ todos = false } = {}) {
        return espera(db.opcoes.filter((o) => todos || o.ativo));
      },
      async registrar(p) {
        const s = db.sessoes.find((x) => x.status === "aberta");
        if (!s) return espera({ status: "sem_sessao" });
        const v = validar(p);
        const chave = U.chave(v.nome);
        const base = { sessao: s.titulo, data: s.data, nome: v.nome };
        if (duplicada(s.id, chave, p.congregacao)) return espera({ ...base, status: "duplicado" });
        const agora = new Date().toISOString();
        db.presencas.push({ id: uid(), sessao_id: s.id, area: Number(p.area), congregacao: p.congregacao, funcao: p.funcao, classe: v.classe, funcao_ecl: p.funcao_ecl, nome: v.nome, nome_chave: chave, origem: "formulario", registrado_em: agora });
        gravar();
        return espera({ ...base, status: "ok", registrado_em: agora });
      },

      async usuarioAtual() {
        if (sessionStorage.getItem(CHAVE + "-login") !== "1") return null;
        const perfil = db.perfis.find((x) => x.id === "demo-admin");
        return espera({ user: { id: perfil.id, email: perfil.email }, perfil });
      },
      async entrar() { sessionStorage.setItem(CHAVE + "-login", "1"); return this.usuarioAtual(); },
      async sair() { sessionStorage.removeItem(CHAVE + "-login"); },
      async pedirAcesso() { throw new Error("No modo demonstração não há cadastro de acesso. Clique em “Entrar” com qualquer e-mail."); },
      async recuperarSenha() { throw new Error("No modo demonstração não há senha para recuperar."); },
      async definirSenha() {},
      aoMudarAuth() {},

      async sessoes() { return espera([...db.sessoes].sort((a, b) => b.data.localeCompare(a.data))); },
      async salvarSessao(s) {
        if (s.id) {
          const x = db.sessoes.find((y) => y.id === s.id);
          Object.assign(x, { titulo: s.titulo, data: s.data, local: s.local || null });
          gravar(); return espera(x);
        }
        const nova = { id: uid(), titulo: s.titulo, data: s.data, local: s.local || null, status: "rascunho", criado_em: new Date().toISOString() };
        db.sessoes.push(nova); gravar(); return espera(nova);
      },
      async excluirSessao(id) {
        db.sessoes = db.sessoes.filter((x) => x.id !== id);
        db.presencas = db.presencas.filter((x) => x.sessao_id !== id);
        gravar();
      },
      async mudarStatus(id, status) {
        if (status === "aberta") db.sessoes.forEach((x) => { if (x.status === "aberta" && x.id !== id) x.status = "encerrada"; });
        const x = db.sessoes.find((y) => y.id === id);
        x.status = status; gravar(); return espera(x);
      },

      async presencas({ sessaoId } = {}) {
        return espera(db.presencas.filter((x) => !sessaoId || x.sessao_id === sessaoId));
      },
      async salvarPresenca(p) {
        const v = validar(p);
        const chave = U.chave(v.nome);
        if (duplicada(p.sessao_id, chave, p.congregacao, p.id)) throw new Error("Esta pessoa já está registrada nesta sessão, nesta congregação.");
        const dados = { sessao_id: p.sessao_id, area: Number(p.area), congregacao: p.congregacao, funcao: p.funcao, classe: v.classe, funcao_ecl: p.funcao_ecl, nome: v.nome, nome_chave: chave };
        if (p.id) { const x = db.presencas.find((y) => y.id === p.id); Object.assign(x, dados); gravar(); return espera(x); }
        const nova = { id: uid(), ...dados, origem: "secretaria", registrado_em: new Date().toISOString() };
        db.presencas.push(nova); gravar(); return espera(nova);
      },
      async excluirPresenca(id) { db.presencas = db.presencas.filter((x) => x.id !== id); gravar(); },
      async importarPresencas(lista) {
        let inseridos = 0;
        lista.forEach((p) => {
          const chave = U.chave(p.nome);
          if (duplicada(p.sessao_id, chave, p.congregacao)) return;
          db.presencas.push({ id: uid(), ...p, nome_chave: chave, origem: "importacao", registrado_em: p.registrado_em || new Date().toISOString() });
          inseridos++;
        });
        gravar();
        return { inseridos, ignorados: lista.length - inseridos };
      },

      async salvarOpcao(o) {
        const dados = { grupo: o.grupo, valor: o.valor.trim(), area: o.area || null, ordem: o.ordem || 0, ativo: o.ativo !== false, pede_classe: !!o.pede_classe };
        if (db.opcoes.some((x) => x.grupo === dados.grupo && (x.area || null) === dados.area && x.valor === dados.valor && x.id !== o.id)) throw new Error("Este item já existe.");
        if (o.id) { const x = db.opcoes.find((y) => y.id === o.id); Object.assign(x, dados); gravar(); return espera(x); }
        const novo = { id: Math.max(0, ...db.opcoes.map((x) => x.id)) + 1, ...dados };
        db.opcoes.push(novo); gravar(); return espera(novo);
      },

      async perfis() { return espera(db.perfis); },
      async salvarPerfil(p) {
        const x = db.perfis.find((y) => y.id === p.id);
        Object.assign(x, { papel: p.papel, area: p.area || null, nome: p.nome });
        gravar(); return espera(x);
      },
      async excluirUsuario(id) {
        if (id === "demo-admin") throw new Error("Você não pode remover o seu próprio acesso.");
        db.perfis = db.perfis.filter((x) => x.id !== id); gravar();
      }
    };
  }

  Chamada.dados = usarSupabase ? criarSupabase() : criarDemo();
  Chamada.traduzirErro = traduzir;
})();
