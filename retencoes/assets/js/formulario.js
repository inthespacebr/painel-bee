// Formulário de nova solicitação / edição e diálogo de registro da execução.
import { E } from './estado.js?v=20261218c';
import { criarSolicitacao, avisarSlack } from './dados.js?v=20261218c';
import { gravar, sincronia } from './acoes.js?v=20261218c';
import { TIPOS_DEBITO, PRIORIDADES, validarSolicitacao, validarExecucao, validarRepasse, diferencas, hojeISO, somarDiasUteis, pode, numeroFmt, saldoAReter } from './regras.js?v=20261218c';
import { $, $$, esc, brl, icone, toast, mensagemErro, mascaraMoeda, lerValor, valorParaCampo, confirmar, dataBR } from './util.js?v=20261218c';
import { mudou } from './estado.js?v=20261218c';
import { marcarDestaque } from './quadro.js?v=20261218c';

let editando = null, execAlvo = null, repAlvo = null, sujo = false;
const CAMPOS = ['franqueado', 'codigoFranquia', 'unidade', 'cidadeUf', 'grandeConta', 'valor', 'tipoDebito', 'prioridade', 'boletos', 'repasse', 'restante', 'dataSolicitacao', 'prazo', 'responsavelUid', 'ticket', 'descricao'];

export function iniciarFormulario() {
  const f = $('#frmSol');
  f.tipoDebito.innerHTML = '<option value="">Selecione…</option>' + TIPOS_DEBITO.map(t => `<option value="${t.k}">${esc(t.nome)}</option>`).join('');
  f.prioridade.innerHTML = PRIORIDADES.map(p => `<option value="${p.k}">${esc(p.nome)}</option>`).join('');
  mascaraMoeda(f.valor);
  mascaraMoeda($('#frmExec').valorRetido);
  mascaraMoeda($('#frmRepasse').repasseValor);
  $('#frmRepasse').addEventListener('submit', e => { e.preventDefault(); salvarRepasse(); });
  $('#frmRepasse').repasseValor.addEventListener('input', avisoRepasse);
  $('#rLimpar').onclick = limparRepasse;
  $$('[data-ic]').forEach(el => { el.innerHTML = icone(el.dataset.ic); });
  $$('[data-fechar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  $('#addAnexo').onclick = () => addAnexo();
  f.addEventListener('input', () => { sujo = true; });
  f.dataSolicitacao.addEventListener('change', () => {
    if (!editando && f.dataSolicitacao.value && !f.prazo.dataset.mexido) f.prazo.value = somarDiasUteis(f.dataSolicitacao.value, E.config.diasUteisPrazo);
  });
  f.prazo.addEventListener('input', () => { f.prazo.dataset.mexido = '1'; });
  f.addEventListener('submit', e => { e.preventDefault(); salvar(); });
  f.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); salvar(); } });
  $('#dlgForm').addEventListener('cancel', async e => { if (sujo) { e.preventDefault(); if (await confirmar({ titulo: 'Descartar o que foi preenchido?', confirmar: 'Descartar', perigo: true })) { sujo = false; $('#dlgForm').close(); } } });

  const fe = $('#frmExec');
  fe.addEventListener('submit', e => { e.preventDefault(); salvarExecucao(); });
}

function addAnexo(a = { nome: '', url: '' }) {
  const d = document.createElement('div');
  d.className = 'anexo-linha';
  d.innerHTML = `<input placeholder="Descrição (ex.: Comprovante)" maxlength="80" value="${esc(a.nome)}" aria-label="Descrição do anexo">
    <input placeholder="https://…" maxlength="1000" value="${esc(a.url)}" aria-label="Link do anexo" inputmode="url">
    <button type="button" class="btn-ic" aria-label="Remover link">${icone('x')}</button>`;
  d.querySelector('button').onclick = () => { d.remove(); sujo = true; };
  $('#anexosLista').appendChild(d);
}

function preencherResponsaveis(sel, atual) {
  const ativos = E.usuarios.filter(u => u.ativo && ['admin', 'financeiro', 'faturamento'].includes(u.perfil));
  if (atual && !ativos.some(u => u.uid === atual.uid)) ativos.push(atual);
  sel.innerHTML = ativos.sort((a, b) => a.nome.localeCompare(b.nome)).map(u => `<option value="${esc(u.uid)}">${esc(u.nome)}</option>`).join('');
}

function atualizarSugestoes() {
  const uniq = k => [...new Set(E.lista.map(s => s[k]).filter(Boolean))].sort();
  $('#listaFranqueados').innerHTML = uniq('franqueado').map(v => `<option value="${esc(v)}">`).join('');
  $('#listaUnidades').innerHTML = uniq('unidade').map(v => `<option value="${esc(v)}">`).join('');
  $('#listaContas').innerHTML = [...new Set(['RD Saúde', 'Pague Menos', 'Americanas', 'Drogaria Globo', 'Extrafarma', 'DPSP', ...uniq('grandeConta')])].map(v => `<option value="${esc(v)}">`).join('');
}

export function abrirFormulario(s = null) {
  if (!s && !pode.criar(E.eu.perfil)) { toast('Seu perfil não cria solicitações. Quem cria é o Financeiro.', 'aviso'); return; }
  if (s && !pode.editarDados(E.eu.perfil, s)) { toast('Os dados só podem ser editados enquanto a solicitação está na Entrada (ou por um administrador).', 'aviso', 5500); return; }
  editando = s; sujo = false;
  const f = $('#frmSol');
  f.reset(); delete f.prazo.dataset.mexido;
  $$('[aria-invalid]', f).forEach(el => el.removeAttribute('aria-invalid'));
  $$('.msg-erro', f).forEach(el => el.remove());
  $('#formErro').textContent = '';
  $('#anexosLista').innerHTML = '';
  atualizarSugestoes();
  preencherResponsaveis(f.responsavelUid, s ? { uid: s.responsavelUid, nome: s.responsavelNome } : E.eu);
  if (s) {
    $('#fTitulo').textContent = `Editar ${numeroFmt(s.numero)}`;
    $('#formSalvar').textContent = 'Salvar alterações';
    CAMPOS.forEach(c => { if (f[c]) f[c].value = c === 'valor' ? valorParaCampo(s.valor) : (s[c] ?? ''); });
    f.prazo.dataset.mexido = '1';
    (s.anexos || []).forEach(addAnexo);
  } else {
    $('#fTitulo').textContent = 'Nova solicitação de retenção';
    $('#formSalvar').textContent = 'Criar solicitação';
    f.dataSolicitacao.value = hojeISO();
    f.prazo.value = somarDiasUteis(hojeISO(), E.config.diasUteisPrazo);
    f.prioridade.value = 'normal';
    f.responsavelUid.value = E.eu.uid;
  }
  $('#dlgForm').showModal();
  f.franqueado.focus();
}

function lerForm() {
  const f = $('#frmSol'), o = {};
  CAMPOS.forEach(c => { o[c] = (f[c].value || '').trim(); });
  o.valor = lerValor(o.valor);
  o.responsavelNome = (E.usuarios.find(u => u.uid === o.responsavelUid) || (editando && editando.responsavelUid === o.responsavelUid ? { nome: editando.responsavelNome } : E.eu)).nome;
  o.anexos = $$('#anexosLista .anexo-linha').map(l => { const [n, u] = l.querySelectorAll('input'); return { nome: n.value.trim() || 'Anexo', url: u.value.trim() }; }).filter(a => a.url);
  o.cidadeUf = padronizarCidade(o.cidadeUf);
  return o;
}

function mostrarErros(erros) {
  const f = $('#frmSol');
  $$('.msg-erro', f).forEach(el => el.remove());
  $$('[aria-invalid]', f).forEach(el => el.removeAttribute('aria-invalid'));
  const ks = Object.keys(erros);
  ks.forEach(k => {
    const el = k === 'anexos' ? $('#anexosLista') : f[k];
    if (!el) return;
    const alvo = k === 'valor' ? el.closest('.moeda') : el;
    alvo.setAttribute('aria-invalid', 'true');
    const m = document.createElement('span'); m.className = 'msg-erro'; m.textContent = erros[k];
    (k === 'valor' ? alvo : el).insertAdjacentElement('afterend', m);
  });
  if (ks.length) { $('#formErro').textContent = `Corrija ${ks.length === 1 ? 'o campo destacado' : `os ${ks.length} campos destacados`}.`; (f[ks[0]] || $('#anexosLista')).focus?.(); }
  return ks.length === 0;
}

async function salvar() {
  const o = lerForm();
  if (!mostrarErros(validarSolicitacao(o))) return;
  const btn = $('#formSalvar'); btn.disabled = true;
  sincronia.pendentes++; mudou({ sync: true });
  try {
    if (!editando) {
      const id = await criarSolicitacao(o, E.eu);
      avisarSlack(id);
      marcarDestaque(id);
      toast(`Solicitação criada para ${o.franqueado} (${brl(o.valor)}). Ela já aparece na Entrada para o Faturamento.`, 'ok', 5000);
    } else {
      const atual = E.mapa.get(editando.id) || editando;
      if (atual.versao !== editando.versao) {
        $('#formErro').textContent = `Enquanto você editava, ${atual.atualizadoPorNome || 'outra pessoa'} alterou esta solicitação (${atual.ultimaAcao || 'alteração'}). Nada foi salvo. Feche e abra de novo para editar a versão atual.`;
        return;
      }
      if (!pode.editarDados(E.eu.perfil, atual)) { $('#formErro').textContent = 'A solicitação saiu da Entrada e não pode mais ser editada pelo seu perfil. Nada foi salvo.'; return; }
      const mud = diferencas(editando, o);
      if (!mud.length) { toast('Nada foi alterado.', 'aviso'); $('#dlgForm').close(); return; }
      const ok = await gravar(editando, o, { tipo: 'edicao', texto: `Editou ${mud.map(m => m.label.toLowerCase()).join(', ')}`, mudancas: mud }, 'Alterações salvas.');
      if (!ok) return;
    }
    sujo = false;
    $('#dlgForm').close();
  } catch (e) {
    console.error(e);
    $('#formErro').textContent = 'Não foi possível salvar: ' + mensagemErro(e);
  } finally { btn.disabled = false; sincronia.pendentes--; mudou({ sync: true }); }
}

// ---------- Execução ----------
export function abrirExecucao(s, concluir = false) {
  if (!pode.registrarExecucao(E.eu.perfil, s)) { toast('Quem registra a execução é o Faturamento, com a solicitação em análise ou em execução.', 'aviso', 5500); return; }
  execAlvo = s;
  const f = $('#frmExec'); f.reset();
  $('#execErro').textContent = '';
  $$('.msg-erro', f).forEach(el => el.remove());
  $('#eResumo').innerHTML = `${esc(numeroFmt(s.numero))} · <b>${esc(s.franqueado)}</b> · solicitado <b class="num">${brl(s.valor)}</b>${s.repasse ? `<br>Repasse indicado: ${esc(s.repasse)}` : ''}`;
  f.valorRetido.value = valorParaCampo(s.valorRetido || s.valor);
  f.dataExecucao.value = s.dataExecucao || hojeISO();
  f.execucaoObs.value = s.execucaoObs || '';
  const podeConcluir = s.status === 'execucao' || (E.eu.perfil === 'admin' && s.status !== 'concluida');
  $('#eConcluirWrap').hidden = !podeConcluir;
  f.concluir.checked = podeConcluir && concluir;
  $('#dlgExec').showModal();
  f.valorRetido.focus(); f.valorRetido.select();
}

async function salvarExecucao() {
  const f = $('#frmExec'), s = execAlvo;
  const o = { valorRetido: lerValor(f.valorRetido.value), dataExecucao: f.dataExecucao.value, execucaoObs: f.execucaoObs.value.trim() };
  const erros = validarExecucao(o, s.valor);
  $$('.msg-erro', f).forEach(el => el.remove());
  for (const [k, m] of Object.entries(erros)) {
    const el = k === 'valorRetido' ? f[k].closest('.moeda') : f[k];
    const sp = document.createElement('span'); sp.className = 'msg-erro'; sp.textContent = m; el.insertAdjacentElement('afterend', sp);
  }
  if (Object.keys(erros).length) return;
  const concluir = f.concluir.checked && !$('#eConcluirWrap').hidden;
  const saldo = saldoAReter({ valor: s.valor, valorRetido: o.valorRetido });
  if (concluir && saldo > 0) {
    const ok = await confirmar({ titulo: 'Retenção parcial', texto: `Foram retidos <b>${brl(o.valorRetido)}</b> de <b>${brl(s.valor)}</b>. Ao concluir, o saldo de <b>${brl(saldo)}</b> fica registrado como não retido.`, confirmar: 'Concluir mesmo assim' });
    if (!ok) return;
  }
  const mud = diferencas(s, o, ['valorRetido', 'dataExecucao', 'execucaoObs']);
  const campos = { ...o };
  let texto = `Registrou a execução: retido ${brl(o.valorRetido)} em ${o.dataExecucao.split('-').reverse().join('/')}`;
  if (s.valorRetido) texto = `Alterou a execução: retido ${brl(o.valorRetido)} em ${o.dataExecucao.split('-').reverse().join('/')}`;
  if (concluir) { campos.status = 'concluida'; texto += ' e concluiu a solicitação'; }
  const ok = await gravar(s, campos, { tipo: concluir ? 'conclusao' : 'execucao', de: s.status, para: concluir ? 'concluida' : s.status, texto, mudancas: mud },
    concluir ? `${numeroFmt(s.numero)} concluída.` : 'Execução registrada.');
  if (ok) { marcarDestaque(s.id); $('#dlgExec').close(); }
}

// "teresina - pi" -> "Teresina/PI"; "são josé dos campos/sp" -> "São José dos Campos/SP"
function padronizarCidade(v) {
  const m = String(v || '').trim().match(/^(.+?)\s*[-\/]\s*([A-Za-z]{2})$/);
  if (!m) return String(v || '').trim();
  const minus = ['da', 'das', 'de', 'do', 'dos', 'e'];
  const cidade = m[1].toLowerCase().split(/\s+/).map((w, i) => i && minus.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return `${cidade}/${m[2].toUpperCase()}`;
}

// ---------- Repasse previsto (Faturamento) ----------
export function abrirRepasse(s) {
  if (!pode.registrarRepasse(E.eu.perfil, s)) { toast('Quem registra o repasse previsto é o Faturamento, com o pedido em aberto.', 'aviso', 5500); return; }
  repAlvo = s;
  const f = $('#frmRepasse'); f.reset();
  $('#repErro').textContent = '';
  $$('.msg-erro', f).forEach(el => el.remove());
  $('#rResumo').innerHTML = `${esc(numeroFmt(s.numero))} · <b>${esc(s.franqueado)}</b> · a reter <b class="num">${brl(saldoAReter(s))}</b>${s.repasse ? `<br>Indicado pelo Financeiro: ${esc(s.repasse)}` : ''}`;
  f.repasseCliente.value = s.repasseCliente || s.grandeConta || '';
  f.repassePeriodo.value = s.repassePeriodo || '';
  f.repasseData.value = s.repasseData || '';
  f.repasseValor.value = s.repasseValor ? valorParaCampo(s.repasseValor) : '';
  $('#rLimpar').hidden = !s.repasseData;
  atualizarSugestoes();
  avisoRepasse();
  $('#dlgRepasse').showModal();
  f.repasseCliente.focus();
}
function avisoRepasse() {
  if (!repAlvo) return;
  const v = lerValor($('#frmRepasse').repasseValor.value), saldo = saldoAReter(repAlvo), el = $('#rAviso');
  el.hidden = !(Number.isFinite(v) && v > 0 && v < saldo);
  if (!el.hidden) el.innerHTML = `${icone('alerta')}<span>O repasse não cobre o valor: faltam <b>${brl(saldo - v)}</b>. A diferença precisará de outro repasse.</span>`;
}
async function salvarRepasse() {
  const f = $('#frmRepasse'), s = E.mapa.get(repAlvo.id) || repAlvo;
  const v = lerValor(f.repasseValor.value);
  const o = { repasseCliente: f.repasseCliente.value.trim(), repassePeriodo: f.repassePeriodo.value.trim(), repasseData: f.repasseData.value, repasseValor: Number.isFinite(v) ? v : null };
  const erros = validarRepasse(o);
  $$('.msg-erro', f).forEach(el => el.remove());
  for (const [k, m] of Object.entries(erros)) {
    const el = k === 'repasseValor' ? f[k].closest('.moeda') : f[k];
    const sp = document.createElement('span'); sp.className = 'msg-erro'; sp.textContent = m; el.insertAdjacentElement('afterend', sp);
  }
  if (Object.keys(erros).length) return;
  const mud = diferencas(s, o, ['repasseCliente', 'repassePeriodo', 'repasseData', 'repasseValor']);
  if (!mud.length) { $('#dlgRepasse').close(); return; }
  const texto = `${s.repasseData ? 'Alterou' : 'Registrou'} o repasse previsto: ${o.repasseCliente}${o.repassePeriodo ? ' (' + o.repassePeriodo + ')' : ''}, pagamento em ${dataBR(o.repasseData)}${o.repasseValor ? ', ' + brl(o.repasseValor) + ' disponível' : ''}`;
  const ok = await gravar(s, o, { tipo: 'repasse', texto, mudancas: mud }, 'Repasse previsto registrado.');
  if (ok) { marcarDestaque(s.id); $('#dlgRepasse').close(); }
}
async function limparRepasse() {
  const s = E.mapa.get(repAlvo.id) || repAlvo;
  const motivo = await confirmar({ titulo: 'Remover o repasse previsto?', texto: 'O prazo do pedido volta a ser o definido pelo Financeiro.', confirmar: 'Remover', perigo: true, campo: { label: 'Motivo *', min: 3, erro: 'Informe o motivo.' } });
  if (!motivo) return;
  const o = { repasseCliente: '', repassePeriodo: '', repasseData: '', repasseValor: null };
  const ok = await gravar(s, o, { tipo: 'repasse', texto: `Removeu o repasse previsto: ${motivo}`, mudancas: diferencas(s, o, Object.keys(o)) }, 'Repasse previsto removido.');
  if (ok) $('#dlgRepasse').close();
}
