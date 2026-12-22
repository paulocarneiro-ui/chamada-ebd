/* Configuração do site.
   1. Crie um projeto no Supabase (supabase.com) e rode o arquivo supabase/schema.sql.
   2. Em Project Settings → API, copie a "Project URL" e a chave "anon public" e cole abaixo.
   A chave anon é pública por natureza: quem protege os dados são as regras de acesso do banco.
   Com os dois campos vazios, o site abre em MODO DEMONSTRAÇÃO (dados de exemplo, só no seu navegador). */
window.Chamada = window.Chamada || {};

Chamada.CONFIG = {
  SUPABASE_URL: "https://ufhkudvdovpndojxdtxz.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_h0KSnNJmTD0NoNeX432hmg_x-_esvLI",

  // Proteção contra robôs no login (Cloudflare Turnstile, gratuito). Vazio = desligado.
  // Ao preencher, ligue também em Supabase → Authentication → Attack Protection → Captcha.
  TURNSTILE_SITE_KEY: "",

  // Nome que aparece no topo das páginas
  NOME_ESTUDO: "Estudo para Professores",
  NOME_ORGANIZACAO: "Escola Bíblica Dominical"
};
