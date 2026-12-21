// Painel lateral de detalhe: dados, valores, ações permitidas ao perfil e linha do tempo.
import { E } from './estado.js?v=20261221d';
import { observarHistoricoDe } from './dados.js?v=20261221d';
import { STATUS, statusInfo, tipoNome, prioridadeInfo, numeroFmt, saldoAReter, atrasada, prazoEfetivo, repasseInsuficiente, semMovimentacao, diasParada, pode, podeMover, execucaoRegistrada, perfilNome } from './regras.js?v=20261221d';
import { $, esc, brl, dataBR, dataHora, icone, toast, copiarTexto, mensagemErro } from './util.js?v=20261221d';
import { moverPara, cancelar, reabrir, observar, registrarBaixa } from './acoes.js?v=20261221d';
import { abrirFormulario, abrirExecucao, abrirRepasse } from './formulario.js?v=20261221d';
import { repassesDe } from './repasses.js?v=20261221d';

let atualId = null, pararHist = null, historico = [], focoAnterior = null;

export function iniciarDetalhe() {
  $('#icFechar').innerHTML = icone('x');
  $('#dFechar').onclick = fecharDetalhe;
  $('#gavetaFundo').onclick = fecharDetalhe;
}
export const detalheAberto = () => !!atualId;

export function abrirDetalhe(id) {
  const s = E.mapa.get(id); if (!s) return;
  focoAnterior = document.activeElement;
  if (atualId !== id) {
    if (pararHist) pararHist();
    historico = [];
    atualId = id;
    pararHist = observarHistoricoDe(id, h => { historico = h; if (atualId === id) renderTempo(); },
      e => { $('#dTempo') && ($('#dTempo').innerHTML = `<li class="mudo">Não foi possível carregar o histórico: ${esc(mensagemErro(e))}</li>`); });
  }
  render();
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  $('#gavetaFundo').hidden = false;
  const g = $('#gaveta'); g.classList.add('aberta'); g.setAttribute('aria-hidden', 'false');
  setTimeout(() => $('#dFechar').focus(), 50);
}
export function fecharDetalhe() {
  if (!atualId) return;
  atualId = null; if (pararHist) { pararHist(); pararHist = null; }
  const g = $('#gaveta'); g.classList.remove('aberta'); g.setAttribute('aria-hidden', 'true');
  $('#gavetaFundo').hidden = true;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (focoAnterior && document.contains(focoAnterior)) focoAnterior.focus();
}
// Chamado quando os dados mudam no servidor: mantém o painel atualizado em tempo real.
export function atualizarDetalhe() {
  if (!atualId) return;
  if (!E.mapa.has(atualId)) { fecharDetalhe(); return; }
  const ativo = document.activeElement;
  if (ativo && ativo.id === 'dObsTxt' && ativo.value) return; // não apaga uma observação sendo digitada
  render();
}

function render() {
  const s = E.mapa.get(atualId), p = E.eu.perfil, st = statusInfo(s.status);
  $('#dNum').textContent = numeroFmt(s.numero);
  $('#dTitulo').textContent = s.franqueado;
  $('#dSub').textContent = [s.unidade, s.cidadeUf].filter(Boolean).join(' · ');

  const alertas = [];
  if (atrasada(s)) alertas.push(`<div class="d-alerta">${icone('alerta')}<span>${s.repasseData ? `Data prevista do repasse (${dataBR(s.repasseData)}) passou sem a retenção registrada.` : `Prazo de execução (${dataBR(s.prazo)}) vencido.`}</span></div>`);
  else if (semMovimentacao(s, E.config.diasSemMovimento)) alertas.push(`<div class="d-alerta info">${icone('relogio')}<span>Parada em "${esc(st.nome)}" há ${diasParada(s)} dias.</span></div>`);
  if (repasseInsuficiente(s) && ['entrada', 'analise', 'execucao'].includes(s.status)) alertas.push(`<div class="d-alerta info">${icone('alerta')}<span>O repasse previsto (${brl(s.repasseValor)}) não cobre o saldo a reter: faltam <b>${brl(saldoAReter(s) - Number(s.repasseValor))}</b>.</span></div>`);
  if (['analise'].includes(s.status) && !s.repasseData && p === 'faturamento') alertas.push(`<div class="d-alerta info">${icone('info')}<span>Registre o repasse previsto: de qual grande conta sai a retenção e quando ela é paga.</span></div>`);
  if (s.status === 'cancelada') alertas.push(`<div class="d-alerta">${icone('cancelar')}<span><b>Cancelada.</b> ${esc(s.motivoCancelamento)}</span></div>`);
  if (s.status === 'concluida' && !s.dataBaixa) alertas.push(`<div class="d-alerta info">${icone('info')}<span>Retenção concluída. Falta registrar a baixa dos boletos no Asaas (Financeiro).</span></div>`);

  // Ações conforme o perfil
  const acoes = [];
  if (pode.editarDados(p, s)) acoes.push(`<button class="btn" data-a="editar">${icone('editar')}Editar</button>`);
  if (pode.registrarRepasse(p, s)) acoes.push(`<button class="btn ${s.status === 'analise' && !s.repasseData ? 'btn-pri' : ''}" data-a="repasse">${icone('calendario')}${s.repasseData ? 'Alterar repasse previsto' : 'Registrar repasse previsto'}</button>`);
  if (pode.registrarExecucao(p, s)) acoes.push(`<button class="btn ${s.status === 'execucao' && !execucaoRegistrada(s) ? 'btn-pri' : ''}" data-a="execucao">${icone('dinheiro')}${execucaoRegistrada(s) ? 'Alterar execução' : 'Registrar execução'}</button>`);
  if (!['concluida', 'cancelada'].includes(s.status) && podeMover(p, s.status, 'concluida')) acoes.push(`<button class="btn btn-ok" data-a="concluir">${icone('check')}Concluir</button>`);
  if (pode.registrarBaixa(p, s)) acoes.push(`<label class="btn" data-tip="Data em que os boletos foram baixados no Asaas">${icone('calendario')}Baixa no Asaas <input type="date" id="dBaixa" value="${esc(s.dataBaixa || '')}" style="background:none;border:0;color:inherit;width:130px"></label>`);
  if (pode.cancelar(p, s)) acoes.push(`<button class="btn btn-perigo" data-a="cancelar">${icone('cancelar')}Cancelar</button>`);
  if (pode.reabrir(p, s)) acoes.push(`<button class="btn" data-a="reabrir">${icone('refazer')}Reabrir</button>`);
  acoes.push(`<button class="btn" data-a="copiar" data-tip="Copia um resumo para colar no Slack ou e-mail">${icone('copiar')}Copiar</button>`);
  acoes.push(`<button class="btn" data-a="imprimir">${icone('imprimir')}Imprimir</button>`);

  const destinos = ['entrada', 'analise', 'execucao'].filter(k => k !== s.status && podeMover(p, s.status, k) && !['concluida', 'cancelada'].includes(s.status));
  const mover = destinos.length ? `<div class="d-mover"><span>Mover para:</span>${destinos.map(k => `<button class="chip" data-mover="${k}">${esc(statusInfo(k).nome)}</button>`).join('')}</div>` : '';

  const campo = (rot, val, larga) => `<div class="${larga ? 'larga' : ''}"><dt>${rot}</dt><dd>${val || '—'}</dd></div>`;
  const anexos = (s.anexos || []).length
    ? `<div class="anexos">${s.anexos.map(a => `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${icone('anexo')}${esc(a.nome || a.url)}</a>`).join('')}</div>` : '';

  $('#dCorpo').innerHTML = `
    <div class="imprimir-cab"><b>Bee Delivery · Financeiro</b><span>Relatório da solicitação · impresso em ${dataHora(Date.now())}</span></div>
    <div class="d-status">
      <span class="pilula" style="--c:${st.cor}"><i></i>${esc(st.nome)}</span>
      <span class="tag">${esc(tipoNome(s.tipoDebito))}</span>
      ${s.prioridade !== 'normal' ? `<span class="tag ${s.prioridade === 'urgente' ? 'tag-urgente' : 'tag-alta'}">${esc(prioridadeInfo(s.prioridade).nome)}</span>` : ''}
      ${s.grandeConta ? `<span class="tag tag-conta">${icone('predio')}${esc(s.grandeConta)}</span>` : ''}
    </div>
    ${alertas.join('')}
    <div class="d-valores">
      <div><small>Valor solicitado</small><b>${brl(s.valor)}</b></div>
      <div><small>Valor retido</small><b>${s.valorRetido ? brl(s.valorRetido) : '—'}</b></div>
      <div class="saldo"><small>${s.status === 'concluida' ? 'Saldo não retido' : 'Saldo a reter'}</small><b>${s.status === 'cancelada' ? '—' : brl(saldoAReter(s))}</b></div>
    </div>
    <div class="d-acoes nao-imprimir">${acoes.join('')}</div>
    ${mover}
    ${secaoRepasses(s)}
    <section class="d-sec"><h3>Repasse previsto (Faturamento)</h3>${s.repasseData ? `<dl class="d-grade">
      ${campo('Grande conta / cliente', esc(s.repasseCliente))}${campo('Período do repasse', esc(s.repassePeriodo))}
      ${campo('Data prevista de pagamento', dataBR(s.repasseData))}${campo('Valor disponível', s.repasseValor ? brl(s.repasseValor) : '')}
    </dl>` : `<p class="mudo" style="margin:0;font-size:13px">Ainda não registrado. O Faturamento informa aqui de qual repasse sai a retenção e quando ele é pago.</p>`}</section>
    <section class="d-sec"><h3>Solicitação</h3><dl class="d-grade">
      ${campo('Franqueado', esc(s.franqueado))}${campo('Unidade', esc(s.unidade))}
      ${campo('Código da franquia', esc(s.codigoFranquia))}${campo('Cidade/UF', esc(s.cidadeUf))}
      ${campo('Data da solicitação', dataBR(s.dataSolicitacao))}${campo('Prazo para execução', s.repasseData ? `${dataBR(prazoEfetivo(s))} <span class="mudo">(data do repasse; original ${dataBR(s.prazo)})</span>` : dataBR(s.prazo))}
      ${campo('Responsável', esc(s.responsavelNome))}${campo('Ticket / aprovação', esc(s.ticket))}
      ${campo('Boletos a quitar', esc(s.boletos), true)}
      ${campo('Repasse de onde reter', esc(s.repasse), true)}
      ${s.restante ? campo('Restante ao franqueado', esc(s.restante), true) : ''}
      ${campo('Descrição / observações', esc(s.descricao), true)}
      ${anexos ? campo('Anexos', anexos, true) : ''}
    </dl></section>
    <section class="d-sec"><h3>Execução</h3><dl class="d-grade">
      ${campo('Valor retido', s.valorRetido ? brl(s.valorRetido) : '')}${campo('Data da retenção', dataBR(s.dataExecucao))}
      ${campo('Baixa no Asaas', dataBR(s.dataBaixa))}${campo('Status', esc(st.nome))}
      ${s.execucaoObs ? campo('Observação da execução', esc(s.execucaoObs), true) : ''}
    </dl></section>
    <section class="d-sec"><h3>Rastreabilidade</h3><dl class="d-grade">
      ${campo('Criada por', `${esc(s.criadoPorNome)} · ${dataHora(s.criadoEm)}`)}
      ${campo('Última movimentação', `${esc(s.atualizadoPorNome)} · ${dataHora(s.atualizadoEm)}<br><span class="mudo">${esc(s.ultimaAcao || '')}</span>`)}
    </dl></section>
    <section class="d-sec"><h3>Histórico completo</h3>
      ${pode.observar(p) ? `<div class="d-obs nao-imprimir"><textarea id="dObsTxt" placeholder="Adicionar observação ao histórico…" maxlength="2000" aria-label="Nova observação"></textarea><button class="btn" id="dObsBtn">${icone('mensagem')}Registrar</button></div>` : ''}
      <ol class="linha-tempo" id="dTempo" style="margin-top:12px"></ol>
    </section>`;
  renderTempo();
  ligarAcoes(s);
}

const COR_EVT = { repasse: '#4C9AFF', criacao: '#FFC400', status: '#4C9AFF', edicao: '#A1A1A1', execucao: '#B58CFF', conclusao: '#2FBF71', cancelamento: '#FF5A4F', observacao: '#767676', baixa: '#2FBF71', reabertura: '#FFD633' };
function renderTempo() {
  const el = $('#dTempo'); if (!el) return;
  if (!historico.length) { el.innerHTML = '<li class="mudo" style="padding-left:34px">Carregando histórico…</li>'; return; }
  el.innerHTML = historico.slice().reverse().map(h => `<li style="--c:${COR_EVT[h.tipo] || '#767676'}">
    <span class="lt-ponto"></span>
    <div class="lt-cab"><b>${esc(h.porNome)}</b><time>${dataHora(h.em)}</time></div>
    <div class="lt-txt">${esc(h.texto)}</div>
    ${(h.mudancas || []).length ? `<ul class="lt-mud">${h.mudancas.map(m => `<li>${esc(m.label)}: <s>${esc(fmtMud(m.campo, m.antes))}</s> → <ins>${esc(fmtMud(m.campo, m.depois))}</ins></li>`).join('')}</ul>` : ''}
  </li>`).join('');
}
function fmtMud(campo, v) {
  if (v === '' || v == null) return '(vazio)';
  if (['valor', 'valorRetido', 'repasseValor'].includes(campo)) return brl(v);
  if (['dataSolicitacao', 'prazo', 'dataExecucao', 'dataBaixa', 'repasseData'].includes(campo)) return dataBR(v);
  if (campo === 'tipoDebito') return tipoNome(v);
  if (campo === 'prioridade') return prioridadeInfo(v).nome;
  return v.length > 140 ? v.slice(0, 140) + '…' : v;
}

function ligarAcoes(s) {
  const c = $('#dCorpo');
  const id = s.id;
  c.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.a; s = E.mapa.get(id) || s;
    if (a === 'editar') abrirFormulario(s);
    else if (a === 'execucao') abrirExecucao(s, s.status === 'execucao');
    else if (a === 'repasse') abrirRepasse(s);
    else if (a === 'concluir') await moverPara(s, 'concluida', { abrirExecucao });
    else if (a === 'cancelar') await cancelar(s);
    else if (a === 'reabrir') await reabrir(s, 'entrada');
    else if (a === 'copiar') copiarTexto(resumo(s)).then(() => toast('Resumo copiado. Cole no Slack ou no e-mail.'), () => toast('Não foi possível copiar.', 'erro'));
    else if (a === 'imprimir') window.print();
  }));
  c.querySelectorAll('[data-mover]').forEach(b => b.addEventListener('click', () => moverPara(E.mapa.get(id) || s, b.dataset.mover, { abrirExecucao })));
  const baixa = $('#dBaixa');
  if (baixa) baixa.addEventListener('change', () => registrarBaixa(E.mapa.get(id) || s, baixa.value));
  const ob = $('#dObsBtn');
  if (ob) {
    const enviar = async () => { s = E.mapa.get(id) || s; const t = $('#dObsTxt'); const v = t.value; if (!v.trim()) { t.focus(); return; } ob.disabled = true; if (await observar(s, v)) t.value = ''; ob.disabled = false; };
    ob.onclick = enviar;
    $('#dObsTxt').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); } });
  }
}

function resumo(s) {
  return [
    `*${numeroFmt(s.numero)} · Retenção de repasse · ${statusInfo(s.status).nome}*`,
    `Franqueado: ${s.franqueado}`,
    `Unidade: ${s.unidade}${s.cidadeUf ? ' (' + s.cidadeUf + ')' : ''}`,
    `Valor a reter: ${brl(s.valor)}${s.valorRetido ? ` · retido: ${brl(s.valorRetido)}` : ''}`,
    `Tipo de débito: ${tipoNome(s.tipoDebito)}${s.grandeConta ? ' · Grande conta: ' + s.grandeConta : ''}`,
    s.boletos ? `Boletos:\n${s.boletos}` : '',
    s.repasse ? `Repasse de origem:\n${s.repasse}` : '',
    s.restante ? `Restante: ${s.restante}` : '',
    s.repasseData ? `Repasse previsto: ${s.repasseCliente}${s.repassePeriodo ? ' (' + s.repassePeriodo + ')' : ''}, pagamento em ${dataBR(s.repasseData)}${s.repasseValor ? ', ' + brl(s.repasseValor) + ' disponível' : ''}` : '',
    `Solicitada em ${dataBR(s.dataSolicitacao)} por ${s.responsavelNome}${s.prazo ? ' · prazo ' + dataBR(s.prazo) : ''}`,
    s.ticket ? `Ticket: ${s.ticket}` : '',
    `Link: ${location.origin}${location.pathname}#${s.id}`,
  ].filter(Boolean).join('\n');
}

// Próximos repasses do franqueado, lidos da planilha BASE-REPASSES (vencimento de hoje em diante).
function secaoRepasses(s) {
  const R = E.repasses;
  if (R.estado === 'off') return '';
  let corpo;
  if (R.estado === 'erro' && !R.lista.length) corpo = '<p class="mudo" style="margin:0;font-size:13px">Não foi possível ler a planilha de repasses agora.</p>';
  else if (R.estado === 'carregando' && !R.lista.length) corpo = '<p class="mudo" style="margin:0;font-size:13px">Buscando…</p>';
  else {
    const l = repassesDe(s);
    if (!l.length) corpo = '<p class="mudo" style="margin:0;font-size:13px">Nenhum repasse com vencimento de hoje em diante na planilha do Faturamento.</p>';
    else {
      const nomes = new Set(l.map(r => r.franqueado));
      const tot = l.reduce((a, r) => a + (Number(r.valor) || 0), 0);
      corpo = `<div class="tabela-wrap"><table class="t t-rep"><thead><tr><th>Vencimento</th><th>Cliente</th><th>Período</th>${nomes.size > 1 ? '<th>Franqueado</th>' : ''}<th class="n">Valor</th></tr></thead><tbody>
        ${l.map(r => `<tr><td>${dataBR(r.vencimento)}</td><td>${esc(r.cliente)}</td><td>${esc(r.periodo)}</td>${nomes.size > 1 ? `<td>${esc(r.franqueado)}</td>` : ''}<td class="n">${r.valor != null ? brl(r.valor) : '—'}</td></tr>`).join('')}
        <tr class="tot"><td colspan="${nomes.size > 1 ? 4 : 3}">Total a receber</td><td class="n">${brl(tot)}</td></tr></tbody></table></div>
        ${nomes.size === 1 ? `<p class="mudo" style="margin:6px 0 0;font-size:12px">Na planilha: ${esc([...nomes][0])}</p>` : ''}`;
    }
  }
  return `<section class="d-sec"><h3>Próximos repasses (planilha do Faturamento)</h3>${corpo}</section>`;
}
