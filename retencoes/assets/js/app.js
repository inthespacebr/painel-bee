// Ponto de entrada: login, perfil, assinaturas em tempo real, cabeçalho, indicadores, abas e atalhos.
import { iniciarFirebase } from './firebase.js?v=20261221a';
import { APP_VERSAO } from './config.js?v=20261221a';
import * as D from './dados.js?v=20261221a';
import { E, aoMudar, mudou } from './estado.js?v=20261221a';
import { indicadores, perfilNome, numeroFmt, statusInfo, pode, STATUS_ABERTOS } from './regras.js?v=20261221a';
import { $, $$, esc, brl, inteiro, icone, iniciais, toast, mensagemErro, relativo, dataHora, confirmar } from './util.js?v=20261221a';
import { sincronia } from './acoes.js?v=20261221a';
import * as Q from './quadro.js?v=20261221a';
import { iniciarFormulario, abrirFormulario, abrirExecucao } from './formulario.js?v=20261221a';
import { iniciarDetalhe, abrirDetalhe, fecharDetalhe, atualizarDetalhe, detalheAberto } from './detalhe.js?v=20261221a';
import * as R from './relatorios.js?v=20261221a';
import * as U from './usuarios.js?v=20261221a';
import { baixarPlanilha, linhasSolicitacoes } from './exportar.js?v=20261221a';
import { iniciarProximo, renderProximo } from './proximo.js?v=20261221a';

const telas = ['telaCarregando', 'telaErro', 'telaLogin', 'telaPendente', 'app'];
const mostrar = id => telas.forEach(t => { $('#' + t).hidden = t !== id; });
let assinaturas = [], appIniciado = false, primeiraCarga = true, online = navigator.onLine, doCache = false, pararCadastro = null;

// ================= Inicialização =================
(async function boot() {
  const lento = setTimeout(() => { $('#carregandoMsg').textContent = 'O servidor está demorando para responder… verifique sua internet.'; }, 8000);
  try {
    await iniciarFirebase();
  } catch (e) {
    clearTimeout(lento);
    console.error(e);
    $('#erroMsg').textContent = 'Não foi possível carregar os componentes do Firebase. Verifique a conexão com a internet ou se a rede da empresa bloqueia o endereço www.gstatic.com.';
    mostrar('telaErro');
    return;
  }
  clearTimeout(lento);
  ligarLogin();
  D.observarAuth(async user => {
    pararTudo();
    if (!user) { E.eu = null; mostrar('telaLogin'); setTimeout(() => $('#loginEmail').focus(), 50); return; }
    mostrar('telaCarregando'); $('#carregandoMsg').textContent = 'Verificando seu acesso…';
    try { await D.garantirCadastro(user); }
    catch (e) { console.error(e); $('#erroMsg').textContent = 'Não foi possível verificar seu cadastro: ' + mensagemErro(e); mostrar('telaErro'); return; }
    pararCadastro = D.observarMeuCadastro(user.uid, cad => {
      if (!cad || !cad.ativo || cad.perfil === 'pendente') {
        pararDados();
        $('#pendEmail').textContent = user.email; $('#pendUid').textContent = user.uid;
        const desativado = cad && cad.perfil !== 'pendente' && !cad.ativo;
        $('#pendTitulo').textContent = desativado ? 'Acesso desativado' : 'Acesso aguardando liberação';
        mostrar('telaPendente');
        return;
      }
      const mudouPerfil = E.eu && E.eu.perfilReal !== cad.perfil;
      E.eu = { ...cad, uid: user.uid, perfilReal: cad.perfil };
      aplicarVerComo();
      if (!appIniciado) iniciarApp(); else if (mudouPerfil) { toast(`Seu perfil agora é ${perfilNome(cad.perfil)}.`, 'aviso'); }
      if (!assinaturas.length) assinarDados();
      mostrar('app');
      cabecalho(); mudou({});
    }, e => { console.error(e); $('#erroMsg').textContent = 'Erro ao ler seu cadastro: ' + mensagemErro(e); mostrar('telaErro'); });
  });
})();

function pararDados() { assinaturas.forEach(f => f()); assinaturas = []; primeiraCarga = true; E.carregado = false; }
function pararTudo() { pararDados(); if (pararCadastro) { pararCadastro(); pararCadastro = null; } fecharDetalhe(); }

// ================= Login =================
function ligarLogin() {
  $('#frmLogin').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#loginEmail').value.trim(), senha = $('#loginSenha').value;
    $('#loginErro').textContent = '';
    if (!email || !senha) { $('#loginErro').textContent = 'Informe e-mail e senha.'; return; }
    const b = $('#loginBtn'); b.disabled = true; b.textContent = 'Entrando…';
    try { await D.entrar(email, senha); $('#loginSenha').value = ''; }
    catch (err) { $('#loginErro').textContent = mensagemErro(err); }
    finally { b.disabled = false; b.textContent = 'Entrar'; }
  });
  $('#esqueciBtn').onclick = async () => {
    const email = $('#loginEmail').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { $('#loginErro').textContent = 'Digite seu e-mail no campo acima e clique de novo em "Esqueci minha senha".'; $('#loginEmail').focus(); return; }
    try { await D.redefinirSenha(email); $('#loginErro').textContent = ''; toast(`Se ${email} estiver cadastrado, um e-mail de redefinição de senha foi enviado.`, 'ok', 7000); }
    catch (err) { $('#loginErro').textContent = mensagemErro(err); }
  };
  $('#pendSair').onclick = () => D.sair();
}

// ================= Dados em tempo real =================
function assinarDados() {
  E.carregado = false;
  assinaturas.push(D.observarSolicitacoes((lista, meta) => {
    const antes = E.mapa;
    E.lista = lista; E.mapa = new Map(lista.map(s => [s.id, s]));
    doCache = meta.doCache;
    if (!primeiraCarga) avisarNovidades(meta.mudancas, antes);
    primeiraCarga = false; E.carregado = true;
    Q.atualizarOpcoesFiltro();
    mudou({ dados: true });
    abrirPorHash();
  }, erroLeitura));
  assinaturas.push(D.observarUsuarios(us => { E.usuarios = us; mudou({ usuarios: true }); }, erroLeitura));
  assinaturas.push(D.observarConfig(cfg => { E.config = cfg; mudou({ config: true }); }));
  assinaturas.push(D.observarProximoRepasse(
    itens => { E.proximo = { itens, erro: false }; mudou({ proximo: true }); },
    e => { console.warn('Próximo repasse indisponível:', e); E.proximo = { itens: [], erro: true }; mudou({ proximo: true }); }));
  assinaturas.push(D.observarHistoricoRecente(h => { E.recentes = h; mudou({ recentes: true }); }, erroLeitura));
}
function erroLeitura(e) {
  console.error(e);
  toast('Erro ao ler os dados do servidor: ' + mensagemErro(e), 'erro', 8000);
}

// ================= App =================
function iniciarApp() {
  appIniciado = true;
  $('#versaoTxt').textContent = `v${APP_VERSAO}`;
  $('#icNova').innerHTML = icone('plus'); $('#sinoIc').innerHTML = icone('sino');
  $('#icAtalhos').innerHTML = icone('teclado'); $('#icSair').innerHTML = icone('sair');
  iniciarFormulario(); iniciarDetalhe(); iniciarProximo(); R.iniciarRelatorios(); U.iniciarUsuarios();
  Q.iniciarQuadro({ abrirDetalhe, abrirExecucao });

  $('#novaBtn').onclick = () => abrirFormulario();
  $('#sairBtn').onclick = async () => { fecharPops(); if (await confirmar({ titulo: 'Sair do sistema?', confirmar: 'Sair' })) D.sair(); };
  $$('#verComoMenu [data-ver]').forEach(b => b.onclick = () => verComo(b.dataset.ver === E.verComo ? null : b.dataset.ver));
  $('#sairVerComo').onclick = () => verComo(null);
  $('#atalhosBtn').onclick = () => { fecharPops(); $('#dlgAtalhos').showModal(); };
  $('#usuarioBtn').onclick = e => { e.stopPropagation(); alternarPop('#usuarioPop'); };
  $('#sinoBtn').onclick = e => { e.stopPropagation(); alternarPop('#sinoPop'); if (!$('#sinoPop').hidden) { E.novidades.forEach(n => n.lida = true); renderSino(); } };
  $('#notifPermBtn').onclick = async () => {
    if (!('Notification' in window)) { toast('Este navegador não suporta avisos.', 'aviso'); return; }
    const r = await Notification.requestPermission();
    toast(r === 'granted' ? 'Avisos ativados: você será avisado de novas solicitações mesmo com a aba em segundo plano.' : 'Avisos do navegador não foram permitidos.', r === 'granted' ? 'ok' : 'aviso');
    renderSino();
  };
  document.addEventListener('click', e => { if (!e.target.closest('.pop-wrap')) fecharPops(); });
  $('#exportarQuadroBtn').onclick = async () => {
    const lista = Q.listaFiltrada();
    const t = await baixarPlanilha(`retencoes-quadro-${new Date().toISOString().slice(0, 10)}`, [{ nome: 'Solicitações', linhas: linhasSolicitacoes(lista), moedas: ['Valor solicitado', 'Valor retido', 'Saldo a reter', 'Repasse previsto: valor'] }]);
    toast(`${lista.length} solicitações exportadas (${t === 'xlsx' ? 'Excel' : 'CSV'}).`);
  };

  $$('#abas [role=tab]').forEach(b => b.onclick = () => irPara(b.dataset.v));
  window.addEventListener('online', () => { online = true; renderSync(); toast('Conexão restabelecida. Sincronizando…'); });
  window.addEventListener('offline', () => { online = false; renderSync(); toast('Sem internet. Alterações ficam bloqueadas até a conexão voltar.', 'aviso', 6000); });
  window.addEventListener('hashchange', abrirPorHash);
  document.addEventListener('keydown', atalhos);
  ligarDicas();
  setInterval(() => { $('#hojeTxt').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }); }, 60000);

  aoMudar(o => {
    if (o.sync) { renderSync(); return; }
    renderKpis(); renderProximo(); renderSync(); renderSino();
    if (E.vista === 'quadro') Q.render();
    if (E.vista === 'indicadores') R.render();
    if (E.vista === 'atividade') renderFeed();
    if (E.vista === 'usuarios') U.render();
    atualizarDetalhe();
  });
}

// ================= Ver como (administrador) =================
function aplicarVerComo() {
  let v = null;
  try { v = sessionStorage.getItem('retencoesVerComo'); } catch (e) { /* sem storage */ }
  if (E.eu.perfilReal !== 'admin' || !['financeiro', 'faturamento', 'leitura'].includes(v)) v = null;
  D.modoVisualizacao.ativo = !!v;
  E.eu.perfil = v || E.eu.perfilReal;
  E.verComo = v;
}
function verComo(perfil) {
  try { perfil ? sessionStorage.setItem('retencoesVerComo', perfil) : sessionStorage.removeItem('retencoesVerComo'); } catch (e) { /* sem storage */ }
  aplicarVerComo(); fecharPops(); fecharDetalhe();
  cabecalho(); mudou({});
  toast(perfil ? `Vendo a tela como ${perfilNome(perfil)}. Nada é gravado neste modo.` : 'De volta ao perfil Administrador.', perfil ? 'aviso' : 'ok');
}

function cabecalho() {
  $('#hojeTxt').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  $('#avatar').textContent = iniciais(E.eu.nome);
  $('#usuarioNome').textContent = E.eu.nome;
  $('#usuarioPerfil').textContent = E.verComo ? `Admin · vendo como ${perfilNome(E.eu.perfil)}` : perfilNome(E.eu.perfil);
  $('#novaBtn').hidden = !pode.criar(E.eu.perfil);
  $('#abaUsuarios').hidden = E.eu.perfil !== 'admin';
  $('#verComoMenu').hidden = E.eu.perfilReal !== 'admin';
  $$('#verComoMenu [data-ver]').forEach(b => b.classList.toggle('ativo', b.dataset.ver === E.verComo));
  $('#faixaVerComo').hidden = !E.verComo;
  if (E.verComo) $('#verComoNome').textContent = perfilNome(E.verComo);
  if (E.vista === 'usuarios' && E.eu.perfil !== 'admin') irPara('quadro');
}

function irPara(v) {
  if (v === 'usuarios' && E.eu.perfil !== 'admin') return;
  E.vista = v;
  $$('#abas [role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.v === v)));
  ['quadro', 'indicadores', 'atividade', 'usuarios'].forEach(k => { $('#v' + k[0].toUpperCase() + k.slice(1)).hidden = k !== v; });
  mudou({});
}

// ================= Indicadores =================
function renderKpis() {
  if (!E.carregado) { $('#kpis').innerHTML = Array.from({ length: 7 }, () => `<div class="kpi"><span class="kpi-rot">&nbsp;</span><span class="kpi-val"><span class="spinner" style="width:18px;height:18px;border-width:2px;display:inline-block"></span></span></div>`).join(''); return; }
  const k = indicadores(E.lista);
  const ativo = E.kpiFiltro;
  const card = (id, rot, val, sub, cor, extra = '', tip = '') =>
    `<button class="kpi ${extra} ${ativo === id ? 'ativo' : ''}" data-kpi="${id}" data-tip="${esc(tip)}"><span class="kpi-rot"><span class="ponto" style="--c:${cor}"></span>${rot}</span><span class="kpi-val ${typeof val === 'string' ? 'dinheiro' : ''}">${typeof val === 'string' ? val : inteiro(val)}</span><span class="kpi-sub">${sub}</span></button>`;
  $('#kpis').innerHTML = [
    card('total', 'Total', k.total, `${k.canceladas} canceladas`, '#A1A1A1', '', 'Todas as solicitações registradas. Clique para limpar os filtros.'),
    card('pendentes', 'Pendentes', k.pendentes, 'na entrada, sem análise', statusInfo('entrada').cor, '', 'Solicitações na coluna Entrada, aguardando o Faturamento.'),
    card('andamento', 'Em andamento', k.andamento, 'em análise ou execução', statusInfo('analise').cor, '', 'Solicitações em análise ou em execução.'),
    card('concluidas', 'Concluídas', k.concluidas, 'abatimento realizado', statusInfo('concluida').cor, '', 'Retenção efetivamente executada e registrada.'),
    card('atrasadas', 'Atrasadas', k.atrasadas, 'prazo vencido', 'var(--vermelho)', k.atrasadas ? 'kpi-alerta' : '', 'Solicitações abertas com prazo de execução vencido. Clique para filtrar.'),
    card('aguardando', 'Aguardando retenção', brl(k.aguardando), 'saldo das abertas', 'var(--amarelo)', 'kpi-destaque', 'Soma do que ainda falta reter nas solicitações abertas (valor solicitado menos o já retido).'),
    card('retido', 'Já retido', brl(k.retido), 'valor efetivamente retido', statusInfo('concluida').cor, '', 'Soma dos valores efetivamente retidos registrados (exceto canceladas).'),
  ].join('');
  $$('#kpis [data-kpi]').forEach(b => b.onclick = () => filtrarPorKpi(b.dataset.kpi));
}
function filtrarPorKpi(id) {
  const F = E.filtros;
  const mapa = { pendentes: ['entrada'], andamento: ['analise', 'execucao'], concluidas: ['concluida'], aguardando: STATUS_ABERTOS, retido: ['concluida', 'execucao'] };
  if (E.kpiFiltro === id || id === 'total') { Q.limparFiltros(); irPara('quadro'); return; }
  E.kpiFiltro = id;
  F.status = mapa[id] || []; F.atrasadas = id === 'atrasadas';
  $('#fAtrasadas').checked = F.atrasadas;
  irPara('quadro');
}

// ================= Sincronização =================
function renderSync() {
  const el = $('#sync');
  let cls = 'ok', txt = 'Sincronizado', tip = 'Conectado ao servidor. As alterações de todos aparecem aqui em tempo real.';
  if (!online) { cls = 'off'; txt = 'Sem conexão'; tip = 'Sem internet: você vê a última versão carregada e não consegue salvar.'; }
  else if (sincronia.pendentes > 0) { cls = 'salvando'; txt = 'Salvando…'; tip = 'Gravando no servidor.'; }
  else if (!E.carregado || doCache) { cls = 'salvando'; txt = 'Conectando…'; tip = 'Aguardando a resposta do servidor.'; }
  el.className = 'sync ' + cls; el.innerHTML = `<span class="ponto"></span>${txt}`; el.dataset.tip = tip;
}

// ================= Novidades / notificações =================
function avisarNovidades(mudancas, antes) {
  for (const m of mudancas) {
    const s = { id: m.id, ...m.dados };
    if (m.tipo === 'added' && s.criadoPor !== E.eu.uid && !antes.has(m.id)) {
      novidade(s, `Nova solicitação ${numeroFmt(s.numero)}: ${s.franqueado} · ${brl(s.valor)}`, `criada por ${s.criadoPorNome}`);
    } else if (m.tipo === 'modified' && s.atualizadoPor !== E.eu.uid) {
      const a = antes.get(m.id);
      if (a && a.status !== s.status) novidade(s, `${numeroFmt(s.numero)} ${s.franqueado}: ${statusInfo(s.status).nome}`, `movida por ${s.atualizadoPorNome}`);
    }
  }
}
function novidade(s, titulo, sub) {
  E.novidades.unshift({ id: s.id, titulo, sub, em: Date.now(), lida: false });
  E.novidades = E.novidades.slice(0, 30);
  toast(`${titulo} (${sub})`, 'aviso', 6000);
  Q.marcarDestaque(s.id);
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
    try { const n = new Notification('Retenções de Repasse', { body: `${titulo}\n${sub}`, tag: s.id }); n.onclick = () => { window.focus(); abrirDetalhe(s.id); }; } catch (e) { /* navegador sem suporte */ }
  }
}
function renderSino() {
  const nl = E.novidades.filter(n => !n.lida).length;
  $('#sinoBadge').hidden = !nl; $('#sinoBadge').textContent = nl;
  $('#notifPermBtn').hidden = !('Notification' in window) || Notification.permission === 'granted';
  $('#sinoLista').innerHTML = E.novidades.length
    ? E.novidades.map(n => `<li data-id="${esc(n.id)}">${esc(n.titulo)}<small>${esc(n.sub)} · ${esc(relativo(n.em))}</small></li>`).join('')
    : '<li class="vazio">Nada novo desde que você entrou. Novas solicitações e movimentações feitas por outras pessoas aparecem aqui.</li>';
  $$('#sinoLista li[data-id]').forEach(li => li.onclick = () => { fecharPops(); abrirDetalhe(li.dataset.id); });
}
function alternarPop(sel) { const p = $(sel), abrir = p.hidden; fecharPops(); p.hidden = !abrir; }
function fecharPops() { $$('.pop').forEach(p => p.hidden = true); }

// ================= Atividade =================
function renderFeed() {
  const el = $('#feed');
  if (!E.recentes.length) { el.innerHTML = '<li class="vazio">Nenhuma movimentação nos últimos 30 dias.</li>'; return; }
  el.innerHTML = E.recentes.slice(0, 200).map(h => {
    const s = E.mapa.get(h.solicitacaoId);
    return `<li data-id="${esc(h.solicitacaoId)}" tabindex="0"><span class="avatar">${esc(iniciais(h.porNome))}</span>
      <div><p><b>${esc(h.porNome)}</b> · ${esc(h.texto)}</p><small>${numeroFmt(h.numero)}${s ? ` · ${esc(s.franqueado)} · ${brl(s.valor)}` : ''}</small></div>
      <time title="${dataHora(h.em)}">${esc(relativo(h.em))}</time></li>`;
  }).join('');
  $$('#feed li[data-id]').forEach(li => { const abrir = () => E.mapa.has(li.dataset.id) && abrirDetalhe(li.dataset.id); li.onclick = abrir; li.onkeydown = e => { if (e.key === 'Enter') abrir(); }; });
}

// ================= Link direto (#id) =================
function abrirPorHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (id && E.mapa.has(id) && !detalheAberto()) abrirDetalhe(id);
}

// ================= Atalhos =================
function atalhos(e) {
  if (!E.eu || $('#app').hidden) return;
  const emCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  const modal = document.querySelector('dialog[open]');
  if (e.key === 'Escape' && !modal) {
    if (detalheAberto()) fecharDetalhe();
    fecharPops(); return;
  }
  if (emCampo || modal || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); abrirFormulario(); }
  else if (e.key === '/') { e.preventDefault(); irPara('quadro'); $('#fBusca').focus(); }
  else if (e.key === 'f' || e.key === 'F') { irPara('quadro'); Q.alternarFiltros(); }
  else if (e.key === '?') $('#dlgAtalhos').showModal();
  else if (['1', '2', '3', '4'].includes(e.key)) irPara(['quadro', 'indicadores', 'atividade', 'usuarios'][+e.key - 1]);
}

// ================= Dicas (tooltips) =================
function ligarDicas() {
  const tip = $('#tip'); let alvo = null;
  document.addEventListener('mouseover', e => {
    const t = e.target.closest('[data-tip]');
    if (t === alvo) return; alvo = t;
    if (!t || !t.dataset.tip) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip; tip.hidden = false;
    const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let top = r.bottom + 8; if (top + h > innerHeight - 8) top = r.top - h - 8;
    tip.style.top = top + 'px'; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  });
  document.addEventListener('scroll', () => { tip.hidden = true; alvo = null; }, true);
}
