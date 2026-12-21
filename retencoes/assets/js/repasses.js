// Próximos repasses vindos da planilha BASE-REPASSES (Faturamento), por um script do Google.
// Só entram repasses com vencimento de hoje em diante (os passados já foram pagos).
import { E, mudou } from './estado.js?v=20261221c';
import { REPASSES_URL } from './config.js?v=20261221c';
import { fb } from './firebase.js?v=20261221c';

let timer = null;
const PALAVRAS_FRACAS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E']);

export const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const palavras = s => normalizar(s).split(' ').filter(p => p.length > 1 && !PALAVRAS_FRACAS.has(p));

export function iniciarRepasses() {
  if (!REPASSES_URL) { E.repasses = { lista: [], estado: 'off', em: null }; return; }
  carregar();
  clearInterval(timer);
  timer = setInterval(carregar, 10 * 60 * 1000);
}
export function pararRepasses() { clearInterval(timer); timer = null; }

async function carregar() {
  const u = fb && fb.auth.currentUser;
  if (!u) return;
  if (!E.repasses.lista.length) { E.repasses = { ...E.repasses, estado: 'carregando' }; mudou({ repasses: true }); }
  try {
    const idToken = await u.getIdToken();
    const r = await fetch(REPASSES_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ idToken }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.erro || 'resposta inválida');
    const hoje = j.hoje || '';
    E.repasses = { lista: (j.repasses || []).filter(x => !hoje || x.vencimento >= hoje), estado: 'ok', em: Date.now() };
  } catch (e) {
    console.warn('Repasses da planilha indisponíveis:', e);
    E.repasses = { ...E.repasses, estado: 'erro' };
  }
  mudou({ repasses: true });
}

// Repasses do franqueado de uma solicitação. Casa pelo nome: todas as palavras do nome
// digitado no quadro precisam aparecer no nome da planilha ("LUIZ FELIPE" casa com
// "LUIZ FELIPE RODRIGUES DA SILVA"). Se o franqueado tiver mais de uma unidade na planilha
// ("NOME - CIDADE"), prefere as linhas da cidade da unidade do pedido.
export function repassesDe(s) {
  const lista = E.repasses.lista || [];
  const alvo = palavras(s.franqueado);
  if (!alvo.length) return [];
  const casou = lista.filter(r => { const n = new Set(palavras(r.franqueado)); return alvo.every(p => n.has(p)); });
  const cidade = palavras(String(s.unidade || '').replace(/\d+/g, ''));
  if (cidade.length) {
    const daCidade = casou.filter(r => cidade.some(c => palavras(r.franqueado).includes(c)));
    if (daCidade.length) return daCidade;
  }
  return casou;
}
