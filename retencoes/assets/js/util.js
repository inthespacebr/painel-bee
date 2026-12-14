// Utilitários de interface: formatação pt-BR, DOM, avisos (toast), confirmações e ícones.

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL_CURTO = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
export const brl = n => BRL.format(Number(n) || 0);
export const brlCurto = n => (Math.abs(Number(n) || 0) < 10000 ? brl(n) : BRL_CURTO.format(Number(n) || 0));
export const inteiro = n => (Number(n) || 0).toLocaleString('pt-BR');

// "1.234,56" | "1234,56" | "1234.56" | "R$ 1.234,56" -> 1234.56
export function lerValor(s) {
  if (typeof s === 'number') return s;
  s = String(s || '').replace(/[^\d,.-]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
export const valorParaCampo = n => (n || n === 0) && Number.isFinite(Number(n))
  ? Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';

// Máscara monetária: o usuário digita só números e o campo mostra 1.234,56
export function mascaraMoeda(input) {
  input.addEventListener('input', () => {
    const dig = input.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12);
    if (!dig) { input.value = ''; return; }
    const n = Number(dig) / 100;
    input.value = n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  });
}

export const dataBR = iso => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : '—';
};
export const dataHora = ms => ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export function relativo(ms) {
  if (!ms) return '';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'agora';
  const m = Math.round(s / 60); if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24); return d === 1 ? 'ontem' : `há ${d} dias`;
}
export const iniciais = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();

// ---------- Avisos ----------
export function toast(msg, tipo = 'ok', ms = 4200) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  el.innerHTML = `${icone(tipo === 'erro' ? 'alerta' : tipo === 'aviso' ? 'info' : 'check')}<span>${esc(msg)}</span>`;
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('on'));
  setTimeout(() => { el.classList.remove('on'); setTimeout(() => el.remove(), 300); }, ms);
}

// Traduz erros do Firebase para mensagens compreensíveis.
export function mensagemErro(e) {
  const c = (e && e.code) || '';
  const mapa = {
    'permission-denied': 'Seu perfil não tem permissão para esta ação, ou o dado não passou na validação do servidor.',
    'unavailable': 'Sem conexão com o servidor. Verifique a internet e tente de novo.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'E-mail inválido.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos ou redefina a senha.',
    'auth/network-request-failed': 'Sem conexão com a internet.',
    'auth/user-disabled': 'Este usuário foi desativado.',
    'conflito': e && e.message,
    'visualizacao': e && e.message,
  };
  return mapa[c] || (e && e.message) || 'Erro inesperado.';
}

// ---------- Diálogo de confirmação (substitui confirm/prompt do navegador) ----------
export function confirmar({ titulo, texto = '', confirmar = 'Confirmar', perigo = false, campo = null }) {
  return new Promise(resolve => {
    const dlg = $('#dlgConfirma');
    $('#cfTitulo').textContent = titulo;
    $('#cfTexto').innerHTML = texto;
    const wrap = $('#cfCampoWrap'), inp = $('#cfCampo'), err = $('#cfErro');
    wrap.hidden = !campo; err.textContent = ''; inp.value = '';
    if (campo) { $('#cfCampoLabel').textContent = campo.label; inp.placeholder = campo.placeholder || ''; }
    const ok = $('#cfOk');
    ok.textContent = confirmar;
    ok.className = `btn ${perigo ? 'btn-perigo' : 'btn-pri'}`;
    const fechar = v => { dlg.close(); ok.onclick = null; $('#cfCancelar').onclick = null; dlg.onclose = null; resolve(v); };
    ok.onclick = () => {
      if (campo) {
        const v = inp.value.trim();
        if (v.length < (campo.min || 1)) { err.textContent = campo.erro || 'Preencha este campo.'; inp.focus(); return; }
        fechar(v);
      } else fechar(true);
    };
    $('#cfCancelar').onclick = () => fechar(campo ? null : false);
    dlg.onclose = () => resolve(campo ? null : false);
    dlg.showModal();
    (campo ? inp : ok).focus();
  });
}

// ---------- Ícones (traço 1.75, estilo linear consistente) ----------
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  filtro: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  alerta: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .8 3.2 2.700 3.700 5.5"/>',
  sair: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
  quadro: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="11" rx="1"/><rect x="17" y="4" width="4" height="7" rx="1"/>',
  grafico: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  atividade: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  copiar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  imprimir: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3"/><rect x="7" y="14" width="10" height="7"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
  seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  voltar: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  sino: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  nuvem: '<path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 9.5a4 4 0 0 1-1 8.5z"/>',
  nuvemOff: '<path d="M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 2-3M12 4.5A6 6 0 0 1 18 9.5a4 4 0 0 1 1.5 7.5M3 3l18 18"/>',
  dinheiro: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>',
  anexo: '<path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700l-8.5 8.5a1.700 1.700 0 0 1-2.400-2.400L14.500 7"/>',
  mensagem: '<path d="M4 5h16v11H9l-5 4z"/>',
  cancelar: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
  refazer: '<path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v5h5"/>',
  teclado: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  local: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.500"/>',
  predio: '<path d="M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2M17 13h.01M17 17h.01M2 21h20"/>',
  bandeira: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
};
export const icone = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`;

export function copiarTexto(t) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
  const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); return Promise.resolve(); } catch (e) { return Promise.reject(e); } finally { ta.remove(); }
}
