/* Cadastros iniciais, copiados do formulário Google "Frequência Estudo para Professores".
   Servem para o modo demonstração e para gerar a carga inicial do banco (supabase/schema.sql).
   Depois de instalado, os cadastros são mantidos pela aba "Cadastros" do painel. */
window.Chamada = window.Chamada || {};

Chamada.CATALOGO_PADRAO = {
  congregacoes: {
    1: ["MATRIZ", "AREIA BRANCA I", "ANTONIO CASSIMIRO", "HONORATO VIANA", "JARDIM MARAVILHA", "MARIA AUXILIADORA", "NOVA ATRÁS DA BANCA", "OURO PRETO", "VILA EULALIA"],
    2: ["AREIA BRANCA II", "FERNANDO IDALINO I", "FERNANDO IDALINO II", "HENRIQUE LEITE I", "HENRIQUE LEITE II", "ILHA DO JATOBÁ", "NOVO JATOBÁ", "NOVA VILA VITÓRIA", "PORTO DA ILHA", "RIVER SHOPPING", "VILA EDUARDO", "VILA VITÓRIA"],
    3: ["ALTO DA BOA VISTA", "BR - AEROPORTO", "COHAB IV", "COHAB V", "JARDIM PETRÓPOLIS III", "SÃO GONÇALO I", "SÃO GONÇALO II", "SÃO GONÇALO III"],
    4: ["DOM AVELAR I", "DOM AVELAR II", "DOM AVELAR IV", "JOSÉ E MARIA I", "JOSÉ E MARIA II", "JOSÉ E MARIA III", "VILA MARCELA", "NOVO LOTEAMENTO RECIFE", "VILA DÉBORA I", "VILA DÉBORA II"],
    5: ["ALTO DO COCAR", "JARDIM AMAZONAS I", "JARDIM AMAZONAS II", "PEDRO RAIMUNDO", "QUATI", "VALE DO GRANDE I", "JARDIM SÃO PAULO I"],
    6: ["ÁREA 19", "ÁREA 20", "ÁREA 21", "ASSENT. MASSANGANO", "FACHEIRO", "KM – 22", "KM – 25", "VILA NOVA KM-25", "LAJEDO", "R4"],
    7: ["ASSENTAMENTO MANDACARU", "C –1", "FAZENDA VENEZA", "N – 1", "N – 2", "N – 3", "PONTA DA SERRA", "PORTEIRAS", "SITIO BARRAGEM", "TANQUE VELHO", "TERRA NOVA"],
    8: ["BEBEDOURO", "FAZENDA PEDRA", "NOVA DESCOBERTA I", "NOVA DESCOBERTA III", "PEDRINHAS", "POÇO DA CRUZ", "PORTO DE PALHA I", "PORTO DE PALHA II", "RIO VERDE", "SERROTE DE JESUS I", "SERROTE DE JESUS II", "SERROTE DE JESUS III"],
    9: ["ALTO DA AREIA", "ALTO GRANDE", "ASSENT. JOSÉ RAMOS", "ASSENT. MANSUETO", "ASSENT. SÃO FRANCISCO", "BOM CONSELHO", "FAZENDA TANQUE", "IZACOLÂNDIA I", "IZACOLÂNDIA II", "LAGOA GRANDE I", "LAGOA GRANDE III", "LAGOA GRANDE V", "RUA DO CAJUEIRO", "VASCO"],
    10: ["ASSENT. CACHOEIRA", "CACIMBA", "CAPIM", "MONSENHOR BERNARDINO", "LOT. SANTA BARBARA", "N – 10", "N – 11", "VILA – 12", "VILA RENASCER", "VIVENDAS"],
    11: ["ASSENTAMENTO ESPERANÇA", "MASSAPÊ", "PAU FERRO", "RAJADA I", "RAJADA II", "URUAIS"],
    12: ["ATALHO", "BAIXA ALEGRE", "CAITITU", "CAROÁ", "CRUZ DE SALINAS", "SÃO BENTO", "SIMPATIA"],
    13: ["COHAB VI", "AGROVILA MASSANGANO", "ROÇADO", "SÍTIO SÃO JOÃO", "TAPERA", "TERRA DURA"],
    14: ["COSME E DAMIÃO I", "COSME E DAMIÃO II", "IPSEP", "JOÃO DE DEUS I", "JOÃO DE DEUS II", "JOÃO DE DEUS III", "JOÃO DE DEUS IV", "JOÃO DE DEUS V", "JOÃO DE DEUS VI", "NOVO TEMPO", "PEDRA LINDA I", "PEDRA LINDA III"],
    15: ["ASSENT. ÁGUA VIVA I", "ASSENT. ÁGUA VIVA II", "ÁREA DE EMPRESA", "C- 2", "LOTE 139", "LOTEAMENTO SIQUEIRA", "N- 4 I", "N- 4 II", "N- 5 I", "N- 5 II"],
    16: ["AÇUDE SACO", "BAIXA DO JUAZEIRO", "CALDEIRÃOZINHO", "CRISTÁLIA", "JUTAÍ", "MORRO DO MEL"],
    17: ["MANDACARU I", "MANDACARU II", "SANTA LUZIA I", "SANTA LUZIA II", "SÃO JOAQUIM", "SÃO JORGE", "TERRA DO SUL I", "TERRA DO SUL II", "VILA ESPERANÇA"],
    18: ["AGROÍSIA", "CATALÚNIA", "CRUZ DO PONTAL", "ILHA DO PONTAL", "OURO VERDE", "VERMELHOS I", "VERMELHOS III"],
    19: ["C3", "N8 I", "N8 II", "N9 I", "N9 II", "N6 I", "N6 II", "N6 III", "N7 I", "N7 II"],
    20: ["ASSENTAMENTO SÃO PAULO", "JARDIM GUARARAPES", "NOVA PETROLINA", "RESIDENCIAL BRASIL", "RESIDENCIAL PALMARES", "JARDIM PETRÓPOLIS I", "JARDIM PETRÓPOLIS II", "RIO CORRENTE"]
  },
  // pede_classe: quem escolhe esta função informa também a classe em que leciona
  funcoes: [
    { valor: "Dirigente de EBD", pede_classe: false },
    { valor: "Vice Dirigente de EBD", pede_classe: false },
    { valor: "1º Secretário (a)", pede_classe: false },
    { valor: "2º Secretário (a)", pede_classe: false },
    { valor: "Professor (a)", pede_classe: true }
  ],
  classes: ["Nenhuma", "Berçário", "Maternal", "Jardim de Infância", "Primários", "Juniores", "Pré-adolescentes", "Adolescentes", "Juvenis", "Jovens", "Adultos"],
  funcoesEclesiasticas: ["Evangelista", "Presbítero", "Diácono", "Auxiliar", "Cooperador", "Membro"]
};

/* Converte o catálogo acima para o formato da tabela "opcoes" do banco. */
Chamada.opcoesDoCatalogo = function (cat) {
  const linhas = [];
  let id = 1;
  Object.keys(cat.congregacoes).forEach((area) => {
    cat.congregacoes[area].forEach((valor, i) => {
      linhas.push({ id: id++, grupo: "congregacao", valor, area: Number(area), ordem: i + 1, ativo: true, pede_classe: false });
    });
  });
  cat.funcoes.forEach((f, i) => linhas.push({ id: id++, grupo: "funcao", valor: f.valor, area: null, ordem: i + 1, ativo: true, pede_classe: f.pede_classe }));
  cat.classes.forEach((valor, i) => linhas.push({ id: id++, grupo: "classe", valor, area: null, ordem: i + 1, ativo: true, pede_classe: false }));
  cat.funcoesEclesiasticas.forEach((valor, i) => linhas.push({ id: id++, grupo: "funcao_ecl", valor, area: null, ordem: i + 1, ativo: true, pede_classe: false }));
  return linhas;
};
