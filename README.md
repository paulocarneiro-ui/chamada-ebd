# Chamada · Estudo para Professores (EBD)

Lista de chamada online do Estudo para Professores da Escola Bíblica Dominical. Substitui o formulário Google "Frequência Estudo para Professores" e acrescenta relatórios e controle de acesso.

- **`index.html`**: formulário público. Cada pessoa registra a própria presença pelo celular. Os campos são os mesmos do formulário original: área, congregação, função, classe (só para professor), função eclesiástica e nome.
- **`admin.html`**: painel com login, com as abas:
  - **Sessão**: resumo do estudo, gráficos por área, função, classe e função eclesiástica, congregações sem registro, lista de presenças (corrigir, excluir, adicionar), link e QR Code do formulário, exportação para Excel (CSV), impressão e importação de planilha do Google Formulários.
  - **Livro de chamada**: pessoas × estudos, com P (presente), F (falta) e frequência. Filtros por área, congregação, função, "faltaram no último estudo" e "frequência abaixo de 75%".
  - **Comparativo**: presenças por estudo e mapa de presenças por área em cada estudo.
  - **Sessões**: criar estudos, abrir e encerrar a chamada.
  - **Cadastros**: congregações por área, funções, classes e funções eclesiásticas.
  - **Usuários**: liberar pedidos de acesso e definir papéis.

O site é estático e fica no **GitHub Pages**. Os dados e os logins ficam no **Supabase**, um banco de dados gratuito com autenticação. O GitHub Pages sozinho não guarda dados nem senhas.

---

## 1. Testar agora (modo demonstração)

Com `assets/js/config.js` sem endereço do Supabase, o site abre em **modo demonstração**: dados de exemplo, guardados só no seu navegador.

1. Abra `index.html` no navegador (dois cliques, ou *Open with Live Server* no VS Code) e registre uma presença.
2. Abra `admin.html` e clique em **Entrar** (qualquer e-mail e senha servem na demonstração).
3. Para voltar aos dados de exemplo, use o link **Recomeçar com os dados de exemplo** na faixa amarela.

## 2. Criar o banco no Supabase (uma vez, cerca de 10 minutos)

1. Crie uma conta em [supabase.com](https://supabase.com) e clique em **New project**. Região sugerida: *South America (São Paulo)*. Guarde a senha do banco.
2. No projeto, abra **SQL Editor → New query**, cole todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**. Isso cria as tabelas, as regras de acesso e os cadastros iniciais (as 20 áreas com as congregações, funções e classes do formulário original). Pode rodar de novo sem perder dados.
3. Em **Project Settings → API**, copie a **Project URL** e a chave **anon public** e cole em [`assets/js/config.js`](assets/js/config.js):
   ```js
   SUPABASE_URL: "https://xxxxxxxx.supabase.co",
   SUPABASE_ANON_KEY: "eyJhbGciOi...",
   ```
   A chave *anon* é pública por natureza: quem protege os dados são as regras do banco. **Nunca** coloque a chave *service_role* no site.
4. Em **Authentication → URL Configuration**:
   - **Site URL**: o endereço do site no GitHub Pages (passo 4), por exemplo `https://seu-usuario.github.io/chamada-ebd/admin.html`.
   - **Redirect URLs**: adicione o mesmo endereço. É para onde voltam os links de confirmação de e-mail e de "Esqueci minha senha".
5. *(Opcional)* Em **Authentication → Providers → Email**, desligue **Confirm email** se não quiser que cada pessoa confirme o e-mail antes de entrar. O acesso continua dependendo da liberação de um administrador.

## 3. Criar o primeiro administrador

1. Abra `admin.html`, clique em **Pedir acesso** e cadastre seu nome, e-mail e senha.
2. No Supabase, em **SQL Editor**, rode (trocando o e-mail):
   ```sql
   update public.perfis set papel = 'admin' where email = 'seu-email@exemplo.com';
   ```
3. Entre no painel. Daí em diante, os outros acessos são liberados pela aba **Usuários**, sem SQL.

## 4. Publicar no GitHub Pages

1. Em [github.com/new](https://github.com/new), crie um repositório, por exemplo `chamada-ebd`. No plano gratuito, o GitHub Pages exige repositório **público**. Isso não expõe nenhum dado: as presenças ficam no Supabase, protegidas pelas regras de acesso.
2. Envie os arquivos desta pasta:
   ```bash
   git remote add origin https://github.com/SEU-USUARIO/chamada-ebd.git
   git push -u origin main
   ```
3. No repositório, abra **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`, e salve.
4. Em um ou dois minutos o site fica em `https://SEU-USUARIO.github.io/chamada-ebd/`:
   - formulário: `https://SEU-USUARIO.github.io/chamada-ebd/`
   - painel: `https://SEU-USUARIO.github.io/chamada-ebd/admin.html`
5. Volte ao passo 2.4 e confira se esses endereços estão em *Site URL* e *Redirect URLs*.

Toda alteração enviada com `git push` é publicada sozinha.

**Banco sempre acordado.** O plano gratuito do Supabase pausa o projeto depois de 7 dias sem acesso. A tarefa [`.github/workflows/manter-supabase-ativo.yml`](.github/workflows/manter-supabase-ativo.yml) faz uma consulta leve a cada 3 dias para evitar isso. Ela funciona sozinha depois que o `config.js` estiver preenchido. Para conferir, veja a aba **Actions** do repositório.

## 5. Uso no dia do estudo

1. **Sessões → Nova sessão**: informe o nome do estudo e a data. A sessão nasce como rascunho.
2. **Abrir chamada**: a partir daí o formulário aceita registros. Só uma chamada fica aberta por vez.
3. Na aba **Sessão**, use **Copiar link** para mandar no grupo, ou **QR Code** para projetar ou imprimir.
4. Acompanhe os registros chegando e use **Adicionar presença** para quem não tem celular.
5. No fim, **Encerrar chamada**. O formulário passa a mostrar "Nenhuma chamada aberta agora".
6. Use **Exportar CSV** (abre no Excel) ou **Imprimir** para guardar o relatório.

O formulário impede o registro repetido da mesma pessoa, na mesma congregação, no mesmo estudo. Maiúsculas, acentos e espaços a mais não enganam a verificação.

## 6. Papéis de acesso

| Papel | O que pode fazer |
|---|---|
| **Aguardando liberação** | Nada. Todo pedido de acesso começa assim. |
| **Leitura** | Vê os relatórios, o livro de chamada e o comparativo. Pode ficar **limitado a uma área**, por exemplo para dirigentes de área. |
| **Secretaria** | Abre e encerra chamadas, corrige e exclui registros, importa planilhas e mantém os cadastros. |
| **Administração** | Tudo o que a secretaria faz, e também libera e altera acessos. |

As regras são aplicadas **pelo próprio banco** (Row Level Security). Mesmo que alguém altere o código do site, não consegue ler ou mudar o que o papel dele não permite. Visitantes sem login só conseguem ver a sessão aberta, ver as opções do formulário e registrar presença, e esse registro passa por uma função do banco que confere tudo.

## 7. Segurança

O repositório é público, e isso é seguro: **não há nenhuma senha ou chave secreta no código**. A chave que aparece em `config.js` é a chave *pública* do Supabase, feita para ficar no site. Quem decide o que cada pessoa pode ver ou mudar é o próprio banco.

**O que o sistema já faz**
- **Regras no banco** para cada papel: visitante, pendente, leitura, secretaria e administração. Valem mesmo para quem tenta falar direto com o banco, sem usar o site.
- **3 senhas erradas bloqueiam o login no aparelho por 15 minutos.**
- **Senha forte** para novos acessos: 8 caracteres ou mais, com letra minúscula, letra maiúscula e número.
- **O login fica só na aba aberta:** fechar o navegador encerra a sessão. Depois de **30 minutos sem uso**, o painel sai sozinho.
- **Formulário público:**
  - o nome aceita só letras, o que impede código malicioso e fórmulas de Excel;
  - cada rede de internet pode enviar no máximo 30 registros por minuto;
  - só funciona com a chamada aberta.
- **Arquivos CSV exportados** neutralizam fórmulas, para o Excel não executar nada escondido.
- **Proteções da página:**
  - regra de segurança (CSP) que só permite código e conexões dos endereços autorizados;
  - bibliotecas externas travadas por "impressão digital" (SRI);
  - o site se recusa a abrir dentro de páginas de terceiros.
- **Remover acesso:** na aba **Usuários**, o administrador pode recusar pedidos e remover contas.

**Ajustes a fazer no Supabase** (uma vez, em *Authentication*)
1. **Sign In / Providers → Email:** em *Minimum password length*, coloque **8**. Em *Password requirements*, escolha **Lowercase, uppercase letters and digits**. Salve.
2. **Rate Limits:** em *Rate limit for sign ups and sign ins*, coloque **10**. Salve. Isso limita cadastros, mas no teste ao vivo **não barrou 44 senhas erradas seguidas** no login.
3. **Attack Protection → Captcha (necessário para barrar robôs no login):** com uma conta gratuita no Cloudflare Turnstile, o servidor só aceita a tentativa de login depois da verificação. Depois de criar a chave, preencha `TURNSTILE_SITE_KEY` em `assets/js/config.js`.

**Por que bloquear o F12 não ajuda:** as ferramentas do navegador abrem por vários caminhos e não há como impedir isso. O que importa é que elas não mostram nada que a pessoa já não tenha permissão de ver: senhas nunca chegam ao site, e o banco só entrega a cada um o que o papel dele permite.

## 8. Trazer o histórico do Google Formulários

1. No Google Formulários, abra **Respostas → Ver no Planilhas**. Na planilha, use **Arquivo → Fazer download → Valores separados por vírgula (.csv)**.
2. No painel, crie a sessão com a data do estudo antigo, abra-a na aba **Sessão** e clique em **Importar planilha**.
3. Escolha o arquivo. Com a opção "Só as respostas enviadas em…" marcada, entram só as respostas daquele dia. Repita para cada data.

A importação reconhece a coluna "Congregação" de cada área, ignora repetições e avisa sobre congregações que não estão nos cadastros.

## 9. Arquivos

```
index.html                     formulário público de presença
admin.html                     painel (login, relatórios, gestão)
assets/css/estilo.css          visual das duas páginas
assets/js/config.js            endereço e chave pública do Supabase  ← preencher
assets/js/catalogo-padrao.js   cadastros iniciais (cópia do formulário Google)
assets/js/dados.js             acesso aos dados (Supabase ou demonstração)
assets/js/registro.js          lógica do formulário público
assets/js/painel.js            lógica do painel
assets/js/util.js              funções de apoio (datas, CSV, textos)
supabase/schema.sql            banco: tabelas, regras de acesso e carga inicial
.github/workflows/             tarefa que mantém o Supabase ativo
```

## Limites conhecidos

- Quem tem o link do formulário pode registrar um nome qualquer enquanto a chamada está aberta, como no Google Formulários. O limite de envios por rede atrasa robôs, mas não impede uma pessoa mal-intencionada. Por isso a chamada deve ficar aberta só durante o estudo, e a secretaria pode excluir registros indevidos.
- O bloqueio das 3 tentativas vale para o aparelho. Contra robôs que tentam senhas direto no servidor, a proteção é o captcha (item 3 acima) junto com a senha forte. Sem o captcha, um robô consegue testar senhas direto no servidor.
- O livro de chamada identifica a pessoa pelo nome escrito e pela congregação. Quem escreve o nome de formas diferentes ("Maria Silva" e "Maria da Silva") aparece em duas linhas. Use **Corrigir** para padronizar.
- O formulário precisa de internet para carregar as fontes e a biblioteca do Supabase.
