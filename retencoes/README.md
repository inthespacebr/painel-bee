# Retenções de Repasse · Bee Delivery

Quadro compartilhado para o **Financeiro** registrar pedidos de retenção de repasse e o **Faturamento** analisar, executar e concluir, com histórico completo de cada ação.

- **Hospedagem:** GitHub Pages (site estático, sem build).
- **Dados, login e tempo real:** Firebase, projeto `inadimplencia-bee` (o mesmo do Painel de Inadimplência). Firestore guarda os registros e Firebase Authentication identifica quem fez cada ação.
- **Segurança:** quem protege os dados são as regras do Firestore (`firestore.rules`), que validam perfil, transição de coluna, campos e valores **no servidor**. A configuração em `assets/js/config.js` é pública por natureza (identifica o projeto) e não contém segredo nenhum.

---

## 1. Arquitetura

```
Navegador (GitHub Pages)                         Firebase (inadimplencia-bee)
index.html + assets/  ──── SDK oficial ────▶  Authentication (e-mail e senha)
  regras.js   regras de negócio               Firestore
  dados.js    leitura/gravação em transação     retencoesSolicitacoes   1 doc por pedido
  app.js …    telas                             retencoesHistorico      eventos (só acrescenta)
                                                retencoesUsuarios       perfil de cada pessoa
                                                retencoesConfig         contador RET-0001 e prazos
                                              + firestore.rules (permissões no servidor)
```

| Arquivo | Papel |
|---|---|
| `index.html` | Estrutura das telas |
| `assets/css/app.css` | Identidade visual Bee (tema escuro) |
| `assets/js/config.js` | Configuração pública do Firebase, nomes das coleções, prazos padrão |
| `assets/js/firebase.js` | Carrega o SDK do Firebase (CDN do Google) |
| `assets/js/regras.js` | Status, perfis, transições permitidas, validações, indicadores (sem DOM) |
| `assets/js/dados.js` | Toda leitura e gravação; cada alteração grava o evento de histórico na mesma transação, com controle de versão |
| `assets/js/acoes.js` | Mover, cancelar, reabrir, observar, registrar baixa (confirmações e permissões) |
| `assets/js/quadro.js` | Kanban, filtros, ordenação, arrastar e soltar |
| `assets/js/formulario.js` | Nova solicitação, edição e registro da execução |
| `assets/js/detalhe.js` | Painel lateral, ações e linha do tempo |
| `assets/js/relatorios.js`, `graficos.js`, `exportar.js` | Gráficos, resumo por franqueado, Excel |
| `assets/js/usuarios.js` | Liberação de acesso e configurações (administrador) |
| `firestore.rules` | Regras de segurança a colar no console |

### Como os dados são salvos e compartilhados
- Todos os usuários leem e gravam no **mesmo Firestore**. A tela escuta as coleções em tempo real (`onSnapshot`): o que um faz aparece na tela do outro em cerca de 1 segundo, sem recarregar e sem republicar o site.
- Cada alteração é uma **transação**: atualiza a solicitação (versão +1) e cria o evento no histórico. Se outra pessoa mexeu no cartão nesse meio-tempo, a gravação é recusada e a tela avisa, para que ninguém sobrescreva o trabalho de outra pessoa.
- **Nada é apagado.** Não existe exclusão: pedido errado é cancelado com justificativa. O histórico não pode ser editado nem apagado, nem por administrador. As regras do servidor garantem isso.

### Perfis
| Perfil | Pode |
|---|---|
| Financeiro | Criar; editar enquanto está na Entrada; cancelar (com justificativa); registrar a baixa no Asaas nas concluídas; observações |
| Faturamento | Entrada → Em análise → Em execução → Concluídas (e voltar uma etapa, com motivo); registrar o **repasse previsto** (grande conta, período, data de pagamento, valor disponível); registrar valor retido e data; cancelar; observações |
| Administrador | Tudo, mais liberar usuários, reabrir concluídas/canceladas e alterar configurações |
| Somente leitura | Ver quadro, relatórios e histórico; exportar |

Uma solicitação só é **concluída** com o valor efetivamente retido e a data da retenção registrados. Essa trava está na tela **e** nas regras do servidor.

---

## 2. Configuração no Firebase (uma vez, cerca de 15 minutos)

Console: https://console.firebase.google.com/project/inadimplencia-bee

### 2.1 Regras do Firestore (obrigatório)
1. **Firestore Database → Regras.** Antes de mexer, copie as regras atuais para um arquivo de backup.
2. Abra `firestore.rules` deste projeto e copie **só o bloco** entre `INÍCIO RETENÇÕES` e `FIM RETENÇÕES`.
3. Cole esse bloco **dentro** do `match /databases/{database}/documents { … }` que já existe, sem apagar as regras do Painel de Inadimplência. Clique em **Publicar**.
4. **Atenção ao curinga.** Se as regras atuais tiverem algo como
   `match /{document=**} { allow read, write: if request.auth != null; }`,
   esse trecho libera **todas** as coleções (inclusive as do quadro) para qualquer conta logada e anula o controle por perfil. Troque o curinga por um `match` para cada coleção do Painel (`painel-inadimplencia`, `auditoria`, `crm-franquias`, `acordos`, `historico-cobranca`, `historico-mensal`, `snapshots-carteira`) com a mesma condição de hoje.
5. Teste no **Simulador de regras** (botão "Rules Playground"), com "Autenticado" ligado:
   - `get /retencoesSolicitacoes/x` com o UID de um usuário sem cadastro → **negado**
   - `delete /retencoesSolicitacoes/x` com o UID do administrador → **negado**
   - `update /retencoesUsuarios/<seu UID>` mudando `perfil` para `leitura` → **negado**

### 2.2 Authentication (obrigatório)
1. **Authentication → Users → Adicionar usuário:** crie a conta do Samuel (e de quem mais for usar) com e-mail e senha provisória. Ele pode trocar a senha em "Esqueci minha senha" na tela de login.
2. **Authentication → Settings → Domínios autorizados:** confirme que `inthespacebr.github.io` está na lista (o Painel já usa, então deve estar).
3. **Recomendado:** em **Authentication → Settings → User actions**, desmarque **"Enable create (sign-up)"**. Com isso, só o administrador cria contas. Sem esse ajuste, qualquer pessoa com a chave pública pode criar uma conta pela API. No quadro, essa conta ficaria presa como "Aguardando liberação", mas no Painel de Inadimplência ela entraria, se as regras dele usam `request.auth != null`.

### 2.3 Primeiro administrador (uma vez)
1. Abra o site publicado e entre com o seu e-mail. A tela mostra "Acesso aguardando liberação" e o seu **ID do usuário**.
2. No console: **Firestore Database → Dados → `retencoesUsuarios` → documento com o seu ID**. Altere `perfil` para `admin` e `ativo` para `true` (tipo booleano). A tela do quadro abre sozinha.
3. A partir daí, tudo é feito pelo próprio sistema: o Samuel entra uma vez, aparece na aba **Usuários** como "Aguardando liberação", e você escolhe o perfil **Faturamento** e clica em **Liberar**.

Não é preciso criar índice: as consultas usadas são atendidas pelos índices automáticos do Firestore.

---

## 3. Publicar ou atualizar no GitHub Pages

**Opção A (recomendada): pasta dentro do repositório do Painel** (`inthespacebr/painel-bee`, que já está no Pages)
1. No GitHub, abra o repositório → **Add file → Upload files**.
2. Arraste a pasta inteira `retencoes` (com `index.html`, `assets/`, `.nojekyll`) e faça o commit.
3. Em 1 ou 2 minutos o quadro fica no ar em **https://inthespacebr.github.io/painel-bee/retencoes/**.

**Opção B: repositório próprio**
1. Crie o repositório (ex.: `retencoes-repasse`) e envie o conteúdo desta pasta para a raiz.
2. **Settings → Pages → Build and deployment:** "Deploy from a branch", branch `main`, pasta `/ (root)`.
3. Endereço: `https://inthespacebr.github.io/retencoes-repasse/`.

**Para atualizar:** envie os arquivos alterados para o mesmo lugar. Os dados não são afetados, porque ficam no Firebase, não no site.

Todos os caminhos são relativos, então o site funciona na raiz de um repositório ou em qualquer subpasta.

---

## 4. Funcionalidades

- **Quadro Kanban:** Entrada, Em análise, Em execução, Concluídas, Canceladas (ocultas por padrão). Arrastar e soltar no computador e botões "Mover para" no celular. As colunas permitidas ficam destacadas durante o arraste; movimento não permitido ao perfil é recusado com explicação.
- **Cartões:** número RET-0001, franqueado, unidade, cidade/UF, valor, valor retido, data, responsável, tipo de débito, grande conta, prioridade, selos de "Atrasada" (prazo vencido) e "Parada há N dias" (sem mudar de coluna).
- **Indicadores** calculados dos registros reais e clicáveis (filtram o quadro): total, pendentes, em andamento, concluídas, atrasadas, aguardando retenção e já retido.
- **Busca** (sem diferenciar acento) por franqueado, unidade, número, ticket, cidade e grande conta. **Filtros:** período, responsável, cidade, tipo, valor mínimo e máximo, atrasadas, sem movimentação. **Ordenação:** data, valor, prioridade, prazo.
- **Formulário** com validação campo a campo, máscara R$ 0,00, prazo sugerido em dias úteis, sugestões de franqueados e unidades já usados, anexos como links.
- **Repasse previsto:** o Faturamento registra de qual grande conta sai a retenção, o período, a data prevista de pagamento e o valor disponível. A data vira o prazo do pedido, o cartão mostra "Cliente · data" e o sistema avisa quando o repasse não cobre o saldo.
- **Painel de detalhe:** valores solicitado, retido e saldo; ações conforme o perfil; copiar resumo para o Slack; imprimir relatório individual; linha do tempo com valor anterior e novo em cada edição; observações.
- **Relatórios:** evolução mensal (solicitado × retido), quantidade por status, pendente × concluído, movimentações por dia, resumo por franqueado e exportação para Excel.
- **Atividade:** feed em tempo real com tudo o que foi feito nos últimos 30 dias.
- **Avisos:** sino com novidades feitas por outras pessoas, avisos na tela e notificação do navegador (opcional) quando a aba está em segundo plano.
- **Atalhos:** `N` nova, `/` buscar, `F` filtros, `1`–`4` abas, `Esc` fechar, `Ctrl+Enter` salvar, `?` ajuda.
- **Sincronização visível:** indicador Sincronizado, Salvando ou Sem conexão.

## 5. Limitações conhecidas
- **Anexos são links** (Drive, Yungas, Asaas), não upload de arquivo. Upload exigiria o Firebase Storage, que em projetos novos depende do plano pago (Blaze).
- **Avisos fora do sistema** (Slack ou e-mail ao criar ou quando um pedido fica parado) precisam de um servidor (Cloud Functions, plano Blaze) e não estão implementados. Dentro do sistema os avisos funcionam em tempo real.
- **Sem edição offline:** sem internet o quadro mostra a última versão carregada e bloqueia gravações.
- **Backup:** não há exclusão e o histórico é imutável. Para cópia externa, use "Exportar relatório" periodicamente. O backup automático do Firestore (PITR) também exige o plano Blaze.
