// Ações de negócio disparadas pela interface (quadro e painel de detalhe).
// Cada ação confere a permissão, pede confirmação quando é importante e grava com histórico.
import { E, mudou } from './estado.js?v=20261221b';
import { alterarSolicitacao, ConflitoError } from './dados.js?v=20261221b';
import { statusInfo, bloqueioMovimento, execucaoRegistrada, pode, numeroFmt, saldoAReter } from './regras.js?v=20261221b';
import { toast, confirmar, mensagemErro, brl, esc } from './util.js?v=20261221b';

export const sincronia = { pendentes: 0 };

export async function gravar(s, campos, evento, msgOk) {
  sincronia.pendentes++; mudou({ sync: true });
  try {
    try {
      await alterarSolicitacao(s.id, s.versao, campos, evento, E.eu);
    } catch (e) {
      // Conflito com uma gravação minha que ainda não chegou à tela: reaplica sobre a versão nova.
      if (!(e instanceof ConflitoError) || e.atual?.atualizadoPor !== E.eu.uid) throw e;
      await alterarSolicitacao(s.id, e.atual.versao, campos, evento, E.eu);
    }
    if (msgOk) toast(msgOk, 'ok');
    return true;
  } catch (e) {
    if (e instanceof ConflitoError || e.code === 'conflito') {
      toast(`${numeroFmt(s.numero)} foi alterada por ${e.atual?.atualizadoPorNome || 'outra pessoa'} agora há pouco. Os dados na tela já foram atualizados: confira e repita a ação.`, 'aviso', 7000);
    } else {
      if (e.code !== 'visualizacao') console.error(e);
      if (e.code === 'visualizacao') toast(e.message, 'aviso', 5000);
      else toast('Não foi possível salvar: ' + mensagemErro(e), 'erro', 7000);
    }
    return false;
  } finally { sincronia.pendentes--; mudou({ sync: true }); }
}

// Mover entre colunas (arrastar ou botões).
export async function moverPara(s, para, { abrirExecucao } = {}) {
  if (s.status === para) return false;
  const bloqueio = bloqueioMovimento(E.eu.perfil, s, para);
  if (bloqueio) { toast(bloqueio, 'aviso', 5500); return false; }
  const de = statusInfo(s.status).nome, nPara = statusInfo(para).nome;

  if (para === 'cancelada') return cancelar(s);

  if (para === 'concluida') {
    if (!execucaoRegistrada(s)) {
      toast('Para concluir, registre antes o valor efetivamente retido e a data da retenção.', 'aviso', 5000);
      if (abrirExecucao) abrirExecucao(s, true);
      return false;
    }
    const saldo = saldoAReter(s);
    const ok = await confirmar({
      titulo: `Concluir ${numeroFmt(s.numero)}?`,
      texto: `Retido <b>${brl(s.valorRetido)}</b> de <b>${brl(s.valor)}</b> solicitados em ${esc(s.dataExecucao.split('-').reverse().join('/'))}.` +
        (saldo > 0 ? `<br><br>Ficará um <b>saldo não retido de ${brl(saldo)}</b>. Se ele ainda precisa ser retido, abra uma nova solicitação para o saldo.` : ''),
      confirmar: 'Concluir',
    });
    if (!ok) return false;
    return gravar(s, { status: 'concluida' }, { tipo: 'conclusao', de: s.status, para, texto: `Concluiu a solicitação (retido ${brl(s.valorRetido)})` }, `${numeroFmt(s.numero)} concluída.`);
  }

  if (s.status === 'concluida' || s.status === 'cancelada') return reabrir(s, para);

  const voltando = ['entrada', 'analise', 'execucao'].indexOf(para) < ['entrada', 'analise', 'execucao'].indexOf(s.status);
  if (voltando) {
    const motivo = await confirmar({
      titulo: `Voltar para "${nPara}"?`, texto: `${esc(s.franqueado)} · ${numeroFmt(s.numero)} sai de "${de}".`,
      confirmar: 'Voltar etapa', campo: { label: 'Motivo (fica no histórico)', min: 3, erro: 'Explique em poucas palavras por que está voltando.' },
    });
    if (!motivo) return false;
    return gravar(s, { status: para }, { tipo: 'status', de: s.status, para, texto: `Voltou de ${de} para ${nPara}: ${motivo}` }, `Movida para ${nPara}.`);
  }
  return gravar(s, { status: para }, { tipo: 'status', de: s.status, para, texto: `Moveu de ${de} para ${nPara}` }, `${numeroFmt(s.numero)} movida para ${nPara}.`);
}

export async function cancelar(s) {
  if (!pode.cancelar(E.eu.perfil, s)) { toast('Seu perfil não pode cancelar esta solicitação.', 'aviso'); return false; }
  const motivo = await confirmar({
    titulo: `Cancelar ${numeroFmt(s.numero)}?`,
    texto: `${esc(s.franqueado)} · ${brl(s.valor)}. A solicitação vai para "Canceladas" e todo o histórico é mantido.`,
    confirmar: 'Cancelar solicitação', perigo: true,
    campo: { label: 'Justificativa do cancelamento *', placeholder: 'Ex.: franqueado pagou o boleto direto no Asaas em 12/12', min: 5, erro: 'A justificativa é obrigatória (mínimo 5 caracteres).' },
  });
  if (!motivo) return false;
  return gravar(s, { status: 'cancelada', motivoCancelamento: motivo },
    { tipo: 'cancelamento', de: s.status, para: 'cancelada', texto: `Cancelou: ${motivo}` }, `${numeroFmt(s.numero)} cancelada.`);
}

export async function reabrir(s, para = 'entrada') {
  if (!pode.reabrir(E.eu.perfil, s)) { toast('Só um administrador reabre solicitações concluídas ou canceladas.', 'aviso'); return false; }
  const motivo = await confirmar({
    titulo: `Reabrir ${numeroFmt(s.numero)}?`, texto: `Volta para "${statusInfo(para).nome}". O histórico anterior é mantido.`,
    confirmar: 'Reabrir', campo: { label: 'Motivo *', min: 5, erro: 'Informe o motivo (mínimo 5 caracteres).' },
  });
  if (!motivo) return false;
  return gravar(s, { status: para }, { tipo: 'reabertura', de: s.status, para, texto: `Reabriu: ${motivo}` }, 'Solicitação reaberta.');
}

export async function observar(s, texto) {
  texto = (texto || '').trim();
  if (!texto) return false;
  if (!pode.observar(E.eu.perfil)) { toast('Seu perfil é somente leitura.', 'aviso'); return false; }
  return gravar(s, {}, { tipo: 'observacao', texto }, 'Observação registrada.');
}

export async function registrarBaixa(s, data) {
  if (!pode.registrarBaixa(E.eu.perfil, s)) return false;
  if ((s.dataBaixa || '') === (data || '')) return false;
  return gravar(s, { dataBaixa: data }, {
    tipo: 'baixa', texto: data ? `Registrou a baixa dos boletos no Asaas em ${data.split('-').reverse().join('/')}` : 'Removeu a data de baixa no Asaas',
  }, data ? 'Baixa no Asaas registrada.' : 'Data de baixa removida.');
}
