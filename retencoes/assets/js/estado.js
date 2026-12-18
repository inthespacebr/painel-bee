// Estado compartilhado entre as telas. Tudo que vem do servidor chega por aqui.
import { PADROES } from './config.js?v=20261218c';

export const E = {
  eu: null,            // { uid, nome, email, perfil, ativo }
  lista: [],           // solicitações
  mapa: new Map(),
  usuarios: [],
  config: { ...PADROES },
  recentes: [],
  repasses: [],        // próximos repasses por franqueado
  repassesCarregados: false,        // histórico global recente
  vista: 'quadro',
  filtros: { busca: '', status: [], de: '', ate: '', responsavel: '', cidade: '', tipo: '', valorMin: '', valorMax: '', atrasadas: false, paradas: false, canceladas: false, ordem: 'recentes' },
  kpiFiltro: null,
  novidades: [],
  carregado: false,
};

const ouvintes = new Set();
export const aoMudar = f => ouvintes.add(f);
export function mudou(o) { ouvintes.forEach(f => { try { f(o); } catch (e) { console.error(e); } }); }

export const nomeUsuario = uid => (E.usuarios.find(u => u.uid === uid) || {}).nome || '';
