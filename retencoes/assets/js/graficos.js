// Gráficos em SVG puro (sem biblioteca externa), discretos e com dica ao passar o mouse.
import { esc, brl, brlCurto, inteiro } from './util.js?v=20261218b';

const SOL = 'var(--serie-sol)', RET = 'var(--serie-ret)';

function vazio(el, txt) { el.innerHTML = `<div class="g-vazio">${esc(txt)}</div>`; }
function largura(el) { return Math.max(280, Math.floor(el.clientWidth || el.parentElement.clientWidth || 600)); }

// Escala "bonita" para o eixo Y
function escala(max, passos = 4) {
  if (max <= 0) return { topo: 1, marcas: [0, 1] };
  const bruto = max / passos, mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * mag).find(p => p >= bruto);
  const topo = Math.ceil(max / passo) * passo;
  const marcas = []; for (let v = 0; v <= topo + 1e-9; v += passo) marcas.push(v);
  return { topo, marcas };
}

function ligarDica(el, alvos, conteudo) {
  let tip = el.querySelector('.g-tip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'g-tip'; tip.hidden = true; el.appendChild(tip); }
  alvos.forEach(a => {
    const mostrar = ev => {
      tip.innerHTML = conteudo(a.dataset.i); tip.hidden = false;
      const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
      const x = (ev.clientX ?? (a.getBoundingClientRect().left + 10)) - r.left, y = (ev.clientY ?? a.getBoundingClientRect().top) - r.top;
      tip.style.left = Math.min(Math.max(4, x + 12), r.width - t.width - 4) + 'px';
      tip.style.top = Math.max(0, y - t.height - 12) + 'px';
      el.querySelectorAll('[data-hl]').forEach(g => g.style.opacity = g.dataset.hl === a.dataset.i ? 1 : .45);
    };
    a.addEventListener('mousemove', mostrar);
    a.addEventListener('focus', mostrar);
    const esconder = () => { tip.hidden = true; el.querySelectorAll('[data-hl]').forEach(g => g.style.opacity = 1); };
    a.addEventListener('mouseleave', esconder); a.addEventListener('blur', esconder);
  });
}

// 1) Evolução mensal: barras agrupadas, solicitado × retido
export function evolucao(el, meses) {
  if (!meses.length || meses.every(m => !m.sol && !m.ret)) return vazio(el, 'Sem solicitações no período.');
  const W = largura(el), H = 260, m = { t: 10, r: 8, b: 28, l: 64 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const { topo, marcas } = escala(Math.max(...meses.map(x => Math.max(x.sol, x.ret))));
  const gw = pw / meses.length, bw = Math.max(3, Math.min(26, (gw - 10) / 2));
  const y = v => m.t + ph - (v / topo) * ph;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução mensal: valor solicitado e valor retido">`;
  marcas.forEach(v => { s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linha)" stroke-width="1"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mudo2)" font-family="var(--mono)">${esc(brlCurto(v))}</text>`; });
  const passoRot = Math.ceil(meses.length / Math.floor(pw / 56));
  meses.forEach((mm, i) => {
    const x0 = m.l + i * gw + (gw - bw * 2 - 2) / 2;
    s += `<g data-hl="${i}">`;
    s += barra(x0, y(mm.sol), bw, m.t + ph - y(mm.sol), SOL);
    s += barra(x0 + bw + 2, y(mm.ret), bw, m.t + ph - y(mm.ret), RET);
    s += `</g>`;
    if (i % passoRot === 0) s += `<text x="${m.l + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--mudo)">${esc(mm.rot)}</text>`;
    s += `<rect data-i="${i}" class="alvo" x="${m.l + i * gw}" y="${m.t}" width="${gw}" height="${ph}" fill="transparent" tabindex="0"/>`;
  });
  s += `<line x1="${m.l}" x2="${W - m.r}" y1="${m.t + ph}" y2="${m.t + ph}" stroke="var(--linha-forte)"/></svg>`;
  el.innerHTML = `<div class="g-legenda"><span style="--c:${SOL}"><i></i>Solicitado</span><span style="--c:${RET}"><i></i>Retido</span></div>${s}`;
  ligarDica(el, [...el.querySelectorAll('.alvo')], i => {
    const x = meses[i];
    return `<b>${esc(x.rotLongo)}</b><br>Solicitado: <span class="num">${brl(x.sol)}</span> (${x.qtd} ${x.qtd === 1 ? 'pedido' : 'pedidos'})<br>Retido: <span class="num">${brl(x.ret)}</span>`;
  });
}
// Barra com topo arredondado (4px) e base reta, ancorada no eixo
function barra(x, y, w, h, cor) {
  if (h <= 0.5) return '';
  const r = Math.min(4, w / 2, h);
  return `<path d="M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z" fill="${cor}"/>`;
}

// 2) Quantidade por status: barras horizontais com rótulo direto
export function porStatus(el, itens) {
  const total = itens.reduce((a, b) => a + b.val, 0);
  if (!total) return vazio(el, 'Sem solicitações no período.');
  const W = largura(el), lin = 34, H = itens.length * lin + 4, rotW = 104, valW = 74;
  const pw = W - rotW - valW, max = Math.max(...itens.map(i => i.val));
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Solicitações por status">`;
  itens.forEach((it, i) => {
    const y = i * lin + 6, w = max ? (it.val / max) * pw : 0;
    s += `<g data-hl="${i}"><text x="0" y="${y + 15}" font-size="12.5" fill="var(--mudo)" font-weight="600">${esc(it.rot)}</text>`;
    s += `<rect x="${rotW}" y="${y + 2}" width="${pw}" height="18" rx="4" fill="var(--cinza-esc)"/>`;
    if (w > 0) s += `<rect x="${rotW}" y="${y + 2}" width="${Math.max(4, w)}" height="18" rx="4" fill="${it.cor}"/>`;
    s += `<text x="${W}" y="${y + 15}" text-anchor="end" font-size="12.5" fill="var(--texto)" font-family="var(--mono)">${inteiro(it.val)} · ${Math.round(it.val / total * 100)}%</text></g>`;
    s += `<rect data-i="${i}" class="alvo" x="0" y="${y}" width="${W}" height="${lin - 4}" fill="transparent" tabindex="0"/>`;
  });
  el.innerHTML = s + '</svg>';
  ligarDica(el, [...el.querySelectorAll('.alvo')], i => `<b>${esc(itens[i].rot)}</b><br>${inteiro(itens[i].val)} solicitações<br>Valor: <span class="num">${brl(itens[i].valor)}</span>`);
}

// 3) Pendente × concluído: barra única empilhada, com legenda e valores
export function pendenteConcluido(el, segs) {
  const total = segs.reduce((a, b) => a + b.val, 0);
  if (!total) return vazio(el, 'Sem valores no período.');
  const W = largura(el), H = 34;
  let x = 0, s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Valores pendentes e concluídos">`;
  const vis = segs.filter(g => g.val > 0);
  vis.forEach((g, i) => {
    const w = (g.val / total) * (W - (vis.length - 1) * 2);
    s += `<rect data-i="${segs.indexOf(g)}" class="alvo" x="${x}" y="4" width="${Math.max(2, w)}" height="26" rx="4" fill="${g.cor}" tabindex="0"/>`;
    x += w + 2;
  });
  s += '</svg>';
  const leg = segs.map(g => `<div class="pc-item"><span style="--c:${g.cor}"><i></i>${esc(g.rot)}</span><b class="num">${brl(g.val)}</b><small>${Math.round(g.val / total * 100)}%</small></div>`).join('');
  el.innerHTML = `${s}<div class="pc-leg">${leg}</div>
    <style>.pc-leg{display:grid;gap:8px;margin-top:14px}.pc-item{display:grid;grid-template-columns:1fr auto 44px;gap:10px;align-items:center;font-size:13px}
    .pc-item span{display:inline-flex;align-items:center;gap:8px;color:var(--mudo)}.pc-item i{width:10px;height:10px;border-radius:2px;background:var(--c)}
    .pc-item b{font-weight:600;color:var(--branco)}.pc-item small{color:var(--mudo2);text-align:right;font-family:var(--mono)}</style>`;
  ligarDica(el, [...el.querySelectorAll('.alvo')], i => `<b>${esc(segs[i].rot)}</b><br><span class="num">${brl(segs[i].val)}</span>`);
}

// 4) Movimentações por dia: colunas finas, uma série
export function movimentacoes(el, dias) {
  if (!dias.some(d => d.val)) return vazio(el, 'Nenhuma movimentação nos últimos 30 dias.');
  const W = largura(el), H = 150, m = { t: 8, r: 4, b: 24, l: 30 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const { topo, marcas } = escala(Math.max(...dias.map(d => d.val)), 3);
  const gw = pw / dias.length, bw = Math.max(3, Math.min(14, gw - 3));
  const y = v => m.t + ph - (v / topo) * ph;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Movimentações por dia">`;
  marcas.forEach(v => { s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linha)"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="var(--mudo2)" font-family="var(--mono)">${Math.round(v)}</text>`; });
  dias.forEach((d, i) => {
    const x = m.l + i * gw + (gw - bw) / 2;
    s += `<g data-hl="${i}">${barra(x, y(d.val), bw, m.t + ph - y(d.val), 'var(--amarelo)')}</g>`;
    if (i % 5 === 0 || i === dias.length - 1) s += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="var(--mudo)">${esc(d.rot)}</text>`;
    s += `<rect data-i="${i}" class="alvo" x="${m.l + i * gw}" y="${m.t}" width="${gw}" height="${ph}" fill="transparent"/>`;
  });
  el.innerHTML = s + `<line x1="${m.l}" x2="${W - m.r}" y1="${m.t + ph}" y2="${m.t + ph}" stroke="var(--linha-forte)"/></svg>`;
  ligarDica(el, [...el.querySelectorAll('.alvo')], i => `<b>${esc(dias[i].rotLongo)}</b><br>${dias[i].val} ${dias[i].val === 1 ? 'ação' : 'ações'}`);
}
