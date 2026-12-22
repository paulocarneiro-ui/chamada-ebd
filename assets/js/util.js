/* Funções pequenas usadas pelas duas páginas. */
window.Chamada = window.Chamada || {};

/* O site não pode ser aberto dentro de outra página (golpe de "clique escondido"). */
if (window.top !== window.self) {
  document.documentElement.style.display = "none";
  try { window.top.location = window.self.location.href; } catch (e) { /* bloqueado pelo navegador: a página fica em branco */ }
}

Chamada.util = (function () {
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* Mesma regra da função chave_texto() do banco: sem acento, minúsculo, só letras e números. */
  function chave(t) {
    return String(t || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function limparNome(t) {
    return String(t || "").replace(/\s+/g, " ").trim();
  }

  /* "2026-11-14" → Date local, sem o deslocamento de fuso que new Date("2026-11-14") causa */
  function dataLocal(iso) {
    const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
    return new Date(a, m - 1, d);
  }

  function dataCurta(iso) {
    if (!iso) return "";
    const d = dataLocal(iso);
    return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
  }

  function dataColuna(iso) {
    const d = dataLocal(iso);
    return String(d.getDate()).padStart(2, "0") + " " + MESES[d.getMonth()];
  }

  function dataExtensa(iso) {
    const d = dataLocal(iso);
    return { dia: DIAS[d.getDay()], num: String(d.getDate()).padStart(2, "0"), mes: MESES[d.getMonth()], ano: d.getFullYear() };
  }

  function horaDe(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }

  function area2(n) {
    return String(n).padStart(2, "0");
  }

  function hojeISO() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function contar(lista, fn) {
    const m = new Map();
    lista.forEach((x) => {
      const k = fn(x);
      if (k == null || k === "") return;
      m.set(k, (m.get(k) || 0) + 1);
    });
    return m;
  }

  /* Regras de nome do formulário (as mesmas do banco): letras, espaço, apóstrofo, ponto e hífen */
  function problemaNoNome(nome) {
    const n = limparNome(nome);
    if (n.length < 5 || !n.includes(" ")) return "Escreva o nome e o sobrenome.";
    if (n.length > 120) return "O nome pode ter no máximo 120 letras.";
    if (!/^[A-Za-zÀ-ÖØ-öø-ÿ' .-]+$/.test(n)) return "Use só letras no nome, sem números ou símbolos.";
    return null;
  }

  /* Senha forte: 8 caracteres ou mais, com letra minúscula, letra maiúscula e número */
  function problemaNaSenha(senha) {
    if (!senha || senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
    if (!/[a-z]/.test(senha) || !/[A-Z]/.test(senha) || !/[0-9]/.test(senha)) return "A senha precisa ter letra minúscula, letra maiúscula e número.";
    return null;
  }

  /* CSV que o Excel em português abre direto: separador ";" e BOM para os acentos.
     Células que começam com = + - @ viram texto, para o Excel não executar fórmulas escondidas. */
  function baixarCSV(nomeArquivo, cabecalho, linhas) {
    const cel = (v) => {
      let s = String(v == null ? "" : v);
      if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
      return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const texto = [cabecalho, ...linhas].map((l) => l.map(cel).join(";")).join("\r\n");
    const blob = new Blob(["\ufeff" + texto], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nomeArquivo;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* Leitor de CSV que aceita vírgula ou ponto e vírgula e campos entre aspas */
  function lerCSV(texto) {
    texto = texto.replace(/^\ufeff/, "");
    const primeira = texto.split(/\r?\n/)[0] || "";
    const sep = (primeira.match(/;/g) || []).length > (primeira.match(/,/g) || []).length ? ";" : ",";
    const linhas = [];
    let linha = [], campo = "", aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') aspas = false;
        else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && texto[i + 1] === "\n") i++;
        linha.push(campo); campo = "";
        if (linha.some((x) => x.trim() !== "")) linhas.push(linha);
        linha = [];
      } else campo += c;
    }
    linha.push(campo);
    if (linha.some((x) => x.trim() !== "")) linhas.push(linha);
    return linhas;
  }

  return { esc, chave, limparNome, problemaNoNome, problemaNaSenha, dataLocal, dataCurta, dataColuna, dataExtensa, horaDe, area2, hojeISO, contar, baixarCSV, lerCSV };
})();
