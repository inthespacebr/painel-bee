// Regras de negócio do quadro de retenções. Sem dependência de Firebase nem de DOM:
// as mesmas regras valem para a interface e espelham o arquivo firestore.rules.

export const STATUS = [
  { k: 'entrada',   nome: 'Entrada',     desc: 'Criada pelo Financeiro, aguardando o Faturamento', cor: '#FFC400' },
  { k: 'analise',   nome: 'Em análise',  desc: 'Faturamento conferindo repasses e datas',          cor: '#4C9AFF' },
  { k: 'execucao',  nome: 'Em execução', desc: 'Aprovada, retenção em andamento',                  cor: '#B58CFF' },
  { k: 'concluida', nome: 'Concluídas',  desc: 'Abatimento efetivamente realizado',                cor: '#2FBF71' },
  { k: 'cancelada', nome: 'Canceladas',  desc: 'Retirada, com justificativa registrada',           cor: '#6B6B6B' },
];
export const STATUS_ABERTOS = ['entrada', 'analise', 'execucao'];
export const statusInfo = k => STATUS.find(s => s.k === k) || STATUS[0];

export const TIPOS_DEBITO = [
  { k: 'royalties', nome: 'Royalties' },
  { k: 'taxa_adm', nome: 'Taxa administrativa' },
  { k: 'taxa_adiantamento', nome: 'Taxa de adiantamento' },
  { k: 'parcela_acordo', nome: 'Parcelas de acordo' },
  { k: 'outros', nome: 'Outros' },
];
export const tipoNome = k => (TIPOS_DEBITO.find(t => t.k === k) || { nome: k || '—' }).nome;

export const PRIORIDADES = [
  { k: 'normal', nome: 'Normal', peso: 1 },
  { k: 'alta', nome: 'Alta', peso: 2 },
  { k: 'urgente', nome: 'Urgente', peso: 3 },
];
export const prioridadeInfo = k => PRIORIDADES.find(p => p.k === k) || PRIORIDADES[0];

export const PERFIS = [
  { k: 'admin', nome: 'Administrador', desc: 'Tudo, inclusive gerenciar usuários' },
  { k: 'financeiro', nome: 'Financeiro', desc: 'Cria, edita na entrada, cancela, registra baixa no Asaas' },
  { k: 'faturamento', nome: 'Faturamento', desc: 'Analisa, executa, registra o valor retido e conclui' },
  { k: 'leitura', nome: 'Somente leitura', desc: 'Consulta o quadro e os relatórios' },
  { k: 'pendente', nome: 'Aguardando liberação', desc: 'Sem acesso aos dados' },
];
export const perfilNome = k => (PERFIS.find(p => p.k === k) || { nome: k }).nome;
export const PERFIS_COM_LEITURA = ['admin', 'financeiro', 'faturamento', 'leitura'];

// Transições de coluna permitidas por perfil (de>para). Admin pode tudo, exceto
// concluir sem execução registrada e cancelar sem justificativa (regras de dado).
const TRANSICOES = {
  financeiro: ['entrada>cancelada', 'analise>cancelada', 'execucao>cancelada'],
  faturamento: [
    'entrada>analise', 'analise>execucao', 'execucao>concluida',
    'analise>entrada', 'execucao>analise',
    'entrada>cancelada', 'analise>cancelada', 'execucao>cancelada',
  ],
};

export function podeMover(perfil, de, para) {
  if (!perfil || de === para) return false;
  if (perfil === 'admin') return true;
  return (TRANSICOES[perfil] || []).includes(`${de}>${para}`);
}

export const pode = {
  criar: p => ['admin', 'financeiro'].includes(p),
  editarDados: (p, s) => p === 'admin' || (p === 'financeiro' && s.status === 'entrada'),
  registrarRepasse: (p, s) => ['admin', 'faturamento'].includes(p) && STATUS_ABERTOS.includes(s.status),
  registrarExecucao: (p, s) => ['admin', 'faturamento'].includes(p) && ['analise', 'execucao', 'concluida'].includes(s.status),
  registrarBaixa: (p, s) => ['admin', 'financeiro'].includes(p) && s.status === 'concluida',
  observar: p => ['admin', 'financeiro', 'faturamento'].includes(p),
  cancelar: (p, s) => STATUS_ABERTOS.includes(s.status) && podeMover(p, s.status, 'cancelada'),
  reabrir: (p, s) => p === 'admin' && ['cancelada', 'concluida'].includes(s.status),
  gerenciarUsuarios: p => p === 'admin',
  exportar: p => PERFIS_COM_LEITURA.includes(p),
  // Próximos repasses: só o Faturamento (Samuel) cadastra e altera; os demais consultam.
  editarRepassesPrevistos: p => p === 'faturamento',
};

export const execucaoRegistrada = s => Number(s.valorRetido) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(s.dataExecucao || '');

// Motivo pelo qual um movimento não pode ser feito, para mensagem clara na tela.
export function bloqueioMovimento(perfil, s, para) {
  if (!podeMover(perfil, s.status, para)) {
    if (perfil === 'leitura') return 'Seu perfil é somente leitura.';
    if (perfil === 'financeiro') return 'O Financeiro cria e cancela solicitações; a análise, a execução e a conclusão são do Faturamento.';
    if (perfil === 'faturamento') return `O Faturamento não move de "${statusInfo(s.status).nome}" para "${statusInfo(para).nome}".`;
    return 'Movimento não permitido.';
  }
  return null;
}

// ---------- Datas ----------
export const hojeISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function somarDiasUteis(iso, dias) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  let n = 0;
  while (n < dias) { dt.setDate(dt.getDate() + 1); const w = dt.getDay(); if (w !== 0 && w !== 6) n++; }
  return hojeISO(dt);
}
const DIA = 864e5;

// ---------- Situação derivada ----------
// Prazo efetivo: a data prevista do repasse, quando o Faturamento já a registrou; senão, o prazo da solicitação.
export const prazoEfetivo = s => s.repasseData || s.prazo || '';
export function atrasada(s, hoje = hojeISO()) {
  const p = prazoEfetivo(s);
  return STATUS_ABERTOS.includes(s.status) && !!p && p < hoje;
}
// Repasse previsto registrado com valor menor que o saldo a reter
export const repasseInsuficiente = s => s.repasseValor != null && s.repasseValor !== '' && Number(s.repasseValor) < saldoAReter(s);
export function diasParada(s, agora = Date.now()) {
  const base = s.statusDesde || s.atualizadoEm || s.criadoEm || agora;
  return Math.floor((agora - base) / DIA);
}
export function semMovimentacao(s, limiteDias, agora = Date.now()) {
  return STATUS_ABERTOS.includes(s.status) && diasParada(s, agora) >= limiteDias;
}
export function saldoAReter(s) {
  const v = Number(s.valor) || 0, r = Number(s.valorRetido) || 0;
  return Math.max(0, Math.round((v - r) * 100) / 100);
}

// ---------- Indicadores ----------
export function indicadores(lista, hoje = hojeISO()) {
  const k = { total: 0, pendentes: 0, andamento: 0, concluidas: 0, canceladas: 0, atrasadas: 0, aguardando: 0, retido: 0 };
  for (const s of lista) {
    k.total++;
    if (s.status === 'entrada') k.pendentes++;
    if (s.status === 'analise' || s.status === 'execucao') k.andamento++;
    if (s.status === 'concluida') k.concluidas++;
    if (s.status === 'cancelada') k.canceladas++;
    if (atrasada(s, hoje)) k.atrasadas++;
    if (STATUS_ABERTOS.includes(s.status)) k.aguardando += saldoAReter(s);
    if (s.status !== 'cancelada') k.retido += Number(s.valorRetido) || 0;
  }
  k.aguardando = Math.round(k.aguardando * 100) / 100;
  k.retido = Math.round(k.retido * 100) / 100;
  return k;
}

// ---------- Validação do formulário ----------
export function validarSolicitacao(o) {
  const erros = {};
  if (!o.franqueado || o.franqueado.trim().length < 3) erros.franqueado = 'Informe o nome do franqueado (mínimo 3 letras).';
  if (!o.unidade || !o.unidade.trim()) erros.unidade = 'Informe a unidade ou franquia.';
  if (!(Number(o.valor) > 0)) erros.valor = 'Informe um valor maior que zero.';
  if (Number(o.valor) > 10_000_000) erros.valor = 'Valor acima de R$ 10 milhões: confira a digitação.';
  if (!TIPOS_DEBITO.some(t => t.k === o.tipoDebito)) erros.tipoDebito = 'Escolha o tipo de débito.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.dataSolicitacao || '')) erros.dataSolicitacao = 'Informe a data da solicitação.';
  if (o.prazo && o.dataSolicitacao && o.prazo < o.dataSolicitacao) erros.prazo = 'O prazo não pode ser anterior à data da solicitação.';
  if (o.cidadeUf && !/^.{2,}\s*[\/-]\s*[A-Za-z]{2}$/.test(o.cidadeUf.trim())) erros.cidadeUf = 'Use o formato Cidade/UF, ex.: Teresina/PI.';
  for (const a of o.anexos || []) {
    if (!/^https:\/\/\S+$/i.test(a.url)) { erros.anexos = 'Cada anexo precisa ser um link https:// válido.'; break; }
  }
  return erros;
}
export function validarRepasse(o) {
  const erros = {};
  if (!o.repasseCliente || o.repasseCliente.trim().length < 2) erros.repasseCliente = 'Informe a grande conta / cliente do repasse.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.repasseData || '')) erros.repasseData = 'Informe a data prevista de pagamento do repasse.';
  if (o.repasseValor !== null && !(Number(o.repasseValor) > 0)) erros.repasseValor = 'Informe um valor maior que zero, ou deixe em branco.';
  return erros;
}
export function validarExecucao(o, valorSolicitado) {
  const erros = {};
  if (!(Number(o.valorRetido) > 0)) erros.valorRetido = 'Informe o valor efetivamente retido.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.dataExecucao || '')) erros.dataExecucao = 'Informe a data em que a retenção foi feita.';
  else if (o.dataExecucao > hojeISO()) erros.dataExecucao = 'A data da retenção não pode estar no futuro.';
  if (Number(o.valorRetido) > Number(valorSolicitado) * 1.5) erros.valorRetido = 'Valor retido muito acima do solicitado: confira.';
  return erros;
}

// ---------- Histórico: diferenças legíveis ----------
export const ROTULOS = {
  franqueado: 'Franqueado', codigoFranquia: 'Código da franquia', unidade: 'Unidade', cidadeUf: 'Cidade/UF',
  valor: 'Valor solicitado', tipoDebito: 'Tipo de débito', grandeConta: 'Grande conta', descricao: 'Descrição',
  boletos: 'Boletos a quitar', repasse: 'Repasse de origem', restante: 'Restante ao franqueado', ticket: 'Ticket/aprovação',
  dataSolicitacao: 'Data da solicitação', prazo: 'Prazo', prioridade: 'Prioridade', responsavelNome: 'Responsável',
  anexos: 'Anexos', repasseCliente: 'Repasse previsto: cliente', repassePeriodo: 'Repasse previsto: período',
  repasseData: 'Repasse previsto: data', repasseValor: 'Repasse previsto: valor disponível', valorRetido: 'Valor retido', dataExecucao: 'Data da retenção', execucaoObs: 'Obs. da execução',
  dataBaixa: 'Data da baixa no Asaas', motivoCancelamento: 'Motivo do cancelamento',
};
export function diferencas(antes, depois, campos = Object.keys(ROTULOS)) {
  const out = [];
  for (const c of campos) {
    if (!(c in depois)) continue;
    const a = norm(antes[c]), b = norm(depois[c]);
    if (a !== b) out.push({ campo: c, label: ROTULOS[c] || c, antes: a, depois: b });
  }
  return out;
}
function norm(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(x => (x && x.url) ? `${x.nome || ''} ${x.url}`.trim() : String(x)).join(' | ');
  return String(v);
}

// ---------- Filtros e ordenação ----------
export const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function filtrar(lista, f, ctx = {}) {
  const q = semAcento((f.busca || '').trim());
  const hoje = ctx.hoje || hojeISO();
  return lista.filter(s => {
    if (q) {
      const alvo = semAcento(`${s.numero ? 'ret-' + String(s.numero).padStart(4, '0') : ''} ${s.franqueado} ${s.unidade} ${s.codigoFranquia} ${s.cidadeUf} ${s.grandeConta} ${s.ticket} ${s.repasseCliente || ''}`);
      if (!alvo.includes(q)) return false;
    }
    if (f.status && f.status.length && !f.status.includes(s.status)) return false;
    if (f.de && (s.dataSolicitacao || '') < f.de) return false;
    if (f.ate && (s.dataSolicitacao || '') > f.ate) return false;
    if (f.responsavel && s.responsavelUid !== f.responsavel) return false;
    if (f.cidade && (s.cidadeUf || '') !== f.cidade) return false;
    if (f.tipo && s.tipoDebito !== f.tipo) return false;
    if (f.valorMin !== '' && f.valorMin != null && Number(s.valor) < Number(f.valorMin)) return false;
    if (f.valorMax !== '' && f.valorMax != null && Number(s.valor) > Number(f.valorMax)) return false;
    if (f.atrasadas && !atrasada(s, hoje)) return false;
    if (f.paradas && !semMovimentacao(s, ctx.diasSla ?? 2)) return false;
    return true;
  });
}
export function ordenar(lista, modo) {
  const l = [...lista];
  const cmp = {
    recentes: (a, b) => (b.dataSolicitacao || '').localeCompare(a.dataSolicitacao || '') || (b.criadoEm || 0) - (a.criadoEm || 0),
    antigas: (a, b) => (a.dataSolicitacao || '').localeCompare(b.dataSolicitacao || '') || (a.criadoEm || 0) - (b.criadoEm || 0),
    valorDesc: (a, b) => (Number(b.valor) || 0) - (Number(a.valor) || 0),
    valorAsc: (a, b) => (Number(a.valor) || 0) - (Number(b.valor) || 0),
    prioridade: (a, b) => prioridadeInfo(b.prioridade).peso - prioridadeInfo(a.prioridade).peso || (a.prazo || '9').localeCompare(b.prazo || '9'),
    prazo: (a, b) => (prazoEfetivo(a) || '9999').localeCompare(prazoEfetivo(b) || '9999'),
  }[modo] || (() => 0);
  return l.sort(cmp);
}

export const numeroFmt = n => n ? 'RET-' + String(n).padStart(4, '0') : 'RET-····';

// ---------- Próximos repasses (por franqueado) ----------
const r2 = n => Math.round(n * 100) / 100;
export const chaveFranqueado = t => semAcento(t).replace(/\s+/g, ' ').trim();

export function validarRepassePrevisto(o) {
  const e = {};
  if (!o.franqueado || o.franqueado.trim().length < 3) e.franqueado = 'Informe o franqueado (mínimo 3 letras).';
  if (!o.grandeConta || o.grandeConta.trim().length < 2) e.grandeConta = 'Informe a grande conta.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.data || '')) e.data = 'Informe a data de vencimento do repasse.';
  if (!(Number(o.valor) > 0)) e.valor = 'Informe o valor do repasse.';
  else if (Number(o.valor) > 10000000) e.valor = 'Valor acima do limite.';
  return e;
}

// Agrupa por franqueado os repasses previstos e as solicitações abertas do quadro e distribui
// cada repasse, em ordem de vencimento, sobre as solicitações abertas (da mais antiga para a mais nova).
// Mostra o que cada repasse consegue cobrir, o que sobra e o que falta.
export function coberturaRepasses(repasses, lista, { hoje = hojeISO(), incluirVencidos = false } = {}) {
  const grupos = new Map();
  const grupo = nome => {
    const k = chaveFranqueado(nome);
    if (!grupos.has(k)) grupos.set(k, { chave: k, franqueado: String(nome || '').trim(), repasses: [], pedidos: [] });
    return grupos.get(k);
  };
  for (const r of repasses) {
    if (r.ativo === false) continue;
    const vencido = (r.data || '') < hoje;
    if (vencido && !incluirVencidos) continue;
    grupo(r.franqueado).repasses.push({ ...r, vencido, cobre: [], sobra: 0 });
  }
  for (const s of lista) {
    const saldo = saldoAReter(s);
    if (STATUS_ABERTOS.includes(s.status) && saldo > 0) grupo(s.franqueado).pedidos.push({ s, saldo, falta: saldo });
  }
  for (const g of grupos.values()) {
    g.repasses.sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.criadoEm || 0) - (b.criadoEm || 0));
    g.pedidos.sort((a, b) => (prazoEfetivo(a.s) || '9999').localeCompare(prazoEfetivo(b.s) || '9999') || (a.s.numero || 0) - (b.s.numero || 0));
    let i = 0;
    for (const r of g.repasses) {
      if (r.vencido) continue;
      let disp = r2(Number(r.valor) || 0);
      while (disp > 0.004 && i < g.pedidos.length) {
        const p = g.pedidos[i];
        const usa = r2(Math.min(disp, p.falta));
        p.falta = r2(p.falta - usa); disp = r2(disp - usa);
        r.cobre.push({ s: p.s, valor: usa, saldo: p.saldo, integral: p.falta <= 0.004 });
        if (p.falta <= 0.004) i++;
      }
      r.sobra = disp;
    }
    const futuros = g.repasses.filter(r => !r.vencido);
    g.totalPrevisto = r2(futuros.reduce((t, r) => t + (Number(r.valor) || 0), 0));
    g.totalAReter = r2(g.pedidos.reduce((t, p) => t + p.saldo, 0));
    g.falta = r2(g.pedidos.reduce((t, p) => t + p.falta, 0));
    g.sobra = r2(futuros.reduce((t, r) => t + r.sobra, 0));
    g.proxima = futuros.length ? futuros[0].data : '';
    if (!g.franqueado && g.repasses[0]) g.franqueado = g.repasses[0].franqueado;
    if (g.pedidos[0]) g.franqueado = g.pedidos[0].s.franqueado; // usa a grafia do quadro
  }
  return [...grupos.values()].sort((a, b) =>
    (a.proxima ? 0 : 1) - (b.proxima ? 0 : 1) || (a.proxima || '').localeCompare(b.proxima || '') || a.franqueado.localeCompare(b.franqueado));
}
