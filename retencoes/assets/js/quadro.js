// Quadro Kanban: colunas, cartões, filtros, ordenação e arrastar-e-soltar.
import { E, mudou } from './estado.js?v=20261221c';
import { STATUS, statusInfo, filtrar, ordenar, atrasada, prazoEfetivo, repasseInsuficiente, semMovimentacao, diasParada, tipoNome, prioridadeInfo, numeroFmt, saldoAReter, podeMover, TIPOS_DEBITO, hojeISO } from './regras.js?v=20261221c';
import { $, $$, esc, brl, dataBR, icone, iniciais, lerValor, relativo, toast } from './util.js?v=20261221c';
import { moverPara } from './acoes.js?v=20261221c';
import { repassesDe } from './repasses.js?v=20261221c';

let abrirDetalhe = () => {}, abrirExecucao = () => {};
let arrastandoId = null;
const destacar = new Set();

export function iniciarQuadro(cb) {
  abrirDetalhe = cb.abrirDetalhe; abrirExecucao = cb.abrirExecucao;
  $('#icBusca').innerHTML = icone('busca');
  $('#icFiltro').innerHTML = icone('filtro');
  $('#icExp1').innerHTML = icone('download');
  $('#fTipo').innerHTML += TIPOS_DEBITO.map(t => `<option value="${t.k}">${esc(t.nome)}</option>`).join('');

  const F = E.filtros;
  const liga = (sel, campo, ev = 'input', ler = el => el.value) => $(sel).addEventListener(ev, e => { F[campo] = ler(e.target); E.kpiFiltro = campo === 'status' ? E.kpiFiltro : E.kpiFiltro; render(); mudou({ filtros: true }); });
  liga('#fBusca', 'busca');
  liga('#fDe', 'de', 'change'); liga('#fAte', 'ate', 'change');
  liga('#fResp', 'responsavel', 'change'); liga('#fCidade', 'cidade', 'change'); liga('#fTipo', 'tipo', 'change');
  liga('#fMin', 'valorMin', 'input', el => { const v = lerValor(el.value); return Number.isFinite(v) ? v : ''; });
  liga('#fMax', 'valorMax', 'input', el => { const v = lerValor(el.value); return Number.isFinite(v) ? v : ''; });
  liga('#fAtrasadas', 'atrasadas', 'change', el => el.checked);
  liga('#fParadas', 'paradas', 'change', el => el.checked);
  liga('#fCanceladas', 'canceladas', 'change', el => el.checked);
  liga('#fOrdem', 'ordem', 'change');

  $('#filtrosBtn').onclick = () => alternarFiltros();
  $('#limparFiltros').onclick = () => limparFiltros();

  const q = $('#quadro');
  q.addEventListener('click', e => { const c = e.target.closest('.cartao'); if (c) abrirDetalhe(c.dataset.id); });
  q.addEventListener('keydown', e => { const c = e.target.closest('.cartao'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirDetalhe(c.dataset.id); } });
  q.addEventListener('dragstart', e => {
    const c = e.target.closest('.cartao'); if (!c) return;
    arrastandoId = c.dataset.id; c.classList.add('arrastando');
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastandoId);
    const s = E.mapa.get(arrastandoId);
    $$('.coluna', q).forEach(col => {
      if (col.dataset.k === s.status) return;
      col.classList.add(podeMover(E.eu.perfil, s.status, col.dataset.k) ? 'alvo-ok' : 'alvo-nao');
    });
  });
  q.addEventListener('dragend', () => { arrastandoId = null; $$('.cartao.arrastando', q).forEach(c => c.classList.remove('arrastando')); $$('.coluna', q).forEach(c => c.classList.remove('alvo-ok', 'alvo-nao')); });
  q.addEventListener('dragover', e => { if (arrastandoId && e.target.closest('.coluna')) { e.preventDefault(); e.dataTransfer.dropEffect = e.target.closest('.coluna').classList.contains('alvo-nao') ? 'none' : 'move'; } });
  q.addEventListener('drop', async e => {
    const col = e.target.closest('.coluna'); if (!col || !arrastandoId) return;
    e.preventDefault();
    const s = E.mapa.get(arrastandoId); arrastandoId = null;
    $$('.coluna', q).forEach(c => c.classList.remove('alvo-ok', 'alvo-nao'));
    if (!s || s.status === col.dataset.k) return;
    const ok = await moverPara(s, col.dataset.k, { abrirExecucao });
    if (ok) destacar.add(s.id);
  });
}

export function alternarFiltros(forcar) {
  const p = $('#painelFiltros'), abrir = forcar ?? p.hidden;
  p.hidden = !abrir; $('#filtrosBtn').setAttribute('aria-expanded', String(abrir));
}
export function limparFiltros() {
  Object.assign(E.filtros, { busca: '', status: [], de: '', ate: '', responsavel: '', cidade: '', tipo: '', valorMin: '', valorMax: '', atrasadas: false, paradas: false });
  E.kpiFiltro = null;
  ['#fBusca', '#fDe', '#fAte', '#fResp', '#fCidade', '#fTipo', '#fMin', '#fMax'].forEach(s => $(s).value = '');
  $('#fAtrasadas').checked = false; $('#fParadas').checked = false;
  render(); mudou({ filtros: true });
}

export function atualizarOpcoesFiltro() {
  const resp = new Map(), cidades = new Set();
  E.lista.forEach(s => { if (s.responsavelUid) resp.set(s.responsavelUid, s.responsavelNome || '—'); if (s.cidadeUf) cidades.add(s.cidadeUf); });
  const sel = (id, itens, rotTodos) => {
    const el = $(id), v = el.value;
    el.innerHTML = `<option value="">${rotTodos}</option>` + itens.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
    el.value = itens.some(([k]) => k === v) ? v : '';
  };
  sel('#fResp', [...resp].sort((a, b) => a[1].localeCompare(b[1])), 'Todos');
  sel('#fCidade', [...cidades].sort().map(c => [c, c]), 'Todas');
}

export function listaFiltrada() {
  return filtrar(E.lista, E.filtros, { diasSla: E.config.diasSemMovimento });
}

export function render() {
  const F = E.filtros;
  const lista = ordenar(listaFiltrada(), F.ordem);
  const cols = STATUS.filter(c => c.k !== 'cancelada' || F.canceladas || (F.status || []).includes('cancelada'));
  const q = $('#quadro');
  q.style.setProperty('--cols', cols.length);

  // Contagem de filtros ativos
  const ativos = ['de', 'ate', 'responsavel', 'cidade', 'tipo'].filter(k => F[k]).length + (F.valorMin !== '' ? 1 : 0) + (F.valorMax !== '' ? 1 : 0);
  $('#filtrosQtd').hidden = !ativos; $('#filtrosQtd').textContent = ativos;

  const temFiltro = ativos || F.busca || F.atrasadas || F.paradas || (F.status || []).length;
  const totalVis = lista.filter(s => cols.some(c => c.k === s.status));
  $('#resumoFiltro').innerHTML = temFiltro
    ? `Mostrando <b>${totalVis.length}</b> de ${E.lista.length} solicitações · <b class="num">${brl(totalVis.reduce((a, s) => a + (Number(s.valor) || 0), 0))}</b> solicitados · <button class="btn-link" id="limparResumo">limpar filtros</button>`
    : (E.lista.length ? `${E.lista.length} solicitações no total · ${matchMedia('(pointer: coarse)').matches ? 'toque num cartão para ver os detalhes e mover de etapa' : 'arraste os cartões entre as colunas ou clique num cartão para ver as ações'}` : '');
  const lr = $('#limparResumo'); if (lr) lr.onclick = limparFiltros;

  q.innerHTML = cols.map(c => {
    const itens = lista.filter(s => s.status === c.k);
    const soma = itens.reduce((a, s) => a + (c.k === 'concluida' ? (Number(s.valorRetido) || 0) : c.k === 'cancelada' ? (Number(s.valor) || 0) : saldoAReter(s)), 0);
    const rotSoma = c.k === 'concluida' ? 'retido' : c.k === 'cancelada' ? 'cancelado' : 'a reter';
    return `<section class="coluna" data-k="${c.k}" style="--c:${c.cor}" aria-label="${esc(c.nome)}">
      <div class="col-cab">
        <div class="col-tit"><h2><i></i>${esc(c.nome)}</h2><span class="col-qtd">${itens.length}</span></div>
        <div class="col-sub"><span>${esc(c.desc)}</span></div>
        <div class="col-sub"><span>${rotSoma}</span><b>${brl(soma)}</b></div>
      </div>
      <div class="col-lista">${itens.length ? itens.map(cartao).join('') : vazio(c, temFiltro)}</div>
    </section>`;
  }).join('');
  destacar.clear();
}

function vazio(c, temFiltro) {
  if (temFiltro) return `<div class="col-vazia">${icone('filtro')}Nenhuma solicitação nesta coluna com os filtros atuais.</div>`;
  const txt = {
    entrada: E.lista.length ? 'Nenhum pedido novo aguardando o Faturamento.' : 'Nenhuma solicitação ainda. Clique em "Nova solicitação" (ou tecle N) para registrar a primeira.',
    analise: 'Nada em análise no momento.', execucao: 'Nenhuma retenção em andamento.',
    concluida: 'As retenções efetivadas aparecem aqui.', cancelada: 'Nenhuma solicitação cancelada.',
  }[c.k];
  return `<div class="col-vazia">${icone(c.k === 'concluida' ? 'check' : c.k === 'cancelada' ? 'cancelar' : 'quadro')}${esc(txt)}</div>`;
}

function cartao(s) {
  const c = statusInfo(s.status);
  const hoje = hojeISO();
  const tags = [];
  const pr = prioridadeInfo(s.prioridade);
  if (s.prioridade === 'urgente') tags.push(`<span class="tag tag-urgente">${icone('bandeira')}Urgente</span>`);
  else if (s.prioridade === 'alta') tags.push(`<span class="tag tag-alta">${icone('bandeira')}Alta</span>`);
  if (atrasada(s, hoje)) tags.push(`<span class="tag tag-atraso" data-tip="${s.repasseData ? 'Data prevista do repasse' : 'Prazo'} ${dataBR(prazoEfetivo(s))} passou">${icone('alerta')}Atrasada</span>`);
  else if (semMovimentacao(s, E.config.diasSemMovimento)) tags.push(`<span class="tag tag-parado" data-tip="Sem mudança de coluna desde ${new Date(s.statusDesde || s.criadoEm).toLocaleDateString('pt-BR')}">${icone('relogio')}Parada há ${diasParada(s)}d</span>`);
  if (s.repasseData && ['entrada', 'analise', 'execucao'].includes(s.status)) tags.push(`<span class="tag ${repasseInsuficiente(s) ? 'tag-parado' : 'tag-repasse'}" data-tip="Repasse previsto${s.repassePeriodo ? ' ' + s.repassePeriodo : ''}${s.repasseValor ? ': ' + brl(s.repasseValor) + ' disponível' : ''}${repasseInsuficiente(s) ? ' (não cobre o saldo)' : ''}">${icone('calendario')}${esc(s.repasseCliente)} · ${dataBR(s.repasseData).slice(0, 5)}</span>`);
  tags.push(`<span class="tag">${esc(tipoNome(s.tipoDebito))}</span>`);
  if (s.grandeConta) tags.push(`<span class="tag tag-conta">${icone('predio')}${esc(s.grandeConta)}</span>`);
  if (s.status === 'concluida' && s.dataBaixa) tags.push(`<span class="tag tag-ok">${icone('check')}Baixado no Asaas</span>`);

  const retido = Number(s.valorRetido) || 0;
  const draggable = E.eu && ['admin', 'financeiro', 'faturamento'].includes(E.eu.perfil);
  return `<article class="cartao${destacar.has(s.id) ? ' recem' : ''}" tabindex="0" role="button" draggable="${draggable}" data-id="${esc(s.id)}" style="--c:${c.cor}" aria-label="${esc(numeroFmt(s.numero) + ', ' + s.franqueado + ', ' + brl(s.valor))}">
    <div class="c-topo"><span>${numeroFmt(s.numero)}</span><span>${dataBR(s.dataSolicitacao)}</span></div>
    <div class="c-nome">${esc(s.franqueado)}</div>
    <div class="c-uni"><span>${esc(s.unidade)}</span>${s.cidadeUf ? `<span>${esc(s.cidadeUf)}</span>` : ''}</div>
    <div class="c-valor"><b>${brl(s.valor)}</b>${retido ? `<small data-tip="Valor efetivamente retido">retido ${brl(retido)}</small>` : ''}</div>
    <div class="c-tags">${tags.join('')}</div>
    ${linhaRepasse(s)}
    <div class="c-rod"><span class="resp" data-tip="Responsável pela solicitação"><span class="mini-av">${esc(iniciais(s.responsavelNome))}</span>${esc(s.responsavelNome || '—')}</span><span data-tip="${esc((s.ultimaAcao || '') + ' — ' + (s.atualizadoPorNome || ''))}">${esc(relativo(s.atualizadoEm))}</span></div>
  </article>`;
}

// Linha "Próximo repasse" do cartão (planilha BASE-REPASSES), só nos pedidos abertos.
function linhaRepasse(s) {
  if (!['entrada', 'analise', 'execucao'].includes(s.status)) return '';
  const R = E.repasses;
  if (R.estado === 'off') return '';
  if (R.estado === 'carregando' && !R.lista.length) return `<div class="c-rep c-rep-vazio">${icone('calendario')}Buscando próximo repasse…</div>`;
  if (R.estado === 'erro' && !R.lista.length) return `<div class="c-rep c-rep-vazio" data-tip="Não foi possível ler a planilha de repasses agora">${icone('calendario')}Próximo repasse indisponível</div>`;
  const l = repassesDe(s);
  if (!l.length) return `<div class="c-rep c-rep-vazio" data-tip="Nenhum repasse com vencimento de hoje em diante na planilha do Faturamento">${icone('calendario')}Sem repasse futuro na planilha</div>`;
  const data = l[0].vencimento;
  const doDia = l.filter(r => r.vencimento === data);
  const outros = l.length - doDia.length;
  const tip = doDia.map(r => `${r.cliente}: período ${r.periodo}`).join(' · ') + (outros ? ` · mais ${outros} repasse(s) até ${dataBR(l[l.length - 1].vencimento)}` : '') + ` · planilha: ${l[0].franqueado}`;
  return `<div class="c-rep" data-tip="${esc(tip)}"><span class="c-rep-rot">${icone('calendario')}Próximo repasse · ${dataBR(data)}</span>
    ${doDia.slice(0, 4).map(r => `<span class="c-rep-lin"><b>${esc(r.cliente)}</b><span>${esc(r.periodo)}</span><span class="c-rep-val">${r.valor != null ? brl(r.valor) : '—'}</span></span>`).join('')}
    ${doDia.length > 4 ? `<span class="c-rep-per">+${doDia.length - 4} no mesmo dia</span>` : ''}${outros ? `<span class="c-rep-per">+${outros} depois desta data</span>` : ''}</div>`;
}

export const marcarDestaque = id => destacar.add(id);
