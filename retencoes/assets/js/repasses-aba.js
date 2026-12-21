// Aba "Repasses": repasses futuros da planilha BASE-REPASSES, por franqueado, cruzados com as
// retenções abertas. Mostra antes de abrir o cartão se o saldo a reter fica coberto e em que data.
import { E } from './estado.js?v=20261221c';
import { STATUS_ABERTOS, saldoAReter, numeroFmt } from './regras.js?v=20261221c';
import { $, $$, esc, brl, dataBR, icone } from './util.js?v=20261221c';
import { repassesDe, normalizar } from './repasses.js?v=20261221c';

let abrirDetalhe = () => {};
const abertos = new Set();
const F = { busca: '', soRetencao: true };

export function iniciarAbaRepasses(cb) {
  abrirDetalhe = cb.abrirDetalhe;
  $('#rpBusca').addEventListener('input', e => { F.busca = e.target.value; render(); });
  $('#rpSoRet').addEventListener('change', e => { F.soRetencao = e.target.checked; render(); });
  $('#rpSoRet').checked = F.soRetencao;
}

// Agrupa os repasses por nome da planilha e liga cada retenção aberta ao(s) grupo(s) do seu franqueado.
function montar() {
  const grupos = new Map();
  for (const r of E.repasses.lista || []) {
    if (!grupos.has(r.franqueado)) grupos.set(r.franqueado, { nome: r.franqueado, repasses: [], pedidos: [] });
    grupos.get(r.franqueado).repasses.push(r);
  }
  const semRepasse = [];
  for (const s of E.lista.filter(s => STATUS_ABERTOS.includes(s.status))) {
    const nomes = [...new Set(repassesDe(s).map(r => r.franqueado))];
    if (!nomes.length) { semRepasse.push(s); continue; }
    // Franqueado com mais de um nome na planilha: o pedido fica no primeiro (mais próximo vencimento).
    grupos.get(nomes[0]).pedidos.push(s);
    nomes.slice(1).forEach(n => grupos.get(n).relacionados = (grupos.get(n).relacionados || []).concat(s));
  }
  const lista = [...grupos.values()].map(g => {
    g.repasses.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    g.total = g.repasses.reduce((a, r) => a + (Number(r.valor) || 0), 0);
    g.saldo = g.pedidos.reduce((a, s) => a + saldoAReter(s), 0);
    const prox = g.repasses[0] ? g.repasses[0].vencimento : '';
    g.proxData = prox;
    g.proxValor = g.repasses.filter(r => r.vencimento === prox).reduce((a, r) => a + (Number(r.valor) || 0), 0);
    // Data em que o acumulado dos repasses alcança o saldo a reter.
    let ac = 0; g.cobreEm = '';
    if (g.saldo > 0) for (const r of g.repasses) { ac += Number(r.valor) || 0; if (ac + 0.005 >= g.saldo) { g.cobreEm = r.vencimento; break; } }
    return g;
  });
  return { lista, semRepasse };
}

function cobertura(g) {
  if (!g.saldo) return '<span class="mudo">—</span>';
  if (g.proxValor + 0.005 >= g.saldo) return `<span class="tag tag-ok" data-tip="O repasse de ${dataBR(g.proxData)} sozinho cobre o saldo a reter">${icone('check')}Cobre no próximo</span>`;
  if (g.cobreEm) return `<span class="tag tag-parado" data-tip="Somando os repasses até ${dataBR(g.cobreEm)}, o saldo fica coberto">${icone('relogio')}Cobre até ${dataBR(g.cobreEm).slice(0, 5)}</span>`;
  return `<span class="tag tag-atraso" data-tip="Todos os repasses futuros somados não alcançam o saldo a reter">${icone('alerta')}Não cobre · falta ${brl(g.saldo - g.total)}</span>`;
}

export function render() {
  const el = $('#rpCorpo'); if (!el) return;
  const R = E.repasses;
  if (R.estado === 'off') { el.innerHTML = '<p class="mudo">A leitura da planilha de repasses está desligada.</p>'; $('#rpResumo').innerHTML = ''; return; }
  if (R.estado === 'carregando' && !R.lista.length) { el.innerHTML = '<p class="mudo">Buscando os repasses na planilha do Faturamento…</p>'; return; }
  if (R.estado === 'erro' && !R.lista.length) { el.innerHTML = '<p class="mudo">Não foi possível ler a planilha de repasses agora. A tela tenta de novo em alguns minutos.</p>'; return; }

  const { lista, semRepasse } = montar();
  const comRet = lista.filter(g => g.pedidos.length);
  const cobertos = comRet.filter(g => g.cobreEm).length;
  $('#rpResumo').innerHTML = [
    ['Total a receber', brl(lista.reduce((a, g) => a + g.total, 0)), `${(R.lista || []).length} repasses de ${lista.length} franqueados`],
    ['Franqueados com retenção aberta', String(comRet.length + new Set(semRepasse.map(s => normalizar(s.franqueado))).size), `${brl(comRet.reduce((a, g) => a + g.saldo, 0) + semRepasse.reduce((a, s) => a + saldoAReter(s), 0))} a reter`],
    ['Cobertos pelos repasses', `${cobertos} de ${comRet.length + semRepasse.length}`, semRepasse.length ? `${semRepasse.length} pedido(s) sem repasse futuro` : 'todos com repasse futuro'],
  ].map(([r, v, s]) => `<div class="kpi"><span class="kpi-rot">${r}</span><span class="kpi-val dinheiro">${esc(v)}</span><span class="kpi-sub">${esc(s)}</span></div>`).join('')
    + `<p class="mudo rp-atual">Planilha BASE-REPASSES · vencimentos de hoje em diante${R.em ? ` · atualizado às ${new Date(R.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>`;

  const q = normalizar(F.busca);
  let mostrar = lista.filter(g => (!F.soRetencao || g.pedidos.length) && (!q || normalizar(g.nome).includes(q) || g.pedidos.some(s => normalizar(s.franqueado + ' ' + s.unidade).includes(q))));
  mostrar.sort((a, b) => (b.pedidos.length > 0) - (a.pedidos.length > 0) || a.proxData.localeCompare(b.proxData) || b.total - a.total);

  const linhas = mostrar.map(g => {
    const k = g.nome, aberto = abertos.has(k);
    const peds = g.pedidos.map(s => `<button class="tag tag-ret" data-abrir="${esc(s.id)}" data-tip="${esc(s.unidade)} · saldo a reter ${brl(saldoAReter(s))}">${numeroFmt(s.numero)} · ${brl(saldoAReter(s))}</button>`).join(' ');
    let det = '';
    if (aberto) {
      let ac = 0, marcou = false;
      det = `<tr class="rp-det"><td colspan="6"><table class="t t-rep"><thead><tr><th>Vencimento</th><th>Cliente</th><th>Período</th><th class="n">Valor</th><th class="n">Acumulado</th>${g.saldo ? '<th></th>' : ''}</tr></thead><tbody>
        ${g.repasses.map(r => { ac += Number(r.valor) || 0; const aqui = g.saldo && !marcou && ac + 0.005 >= g.saldo; if (aqui) marcou = true;
          return `<tr${aqui ? ' class="rp-cobre"' : ''}><td>${dataBR(r.vencimento)}</td><td>${esc(r.cliente)}</td><td>${esc(r.periodo)}</td><td class="n">${r.valor != null ? brl(r.valor) : '—'}</td><td class="n">${brl(ac)}</td>${g.saldo ? `<td>${aqui ? `<span class="tag tag-ok">${icone('check')}cobre o saldo aqui</span>` : ''}</td>` : ''}</tr>`; }).join('')}
      </tbody></table></td></tr>`;
    }
    return `<tr class="rp-lin${aberto ? ' aberto' : ''}" data-k="${esc(k)}" tabindex="0">
      <td><span class="rp-nome"><span class="rp-seta">${icone('seta')}</span><b>${esc(g.nome)}</b></span></td>
      <td>${g.proxData ? `${dataBR(g.proxData)} <span class="mono rp-val">${brl(g.proxValor)}</span>` : '—'}</td>
      <td class="dir">${brl(g.total)} <small class="mudo">(${g.repasses.length})</small></td>
      <td>${peds || '<span class="mudo">—</span>'}</td>
      <td class="dir">${g.saldo ? brl(g.saldo) : '—'}</td>
      <td>${cobertura(g)}</td></tr>${det}`;
  }).join('');

  const sem = semRepasse.length ? `<div class="painel rp-sem"><header><h2>Retenções abertas sem repasse futuro na planilha</h2><p>Nenhum repasse com vencimento de hoje em diante foi encontrado para estes franqueados (confira se o nome no pedido bate com o da planilha).</p></header>
    <div class="rp-sem-lista">${semRepasse.map(s => `<button class="tag tag-atraso" data-abrir="${esc(s.id)}">${numeroFmt(s.numero)} · ${esc(s.franqueado)} · ${brl(saldoAReter(s))}</button>`).join(' ')}</div></div>` : '';

  el.innerHTML = sem + `<div class="painel"><div class="tabela-wrap"><table class="t rp-tab"><thead><tr>
      <th>Franqueado (planilha)</th><th>Próximo repasse</th><th class="dir">Total a receber</th><th>Retenções abertas</th><th class="dir">Saldo a reter</th><th>Cobertura</th></tr></thead>
      <tbody>${linhas || `<tr><td colspan="6" class="mudo">${F.soRetencao ? 'Nenhum franqueado com retenção aberta tem repasse futuro. Desmarque "Só com retenção aberta" para ver todos.' : 'Nenhum repasse encontrado.'}</td></tr>`}</tbody></table></div></div>`;

  $$('#rpCorpo .rp-lin').forEach(tr => {
    const alterna = () => { const k = tr.dataset.k; abertos.has(k) ? abertos.delete(k) : abertos.add(k); render(); };
    tr.onclick = e => { if (!e.target.closest('[data-abrir]')) alterna(); };
    tr.onkeydown = e => { if (e.key === 'Enter') alterna(); };
  });
  $$('#vRepasses [data-abrir]').forEach(b => b.onclick = e => { e.stopPropagation(); abrirDetalhe(b.dataset.abrir); });
}
