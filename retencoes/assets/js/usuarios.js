// Aba Usuários (só administradores): liberar acesso, definir perfil, desativar; configurações gerais.
import { E } from './estado.js?v=20261221d';
import { atualizarUsuario, salvarConfig } from './dados.js?v=20261221d';
import { PERFIS, perfilNome } from './regras.js?v=20261221d';
import { $, esc, dataHora, toast, mensagemErro, confirmar } from './util.js?v=20261221d';

export function iniciarUsuarios() {
  $('#frmConfig').addEventListener('submit', async e => {
    e.preventDefault();
    const diasUteisPrazo = parseInt($('#cfgPrazo').value, 10), diasSemMovimento = parseInt($('#cfgParado').value, 10);
    if (!(diasUteisPrazo >= 0 && diasUteisPrazo <= 60) || !(diasSemMovimento >= 1 && diasSemMovimento <= 60)) { toast('Use valores entre 0 e 60 dias (sem movimentação: mínimo 1).', 'aviso'); return; }
    try { await salvarConfig({ diasUteisPrazo, diasSemMovimento }, E.eu); toast('Configurações salvas para todos os usuários.'); }
    catch (err) { toast('Não foi possível salvar: ' + mensagemErro(err), 'erro'); }
  });
}

export function render() {
  if (E.eu.perfil !== 'admin') return;
  if (document.activeElement?.closest('#frmConfig') == null) {
    $('#cfgPrazo').value = E.config.diasUteisPrazo; $('#cfgParado').value = E.config.diasSemMovimento;
  }
  const tb = $('#tUsuarios');
  if (tb.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return; // não atrapalha edição em curso
  const us = [...E.usuarios].sort((a, b) => (a.perfil === 'pendente' ? -1 : 0) - (b.perfil === 'pendente' ? -1 : 0) || a.nome.localeCompare(b.nome));
  tb.innerHTML = `<table class="t"><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Ativo</th><th>Cadastro</th><th></th></tr></thead><tbody>
    ${us.map(u => `<tr data-uid="${esc(u.uid)}" class="${u.perfil === 'pendente' ? 'linha-pendente' : ''}">
      <td><input type="text" value="${esc(u.nome)}" maxlength="80" aria-label="Nome" style="width:100%;min-width:160px"></td>
      <td class="mudo">${esc(u.email)}</td>
      <td><select aria-label="Perfil">${PERFIS.map(p => `<option value="${p.k}" ${p.k === u.perfil ? 'selected' : ''} title="${esc(p.desc)}">${esc(p.nome)}</option>`).join('')}</select></td>
      <td><input type="checkbox" ${u.ativo ? 'checked' : ''} aria-label="Ativo" style="accent-color:var(--amarelo);width:16px;height:16px"></td>
      <td class="mudo">${dataHora(u.criadoEm)}</td>
      <td><button class="btn btn-peq ${u.perfil === 'pendente' ? 'btn-pri' : ''}">${u.perfil === 'pendente' ? 'Liberar' : 'Salvar'}</button></td>
    </tr>`).join('')}</tbody></table>
    <p class="mudo" style="font-size:12px;margin:10px 0 0">Perfis: ${PERFIS.filter(p => p.k !== 'pendente').map(p => `<b>${esc(p.nome)}</b> — ${esc(p.desc)}`).join(' · ')}</p>`;
  tb.querySelectorAll('tr[data-uid]').forEach(tr => {
    const [nome, perfil, ativo, btn] = [tr.querySelector('input[type=text]'), tr.querySelector('select'), tr.querySelector('input[type=checkbox]'), tr.querySelector('button')];
    const u = E.usuarios.find(x => x.uid === tr.dataset.uid);
    if (u.perfil === 'pendente') { perfil.value = 'leitura'; ativo.checked = true; }
    btn.onclick = async () => {
      const novo = { nome: nome.value.trim(), perfil: perfil.value, ativo: ativo.checked };
      if (novo.nome.length < 2) { toast('Informe o nome.', 'aviso'); nome.focus(); return; }
      if (u.uid === E.eu.uid && (novo.perfil !== 'admin' || !novo.ativo)) { toast('Você não pode tirar o próprio acesso de administrador.', 'aviso'); return; }
      if (novo.perfil === 'pendente' && novo.ativo) novo.ativo = false;
      if (u.perfil !== novo.perfil || u.ativo !== novo.ativo) {
        const ok = await confirmar({ titulo: `Alterar acesso de ${esc(novo.nome)}?`, texto: `Perfil: <b>${esc(perfilNome(novo.perfil))}</b> · ${novo.ativo ? 'ativo' : '<b>sem acesso</b>'}.`, confirmar: 'Confirmar' });
        if (!ok) return;
      }
      btn.disabled = true;
      try { await atualizarUsuario(u.uid, novo, E.eu); toast(`Acesso de ${novo.nome} atualizado.`); }
      catch (e) { toast('Não foi possível salvar: ' + mensagemErro(e), 'erro'); }
      finally { btn.disabled = false; btn.blur(); }
    };
  });
}
