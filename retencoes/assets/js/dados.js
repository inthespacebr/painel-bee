// Camada de dados: toda leitura e gravação no Firestore passa por aqui.
// Cada alteração de solicitação é gravada numa transação junto com o seu evento de histórico,
// com controle de versão (campo `versao`) para não sobrescrever a edição de outra pessoa.
import { fb } from './firebase.js?v=20261218c';
import { COL, PADROES, AVISO_SLACK_URL } from './config.js?v=20261218c';
import { STATUS_ABERTOS } from './regras.js?v=20261218c';

export class ConflitoError extends Error {
  constructor(atual) { super('Esta solicitação foi alterada por outra pessoa enquanto você editava.'); this.atual = atual; this.code = 'conflito'; }
}

// ---------- Autenticação ----------
export const entrar = (email, senha) => fb.signInWithEmailAndPassword(fb.auth, email, senha);
export const sair = () => fb.signOut(fb.auth);
export const redefinirSenha = email => fb.sendPasswordResetEmail(fb.auth, email);
export const observarAuth = cb => fb.onAuthStateChanged(fb.auth, cb);

// ---------- Perfil do usuário logado ----------
// No primeiro acesso cria o próprio cadastro como "pendente" (sem acesso a dados);
// um administrador libera e define o perfil na aba Usuários.
export async function garantirCadastro(user) {
  const ref = fb.doc(fb.db, COL.usuarios, user.uid);
  const snap = await fb.getDoc(ref);
  if (snap.exists()) return;
  const nome = (user.displayName || (user.email || '').split('@')[0] || 'Usuário')
    .replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  await fb.setDoc(ref, {
    nome, email: user.email || '', perfil: 'pendente', ativo: false,
    criadoEm: Date.now(),
  });
}
export function observarMeuCadastro(uid, cb, erro) {
  return fb.onSnapshot(fb.doc(fb.db, COL.usuarios, uid), s => cb(s.exists() ? { uid, ...s.data() } : null), erro);
}

// ---------- Leituras em tempo real ----------
export function observarSolicitacoes(cb, erro) {
  return fb.onSnapshot(fb.collection(fb.db, COL.solicitacoes), { includeMetadataChanges: true }, snap => {
    const lista = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    cb(lista, {
      doCache: snap.metadata.fromCache,
      pendente: snap.metadata.hasPendingWrites,
      mudancas: snap.docChanges().map(c => ({ tipo: c.type, id: c.doc.id, dados: c.doc.data() })),
    });
  }, erro);
}
// Movimentações dos últimos `dias` dias (alimenta a aba Atividade e o gráfico de movimentações).
export function observarHistoricoRecente(cb, erro, dias = 30, n = 500) {
  const desde = Date.now() - dias * 864e5;
  const q = fb.query(fb.collection(fb.db, COL.historico), fb.where('em', '>=', desde), fb.orderBy('em', 'desc'), fb.limit(n));
  return fb.onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))), erro);
}
export function observarHistoricoDe(solicitacaoId, cb, erro) {
  const q = fb.query(fb.collection(fb.db, COL.historico), fb.where('solicitacaoId', '==', solicitacaoId));
  return fb.onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.em - b.em)), erro);
}
export function observarUsuarios(cb, erro) {
  return fb.onSnapshot(fb.collection(fb.db, COL.usuarios), snap => cb(snap.docs.map(d => ({ uid: d.id, ...d.data() }))), erro);
}
export function observarConfig(cb) {
  return fb.onSnapshot(fb.doc(fb.db, COL.config, 'geral'),
    s => cb({ ...PADROES, ...(s.exists() ? s.data() : {}) }),
    () => cb({ ...PADROES }));
}

// ---------- Gravações ----------
// Modo "ver como" do administrador: a tela imita outro perfil e nenhuma gravação é feita.
export const modoVisualizacao = { ativo: false };
function bloquearSeVisualizacao() {
  if (modoVisualizacao.ativo) { const e = new Error('Modo "ver como": nada é gravado. Volte para Administrador para executar ações.'); e.code = 'visualizacao'; throw e; }
}
const assinatura = eu => ({ atualizadoPor: eu.uid, atualizadoPorNome: eu.nome, atualizadoEm: Date.now() });

function eventoBase(eu, solicitacaoId, numero) {
  return { solicitacaoId, numero, por: eu.uid, porNome: eu.nome, em: Date.now() };
}

// Aviso no Slack (sem bloquear a tela): manda o id e o login atual para o intermediário.
export async function avisarSlack(id) {
  if (!AVISO_SLACK_URL) return;
  try {
    const u = fb.auth.currentUser; if (!u) return;
    const idToken = await u.getIdToken();
    await fetch(AVISO_SLACK_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ id, idToken }) });
  } catch (e) { console.warn('Aviso no Slack não enviado:', e); }
}

export async function criarSolicitacao(dados, eu) {
  bloquearSeVisualizacao();
  const contadorRef = fb.doc(fb.db, COL.config, 'contador');
  const solRef = fb.doc(fb.collection(fb.db, COL.solicitacoes));
  const histRef = fb.doc(fb.collection(fb.db, COL.historico));
  await fb.runTransaction(fb.db, async tx => {
    const c = await tx.get(contadorRef);
    const numero = (c.exists() ? Number(c.data().ultimo) || 0 : 0) + 1;
    const agora = Date.now();
    tx.set(contadorRef, { ultimo: numero });
    tx.set(solRef, {
      ...dados, numero, status: 'entrada', versao: 1,
      repasseCliente: '', repassePeriodo: '', repasseData: '', repasseValor: null,
      valorRetido: null, dataExecucao: '', execucaoObs: '', dataBaixa: '', motivoCancelamento: '',
      criadoPor: eu.uid, criadoPorNome: eu.nome, criadoEm: agora, statusDesde: agora,
      ultimaAcao: 'Solicitação criada',
      atualizadoPor: eu.uid, atualizadoPorNome: eu.nome, atualizadoEm: agora,
    });
    tx.set(histRef, { ...eventoBase(eu, solRef.id, numero), em: agora, tipo: 'criacao', para: 'entrada', texto: 'Criou a solicitação' });
  });
  return solRef.id;
}

// Aplica uma alteração com controle de versão e grava o evento de histórico na mesma transação.
// `evento` = { tipo, texto, de?, para?, mudancas? }
export async function alterarSolicitacao(id, versaoEsperada, campos, evento, eu) {
  bloquearSeVisualizacao();
  const ref = fb.doc(fb.db, COL.solicitacoes, id);
  const histRef = fb.doc(fb.collection(fb.db, COL.historico));
  await fb.runTransaction(fb.db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Solicitação não encontrada.');
    const atual = snap.data();
    if (versaoEsperada != null && atual.versao !== versaoEsperada) throw new ConflitoError({ id, ...atual });
    const novo = { ...campos, ...assinatura(eu), versao: (atual.versao || 0) + 1, ultimaAcao: evento.texto };
    if (campos.status && campos.status !== atual.status) novo.statusDesde = novo.atualizadoEm;
    tx.update(ref, novo);
    tx.set(histRef, { ...eventoBase(eu, id, atual.numero), em: novo.atualizadoEm, ...evento });
  });
}

export async function atualizarUsuario(uid, campos, eu) {
  bloquearSeVisualizacao();
  await fb.updateDoc(fb.doc(fb.db, COL.usuarios, uid), { ...campos, alteradoPor: eu.uid, alteradoEm: Date.now() });
}
export async function salvarConfig(campos, eu) {
  bloquearSeVisualizacao();
  await fb.setDoc(fb.doc(fb.db, COL.config, 'geral'), { ...campos, alteradoPor: eu.uid, alteradoEm: Date.now() }, { merge: true });
}

// ---------- Próximos repasses (Faturamento) ----------
export function observarRepassesPrevistos(cb, erro) {
  return fb.onSnapshot(fb.collection(fb.db, COL.repasses), snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))), erro);
}
// Cria (sem id) ou altera um repasse previsto, com controle de versão. Nada é apagado:
// "remover" grava ativo = false e o registro continua no banco com quem removeu e quando.
export async function salvarRepassePrevisto(id, versaoEsperada, campos, eu) {
  bloquearSeVisualizacao();
  const agora = Date.now();
  if (!id) {
    const ref = fb.doc(fb.collection(fb.db, COL.repasses));
    await fb.setDoc(ref, {
      ...campos, ativo: true, versao: 1,
      criadoPor: eu.uid, criadoPorNome: eu.nome, criadoEm: agora,
      atualizadoPor: eu.uid, atualizadoPorNome: eu.nome, atualizadoEm: agora,
    });
    return ref.id;
  }
  const ref = fb.doc(fb.db, COL.repasses, id);
  await fb.runTransaction(fb.db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Repasse não encontrado.');
    const atual = snap.data();
    if (versaoEsperada != null && atual.versao !== versaoEsperada) throw new ConflitoError({ id, ...atual });
    tx.update(ref, { ...campos, versao: (atual.versao || 0) + 1, atualizadoPor: eu.uid, atualizadoPorNome: eu.nome, atualizadoEm: agora });
  });
  return id;
}

export const abertas = lista => lista.filter(s => STATUS_ABERTOS.includes(s.status));
