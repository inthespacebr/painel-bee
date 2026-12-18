// Aba "Próximos repasses": o Faturamento (Samuel) registra os próximos repasses de cada franqueado
// (data de vencimento, grande conta e valor). Todos os perfis com leitura consultam e veem, para cada
// repasse, quais solicitações abertas do quadro ele consegue cobrir, o que sobra e o que falta.
import { E, mudou } from './estado.js?v=20261218c';
import { salvarRepassePrevisto, ConflitoError } from './dados.js?v=20261218c';
import { sincronia } from './acoes.js?v=20261218c';
import { coberturaRepasses, validarRepassePrevisto, pode, numeroFmt, tipoNome, hojeISO, semAcento, chaveFranqueado } from './regras.js?v=20261218c';
import { abrirDetalhe } from './detalhe.js?v=20261218c';
import { $, $$, esc, brl, dataBR, icone, toast, mensagemErro, mascaraMoeda, lerValor, valorParaCampo, confirmar, dataHora } from './util.js?v=20261218c';

let alvo = null; // repasse em edição (null = novo)
let mostrarVencidos = false;
const CAMPOS = ['franqueado', 'unidade', 'grandeConta', 'periodo', 'data', 'valor', 'obs'];

const diaSemana = iso => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
};
const edita = () => pode.editarRepassesPrevistos(E.eu && E.eu.perfil);

export function iniciarRepasses() {
  const f = $('#frmRepPrev');
  mascaraMoeda(f.valor);
  f.addEventListener('submit', e => { e.preventDefault(); salvar(); });
  $('#rpNovo').onclick = () => abrir();
  $('#rpRemover').onclick = remover;
  $('#rpBusca').addEventListener('input', () => render());
  $('#rpVencidos').addEventListener('change', e => { mostrarVencidos = e.target.checked; render(); });
  $('#rpNovo').innerHTML = icone('plus') + 'Novo repasse';
}

export function render() {
  const el = $('#rpLista');
  $('#rpNovo').hidden = !edita();
  $('#rpQuemEdita').textContent = edita()
    ? 'Você pode cadastrar, corrigir e remover repasses.'
    : 'Somente o Faturamento cadastra e altera os repasses. Aqui você consulta.';
  if (!E.carregado || !E.repassesCarregados) { el.innerHTML = '<p class="mudo rp-vazio"><span class="spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;vertical-align:middle"></span> Carregando…</p>'; return; }

  const hoje = hojeISO();
  const q = semAcento(($('#rpBusca').value || '').trim());
  let grupos = coberturaRepasses(E.repasses, E.lista, { hoje, incluirVencidos: mostrarVencidos });
  if (q) grupos = grupos.filter(g => semAcento(`${g.franqueado} ${g.repasses.map(r => `${r.unidade} ${r.grandeConta}`).join(' ')} ${g.pedidos.map(p => `${p.s.unidade} ${numeroFmt(p.s.numero)}`).join(' ')}`).includes(q));

  const comRepasse = grupos.filter(g => g.repasses.length);
  const semRepasse = grupos.filter(g => !g.repasses.some(r => !r.vencido) && g.pedidos.length);

  const tot = comRepasse.reduce((t, g) => t + g.totalPrevisto, 0);
  $('#rpResumo').innerHTML = comRepasse.length || semRepasse.length
    ? `<b>${comRepasse.filter(g => g.totalPrevisto > 0).length}</b> franqueado(s) com repasse previsto · <b class="num">${brl(tot)}</b> a receber` +
      (semRepasse.length ? ` · <span class="rp-txt-alerta">${semRepasse.length} franqueado(s) com retenção aberta e sem repasse informado</span>` : '')
    : '';

  if (!comRepasse.length && !semRepasse.length) {
    el.innerHTML = `<div class="painel rp-vazio">${q ? 'Nada encontrado para a busca.' : edita()
      ? 'Nenhum repasse cadastrado ainda. Clique em <b>Novo repasse</b> e informe data de vencimento, grande conta e valor.'
      : 'Nenhum repasse cadastrado ainda. Quando o Faturamento informar os próximos repasses, eles aparecem aqui.'}</div>`;
    return;
  }

  el.innerHTML = comRepasse.map(g => cartaoGrupo(g, hoje)).join('') +
    (semRepasse.length ? `<section class="painel rp-sem"><header><h2>Retenções abertas sem repasse informado</h2>
      <p>Franqueados com solicitação aberta no quadro e nenhum próximo repasse cadastrado</p></header>
      <ul class="rp-sem-lista">${semRepasse.map(g => `<li><b>${esc(g.franqueado)}</b><span class="num">${brl(g.totalAReter)}</span>
        <small>${g.pedidos.map(p => esc(numeroFmt(p.s.numero))).join(', ')}</small></li>`).join('')}</ul></section>` : '');

  $$('#rpLista [data-edit]').forEach(b => b.onclick = () => abrir(E.repasses.find(r => r.id === b.dataset.edit)));
  $$('#rpLista [data-ret]').forEach(b => b.onclick = () => abrirDetalhe(b.dataset.ret));
}

function cartaoGrupo(g, hoje) {
  let sit;
  if (!g.pedidos.length) sit = `<span class="rp-sit rp-sit-neutra">Sem retenção aberta no quadro</span>`;
  else if (g.falta > 0.004) sit = `<span class="rp-sit rp-sit-falta">Falta ${brl(g.falta)}</span>`;
  else sit = `<span class="rp-sit rp-sit-ok">Cobre tudo${g.sobra > 0.004 ? ` · sobra ${brl(g.sobra)}` : ''}</span>`;

  let primeiro = true;
  const linhas = g.repasses.map(r => {
    const rotulo = r.vencido ? 'Repasse vencido' : primeiro ? 'Próximo repasse' : 'Repasse seguinte';
    if (!r.vencido) primeiro = false;
    const cobre = r.vencido
      ? '<span class="mudo">Data já passou: não entra no cálculo.</span>'
      : r.cobre.length
        ? r.cobre.map(c => `<button class="rp-cobre" data-ret="${esc(c.s.id)}" data-tip="${esc(`${tipoNome(c.s.tipoDebito)} · ${c.s.unidade}${c.s.boletos ? ' · ' + c.s.boletos.split('\n')[0] : ''}`)}">
            <b>${esc(numeroFmt(c.s.numero))}</b> ${esc(tipoNome(c.s.tipoDebito))} <span class="num">${brl(c.valor)}</span>${c.integral ? '<i class="rp-ok">quita</i>' : `<i class="rp-parcial">parcial de ${brl(c.saldo)}</i>`}</button>`).join('')
          + (r.sobra > 0.004 ? `<span class="rp-sobra">Sobra <span class="num">${brl(r.sobra)}</span></span>` : '')
        : g.pedidos.length ? '<span class="mudo">Já coberto pelos repasses anteriores.</span>' : `<span class="mudo">Livre: <span class="num">${brl(r.valor)}</span></span>`;
    const tip = `Cadastrado por ${r.criadoPorNome} em ${dataHora(r.criadoEm)}${r.versao > 1 ? ` · última alteração por ${r.atualizadoPorNome} em ${dataHora(r.atualizadoEm)}` : ''}`;
    return `<li class="rp-linha ${r.vencido ? 'rp-vencido' : ''}">
      <div class="rp-frase" data-tip="${esc(tip)}">
        <span class="rp-rot">${rotulo}</span>
        <span class="rp-data num">${dataBR(r.data)} <small>${esc(diaSemana(r.data))}</small></span>
        <span class="rp-conta">${esc(r.grandeConta)}${r.periodo ? ` <small>${esc(r.periodo)}</small>` : ''}</span>
        <span class="rp-valor num">${brl(r.valor)}</span>
        ${edita() ? `<button class="btn-ic rp-editar" data-edit="${esc(r.id)}" aria-label="Editar repasse">${icone('editar')}</button>` : ''}
      </div>
      ${r.unidade || r.obs ? `<p class="rp-obs">${r.unidade ? esc(r.unidade) : ''}${r.unidade && r.obs ? ' · ' : ''}${r.obs ? esc(r.obs) : ''}</p>` : ''}
      <div class="rp-cobertura"><span class="rp-cob-rot">Cobre</span>${cobre}</div>
    </li>`;
  }).join('');

  return `<article class="painel rp-grupo">
    <header class="rp-cab">
      <div><h2>${esc(g.franqueado)}</h2>
        <p class="mudo">Previsto <b class="num">${brl(g.totalPrevisto)}</b> · A reter no quadro <b class="num">${brl(g.totalAReter)}</b>${g.pedidos.length ? ` (${g.pedidos.length} ${g.pedidos.length > 1 ? 'solicitações' : 'solicitação'})` : ''}</p></div>
      ${sit}
    </header>
    <ol class="rp-lista">${linhas}</ol>
  </article>`;
}

// ---------- Formulário ----------
function sugestoes() {
  const uniq = arr => [...new Set(arr.filter(Boolean).map(s => s.trim()))].sort((a, b) => a.localeCompare(b));
  $('#rpListaFranq').innerHTML = uniq([...E.lista.map(s => s.franqueado), ...E.repasses.map(r => r.franqueado)]).map(v => `<option value="${esc(v)}">`).join('');
  $('#listaContas').innerHTML = uniq(['RD Saúde', 'Pague Menos', 'Americanas', 'Drogaria Globo', 'Extrafarma', 'DPSP', ...E.lista.map(s => s.grandeConta), ...E.repasses.map(r => r.grandeConta)]).map(v => `<option value="${esc(v)}">`).join('');
  $('#rpListaUni').innerHTML = uniq([...E.lista.map(s => s.unidade), ...E.repasses.map(r => r.unidade)]).map(v => `<option value="${esc(v)}">`).join('');
}

export function abrir(r = null) {
  if (!edita()) { toast('Somente o Faturamento cadastra e altera os repasses.', 'aviso'); return; }
  alvo = r;
  const f = $('#frmRepPrev');
  f.reset(); sugestoes();
  $('#rpTitulo').textContent = r ? 'Editar repasse' : 'Novo repasse';
  $('#rpRemover').hidden = !r;
  $('#rpErro').textContent = '';
  $$('#frmRepPrev .msg-erro').forEach(m => m.remove());
  if (r) {
    CAMPOS.forEach(k => { if (k !== 'valor') f[k].value = r[k] || ''; });
    f.valor.value = valorParaCampo(r.valor);
  }
  $('#dlgRepPrev').showModal();
  setTimeout(() => (r ? f.data : f.franqueado).focus(), 30);
}

function lerForm() {
  const f = $('#frmRepPrev');
  return {
    franqueado: f.franqueado.value.trim(), unidade: f.unidade.value.trim(), grandeConta: f.grandeConta.value.trim(),
    periodo: f.periodo.value.trim(), data: f.data.value, valor: lerValor(f.valor.value), obs: f.obs.value.trim(),
  };
}

async function salvar() {
  const f = $('#frmRepPrev');
  const o = lerForm();
  // Mesma grafia do franqueado do quadro, para o cruzamento com as solicitações funcionar.
  const igual = E.lista.find(s => chaveFranqueado(s.franqueado) === chaveFranqueado(o.franqueado));
  if (igual) o.franqueado = igual.franqueado.trim();
  const erros = validarRepassePrevisto(o);
  $$('#frmRepPrev .msg-erro').forEach(m => m.remove());
  if (Object.keys(erros).length) {
    for (const [k, msg] of Object.entries(erros)) {
      const campo = f[k].closest('.campo'); const p = document.createElement('span'); p.className = 'msg-erro'; p.textContent = msg; campo.appendChild(p);
    }
    f[Object.keys(erros)[0]].focus();
    return;
  }
  const btn = $('#rpSalvar'); btn.disabled = true;
  sincronia.pendentes++; mudou({ sync: true });
  try {
    await salvarRepassePrevisto(alvo && alvo.id, alvo && alvo.versao, o, E.eu);
    toast(alvo ? 'Repasse atualizado.' : `Repasse de ${brl(o.valor)} em ${dataBR(o.data)} cadastrado para ${o.franqueado}.`);
    $('#dlgRepPrev').close();
  } catch (e) {
    $('#rpErro').textContent = e instanceof ConflitoError
      ? 'Este repasse foi alterado por outra pessoa enquanto você editava. Feche e abra de novo para ver a versão atual.'
      : mensagemErro(e);
  } finally { btn.disabled = false; sincronia.pendentes--; mudou({ sync: true }); }
}

async function remover() {
  if (!alvo) return;
  const ok = await confirmar({
    titulo: 'Remover este repasse?',
    texto: `${alvo.franqueado} · ${dataBR(alvo.data)} · ${alvo.grandeConta} · ${brl(alvo.valor)}. Ele sai da lista, mas o registro fica guardado com quem removeu e quando.`,
    confirmar: 'Remover', perigo: true,
  });
  if (!ok) return;
  sincronia.pendentes++; mudou({ sync: true });
  try {
    await salvarRepassePrevisto(alvo.id, alvo.versao, { ativo: false }, E.eu);
    toast('Repasse removido da lista.');
    $('#dlgRepPrev').close();
  } catch (e) { $('#rpErro').textContent = e instanceof ConflitoError ? 'Este repasse foi alterado por outra pessoa. Feche e abra de novo.' : mensagemErro(e); }
  finally { sincronia.pendentes--; mudou({ sync: true }); }
}
