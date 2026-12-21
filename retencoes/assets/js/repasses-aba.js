// Aba "Repasses": repasses futuros da planilha BASE-REPASSES, por franqueado, cruzados com as
// retenções abertas. Mostra antes de abrir o cartão se o saldo a reter fica coberto e em que data.
import { E } from './estado.js?v=20261221d';
import { STATUS_ABERTOS, saldoAReter, numeroFmt } from './regras.js?v=20261221d';
import { $, $$, esc, brl, dataBR, icone } from './util.js?v=20261221d';
import { repassesDe, normalizar } from './repasses.js?v=20261221d';

let abrirDetalhe = () => {};
const abertos = new Set();
const F = { busca: '', soRetencao: true, franqueado: '', de: '', ate: '', atalho: 'tudo' };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function iniciarAbaRepasses(cb) {
  abrirDetalhe = cb.abrirDetalhe;
  // Liga só o que existir na página (evita travar se a página e o código forem publicados em momentos diferentes).
  const on = (sel, ev, f) => { const el = $(sel); if (el) el.addEventListener(ev, f); };
  on('#rpBusca', 'input', e => { F.busca = e.target.value; render(); });
  on('#rpSoRet', 'change', e => { F.soRetencao = e.target.checked; render(); });
  if ($('#rpSoRet')) $('#rpSoRet').checked = F.soRetencao;
  on('#rpFranq', 'change', e => { F.franqueado = e.target.value; render(); });
  on('#rpDe', 'change', e => { F.de = e.target.value; F.atalho = ''; render(); });
  on('#rpAte', 'change', e => { F.ate = e.target.value; F.atalho = ''; render(); });
  $$('#vRepasses [data-rp]').forEach(b => b.onclick = () => periodo(b.dataset.rp));
  on('#rpLimpar', 'click', () => {
    Object.assign(F, { busca: '', franqueado: '', de: '', ate: '', atalho: 'tudo', soRetencao: false });
    ['#rpBusca', '#rpFranq', '#rpDe', '#rpAte'].forEach(k => { const el = $(k); if (el) el.value = ''; });
    if ($('#rpSoRet')) $('#rpSoRet').checked = false;
    render();
  });
}

function periodo(k) {
  const h = new Date(); h.setHours(0, 0, 0, 0);
  const mais = n => { const d = new Date(h); d.setDate(d.getDate() + n); return iso(d); };
  if (k === 'hoje') { F.de = iso(h); F.ate = iso(h); }
  else if (k === '7') { F.de = iso(h); F.ate = mais(7); }
  else if (k === '15') { F.de = iso(h); F.ate = mais(15); }
  else if (k === 'mes') { F.de = iso(h); F.ate = iso(new Date(h.getFullYear(), h.getMonth() + 1, 0)); }
  else { F.de = ''; F.ate = ''; }
  F.atalho = k;
  if ($('#rpDe')) $('#rpDe').value = F.de; if ($('#rpAte')) $('#rpAte').value = F.ate;
  render();
}

// Lista de franqueados da planilha para o seletor (mantém a escolha atual).
function opcoesFranqueado() {
  const sel = $('#rpFranq'); if (!sel) return;
  const nomes = [...new Set((E.repasses.lista || []).map(r => r.franqueado))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const atual = sel.value;
  const html = '<option value="">Todos</option>' + nomes.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  if (sel.dataset.h !== String(nomes.length) + nomes.join('|').length) { sel.innerHTML = html; sel.dataset.h = String(nomes.length) + nomes.join('|').length; sel.value = nomes.includes(atual) ? atual : ''; F.franqueado = sel.value; }
}

// Agrupa os repasses por nome da planilha e liga cada retenção aberta ao(s) grupo(s) do seu franqueado.
function montar() {
  const grupos = new Map();
  const noPeriodo = r => (!F.de || r.vencimento >= F.de) && (!F.ate || r.vencimento <= F.ate);
  for (const r of (E.repasses.lista || []).filter(noPeriodo)) {
    if (!grupos.has(r.franqueado)) grupos.set(r.franqueado, { nome: r.franqueado, repasses: [], pedidos: [] });
    grupos.get(r.franqueado).repasses.push(r);
  }
  const semRepasse = [];
  for (const s of E.lista.filter(s => STATUS_ABERTOS.includes(s.status))) {
    const nomes = [...new Set(repassesDe(s).filter(noPeriodo).map(r => r.franqueado))];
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
  const el = $('#rpCorpo'); if (!el || !$('#rpResumo')) return;
  const R = E.repasses;
  if (R.estado === 'off') { el.innerHTML = '<p class="mudo">A leitura da planilha de repasses está desligada.</p>'; $('#rpResumo').innerHTML = ''; return; }
  if (R.estado === 'carregando' && !R.lista.length) { el.innerHTML = '<p class="mudo">Buscando os repasses na planilha do Faturamento…</p>'; return; }
  if (R.estado === 'erro' && !R.lista.length) { el.innerHTML = '<p class="mudo">Não foi possível ler a planilha de repasses agora. A tela tenta de novo em alguns minutos.</p>'; return; }

  opcoesFranqueado();
  $$('#vRepasses [data-rp]').forEach(b => b.classList.toggle('ativo', b.dataset.rp === F.atalho));
  const { lista, semRepasse } = montar();
  const base = F.franqueado ? lista.filter(g => g.nome === F.franqueado) : lista;
  const comRet = base.filter(g => g.pedidos.length);
  const cobertos = comRet.filter(g => g.cobreEm).length;
  $('#rpResumo').innerHTML = [
    ['Total a receber', brl(base.reduce((a, g) => a + g.total, 0)), `${base.reduce((a, g) => a + g.repasses.length, 0)} repasses de ${base.length} franqueado(s)`],
    ['Franqueados com retenção aberta', String(comRet.length + (F.franqueado ? 0 : new Set(semRepasse.map(s => normalizar(s.franqueado))).size)), `${brl(comRet.reduce((a, g) => a + g.saldo, 0) + (F.franqueado ? 0 : semRepasse.reduce((a, s) => a + saldoAReter(s), 0)))} a reter`],
    ['Cobertos pelos repasses', `${cobertos} de ${comRet.length + (F.franqueado ? 0 : semRepasse.length)}`, !F.franqueado && semRepasse.length ? `${semRepasse.length} pedido(s) sem repasse ${F.de || F.ate ? 'no período' : 'futuro'}` : 'todos com repasse'],
  ].map(([r, v, s]) => `<div class="kpi"><span class="kpi-rot">${r}</span><span class="kpi-val dinheiro">${esc(v)}</span><span class="kpi-sub">${esc(s)}</span></div>`).join('')
    + `<p class="mudo rp-atual">Planilha BASE-REPASSES · ${F.de || F.ate ? `vencimentos ${F.de ? 'de ' + dataBR(F.de) : ''}${F.ate ? ' até ' + dataBR(F.ate) : ''}` : 'vencimentos de hoje em diante'}${R.em ? ` · atualizado às ${new Date(R.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>`;

  const q = normalizar(F.busca);
  let mostrar = lista.filter(g => (!F.franqueado || g.nome === F.franqueado) && (!F.soRetencao || g.pedidos.length) && (!q || normalizar(g.nome).includes(q) || g.pedidos.some(s => normalizar(s.franqueado + ' ' + s.unidade).includes(q))));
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

  const semF = semRepasse.filter(s => !F.franqueado && (!q || normalizar(s.franqueado + ' ' + s.unidade).includes(q)));
  const sem = semF.length ? `<div class="painel rp-sem"><header><h2>Retenções abertas sem repasse ${F.de || F.ate ? 'no período' : 'futuro na planilha'}</h2><p>Nenhum repasse ${F.de || F.ate ? 'no período escolhido' : 'com vencimento de hoje em diante'} foi encontrado para estes franqueados (confira se o nome no pedido bate com o da planilha).</p></header>
    <div class="rp-sem-lista">${semF.map(s => `<button class="tag tag-atraso" data-abrir="${esc(s.id)}">${numeroFmt(s.numero)} · ${esc(s.franqueado)} · ${brl(saldoAReter(s))}</button>`).join(' ')}</div></div>` : '';

  el.innerHTML = sem + `<div class="painel"><div class="tabela-wrap"><table class="t rp-tab"><thead><tr>
      <th>Franqueado (planilha)</th><th>Próximo repasse</th><th class="dir">Total a receber</th><th>Retenções abertas</th><th class="dir">Saldo a reter</th><th>Cobertura</th></tr></thead>
      <tbody>${linhas || `<tr><td colspan="6" class="mudo">${F.soRetencao ? 'Nenhum franqueado com retenção aberta tem repasse com esses filtros. Desmarque "Só com retenção aberta" para ver todos.' : 'Nenhum repasse encontrado com esses filtros.'}</td></tr>`}</tbody></table></div></div>`;

  $$('#rpCorpo .rp-lin').forEach(tr => {
    const alterna = () => { const k = tr.dataset.k; abertos.has(k) ? abertos.delete(k) : abertos.add(k); render(); };
    tr.onclick = e => { if (!e.target.closest('[data-abrir]')) alterna(); };
    tr.onkeydown = e => { if (e.key === 'Enter') alterna(); };
  });
  $$('#vRepasses [data-abrir]').forEach(b => b.onclick = e => { e.stopPropagation(); abrirDetalhe(b.dataset.abrir); });
}
