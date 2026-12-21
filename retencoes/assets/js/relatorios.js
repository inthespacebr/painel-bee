// Aba Relatórios: gráficos e resumo por franqueado, calculados só com os registros reais.
import { E } from './estado.js?v=20261221a';
import { STATUS, statusInfo, saldoAReter, hojeISO, numeroFmt } from './regras.js?v=20261221a';
import { $, $$, esc, brl, inteiro, icone, toast, dataBR } from './util.js?v=20261221a';
import * as G from './graficos.js?v=20261221a';
import { baixarPlanilha, linhasSolicitacoes } from './exportar.js?v=20261221a';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const P = { de: '', ate: '' };

export function iniciarRelatorios() {
  $('#icExp2').innerHTML = icone('download');
  $('#rDe').onchange = e => { P.de = e.target.value; marcarChip(null); render(); };
  $('#rAte').onchange = e => { P.ate = e.target.value; marcarChip(null); render(); };
  $$('.atalhos-periodo .chip').forEach(b => b.onclick = () => { periodo(b.dataset.p); marcarChip(b); render(); });
  $('#exportarRelBtn').onclick = exportar;
  marcarChip($('.atalhos-periodo [data-p="tudo"]'));
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (E.vista === 'indicadores') render(); }, 150); });
}
function marcarChip(b) { $$('.atalhos-periodo .chip').forEach(x => x.classList.toggle('ativo', x === b)); }
function periodo(p) {
  const h = hojeISO(), [y, m] = h.split('-');
  if (p === 'mes') { P.de = `${y}-${m}-01`; P.ate = h; }
  else if (p === '30') { const d = new Date(); d.setDate(d.getDate() - 29); P.de = hojeISO(d); P.ate = h; }
  else if (p === 'ano') { P.de = `${y}-01-01`; P.ate = h; }
  else { P.de = ''; P.ate = ''; }
  $('#rDe').value = P.de; $('#rAte').value = P.ate;
}
const noPeriodo = s => (!P.de || s.dataSolicitacao >= P.de) && (!P.ate || s.dataSolicitacao <= P.ate);

export function render() {
  const lista = E.lista.filter(noPeriodo);
  $('#notaPeriodo').textContent = lista.length
    ? `${lista.length} solicitações ${P.de || P.ate ? `solicitadas entre ${P.de ? dataBR(P.de) : 'o início'} e ${P.ate ? dataBR(P.ate) : 'hoje'}` : 'no total'}. Passe o mouse nos gráficos para ver os valores.`
    : 'Nenhuma solicitação no período escolhido.';

  // 1) Evolução mensal
  const porMes = new Map();
  const chave = iso => iso ? iso.slice(0, 7) : null;
  lista.forEach(s => {
    const k = chave(s.dataSolicitacao);
    if (k && s.status !== 'cancelada') { const o = porMes.get(k) || { sol: 0, ret: 0, qtd: 0 }; o.sol += Number(s.valor) || 0; o.qtd++; porMes.set(k, o); }
    const ke = chave(s.dataExecucao);
    if (ke && s.status !== 'cancelada' && Number(s.valorRetido)) { const o = porMes.get(ke) || { sol: 0, ret: 0, qtd: 0 }; o.ret += Number(s.valorRetido) || 0; porMes.set(ke, o); }
  });
  const chaves = [...porMes.keys()].sort();
  let meses = [];
  if (chaves.length) {
    let [y, m] = chaves[0].split('-').map(Number); const [yf, mf] = chaves[chaves.length - 1].split('-').map(Number);
    while (y < yf || (y === yf && m <= mf)) {
      const k = `${y}-${String(m).padStart(2, '0')}`, o = porMes.get(k) || { sol: 0, ret: 0, qtd: 0 };
      meses.push({ ...o, rot: `${MESES[m - 1]}/${String(y).slice(2)}`, rotLongo: `${MESES[m - 1]} de ${y}` });
      if (++m > 12) { m = 1; y++; }
    }
    meses = meses.slice(-24);
  }
  G.evolucao($('#gEvolucao'), meses);

  // 2) Status
  G.porStatus($('#gStatus'), STATUS.map(st => {
    const its = lista.filter(s => s.status === st.k);
    return { rot: st.nome, val: its.length, cor: st.cor, valor: its.reduce((a, s) => a + (Number(s.valor) || 0), 0) };
  }));

  // 3) Pendente × concluído
  const soma = f => lista.reduce((a, s) => a + f(s), 0);
  G.pendenteConcluido($('#gValores'), [
    { rot: 'Aguardando análise (entrada)', val: soma(s => s.status === 'entrada' ? saldoAReter(s) : 0), cor: statusInfo('entrada').cor },
    { rot: 'Em análise ou execução (a reter)', val: soma(s => ['analise', 'execucao'].includes(s.status) ? saldoAReter(s) : 0), cor: statusInfo('analise').cor },
    { rot: 'Retido', val: soma(s => s.status !== 'cancelada' ? (Number(s.valorRetido) || 0) : 0), cor: statusInfo('concluida').cor },
    { rot: 'Concluído sem reter (saldo)', val: soma(s => s.status === 'concluida' ? saldoAReter(s) : 0), cor: '#6B6B6B' },
  ]);

  // 4) Movimentações por dia (últimos 30 dias)
  const dias = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
    const ini = d.getTime(), fim = ini + 864e5;
    dias.push({ rot: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, rotLongo: d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }), val: E.recentes.filter(h => h.em >= ini && h.em < fim).length });
  }
  G.movimentacoes($('#gMov'), dias);

  // 5) Tabela por franqueado
  const linhas = porFranqueado(lista);
  const tot = linhas.reduce((a, l) => ({ q: a.q + l.qtd, s: a.s + l.sol, r: a.r + l.ret, sd: a.sd + l.saldo }), { q: 0, s: 0, r: 0, sd: 0 });
  $('#tFranqueados').innerHTML = linhas.length ? `<table class="t"><thead><tr><th>Franqueado</th><th>Unidades</th><th class="dir">Solicitações</th><th class="dir">Solicitado</th><th class="dir">Retido</th><th class="dir">Saldo a reter</th></tr></thead>
    <tbody>${linhas.map(l => `<tr><td><b>${esc(l.nome)}</b></td><td class="mudo">${esc(l.unidades)}</td><td class="dir">${inteiro(l.qtd)}</td><td class="dir">${brl(l.sol)}</td><td class="dir">${brl(l.ret)}</td><td class="dir">${brl(l.saldo)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td class="dir">${inteiro(tot.q)}</td><td class="dir">${brl(tot.s)}</td><td class="dir">${brl(tot.r)}</td><td class="dir">${brl(tot.sd)}</td></tr></tfoot></table>`
    : '<div class="g-vazio">Sem solicitações no período.</div>';
}

function porFranqueado(lista) {
  const m = new Map();
  lista.filter(s => s.status !== 'cancelada').forEach(s => {
    const k = (s.franqueado || '').trim().toLowerCase();
    const o = m.get(k) || { nome: s.franqueado, uni: new Set(), qtd: 0, sol: 0, ret: 0, saldo: 0 };
    o.uni.add(s.unidade); o.qtd++; o.sol += Number(s.valor) || 0; o.ret += Number(s.valorRetido) || 0;
    if (['entrada', 'analise', 'execucao'].includes(s.status)) o.saldo += saldoAReter(s);
    m.set(k, o);
  });
  return [...m.values()].map(o => ({ ...o, unidades: [...o.uni].join(', ') })).sort((a, b) => b.sol - a.sol);
}

async function exportar() {
  const lista = E.lista.filter(noPeriodo);
  const sufixo = P.de || P.ate ? `${(P.de || 'inicio')}_a_${(P.ate || hojeISO())}` : hojeISO();
  const tipo = await baixarPlanilha(`retencoes-relatorio-${sufixo}`, [
    { nome: 'Solicitações', linhas: linhasSolicitacoes(lista), moedas: ['Valor solicitado', 'Valor retido', 'Saldo a reter', 'Repasse previsto: valor'] },
    { nome: 'Por franqueado', linhas: porFranqueado(lista).map(l => ({ Franqueado: l.nome, Unidades: l.unidades, 'Solicitações': l.qtd, Solicitado: l.sol, Retido: l.ret, 'Saldo a reter': l.saldo })), moedas: ['Solicitado', 'Retido', 'Saldo a reter'] },
  ]);
  toast(tipo === 'xlsx' ? 'Relatório exportado em Excel.' : 'Exportado em CSV (o Excel abre normalmente).');
}
