// Faixa "PRÓXIMO REPASSE" no topo do quadro: só grande conta, data e valor.
// Quem preenche é o Faturamento (o administrador também pode); os demais perfis só consultam.
import { E } from './estado.js?v=20261221b';
import * as D from './dados.js?v=20261221b';
import { $, $$, esc, brl, dataBR, lerValor, valorParaCampo, mascaraMoeda, toast, mensagemErro, icone } from './util.js?v=20261221b';

const podeEditar = () => E.eu && ['admin', 'faturamento'].includes(E.eu.perfil);

export function iniciarProximo() {
  $('#pxAdd').onclick = () => { adicionarLinha(); };
  $('#frmProximo').addEventListener('submit', salvar);
  $('#dlgProximo').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#frmProximo').requestSubmit(); } });
}

export function renderProximo() {
  const el = $('#proximo');
  if (!el || !E.eu) return;
  const P = E.proximo;
  if (P.erro && !podeEditar()) { el.hidden = true; return; }
  el.hidden = false;
  const itens = [...(P.itens || [])].sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const corpo = P.erro
    ? `<span class="px-vazio">Campo indisponível: as regras do Firebase ainda não liberam este campo.</span>`
    : itens.length
      ? itens.map(i => `<span class="px-item"><b>${esc(i.grandeConta)}</b><span class="px-data">${esc(dataBR(i.data))}</span><span class="px-valor">${brl(i.valor)}</span></span>`).join('')
      : `<span class="px-vazio">Nenhum repasse informado.</span>`;
  el.innerHTML = `<span class="px-rot"><span class="ponto"></span>Próximo repasse</span><div class="px-itens">${corpo}</div>`
    + (podeEditar() && !P.erro ? `<button class="btn btn-peq" id="pxEditar">${icone('editar')}${itens.length ? 'Editar' : 'Informar'}</button>` : '');
  const b = $('#pxEditar'); if (b) b.onclick = abrir;
}

function abrir() {
  $('#pxLinhas').innerHTML = '';
  $('#pxErro').textContent = '';
  const itens = [...(E.proximo.itens || [])].sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (itens.length) itens.forEach(adicionarLinha); else adicionarLinha();
  $('#dlgProximo').showModal();
  const p = $('#pxLinhas input'); if (p) p.focus();
}

function adicionarLinha(i = {}) {
  const div = document.createElement('div');
  div.className = 'px-linha';
  div.innerHTML = `<label class="campo"><span>Grande conta</span><input name="grandeConta" maxlength="60" list="listaContas" placeholder="Ex.: RD Saúde" value="${esc(i.grandeConta || '')}"></label>
    <label class="campo"><span>Data</span><input type="date" name="data" value="${esc(i.data || '')}"></label>
    <label class="campo"><span>Valor</span><div class="moeda"><i>R$</i><input name="valor" inputmode="numeric" placeholder="0,00" value="${esc(valorParaCampo(i.valor))}"></div></label>
    <button type="button" class="btn-ic px-rem" aria-label="Remover" data-tip="Remover">${icone('x')}</button>`;
  mascaraMoeda(div.querySelector('[name=valor]'));
  div.querySelector('.px-rem').onclick = () => div.remove();
  $('#pxLinhas').appendChild(div);
}

async function salvar(e) {
  e.preventDefault();
  $('#pxErro').textContent = '';
  const itens = [];
  for (const l of $$('#pxLinhas .px-linha')) {
    const grandeConta = l.querySelector('[name=grandeConta]').value.trim();
    const data = l.querySelector('[name=data]').value;
    const vTxt = l.querySelector('[name=valor]').value;
    if (!grandeConta && !data && !vTxt) continue; // linha vazia é ignorada
    const valor = lerValor(vTxt);
    if (!grandeConta || !data || !(valor > 0)) { $('#pxErro').textContent = 'Preencha grande conta, data e valor em todas as linhas (ou remova a linha).'; return; }
    itens.push({ grandeConta, data, valor });
  }
  if (itens.length > 15) { $('#pxErro').textContent = 'No máximo 15 repasses.'; return; }
  const b = $('#pxSalvar'); b.disabled = true;
  try {
    await D.salvarProximoRepasse(itens, E.eu);
    $('#dlgProximo').close();
    toast(itens.length ? 'Próximo repasse atualizado.' : 'Próximo repasse limpo.');
  } catch (err) { $('#pxErro').textContent = mensagemErro(err); }
  finally { b.disabled = false; }
}
