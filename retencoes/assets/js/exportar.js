// Exportação para Excel (.xlsx via SheetJS, carregado só quando usado). Se a biblioteca
// não carregar, gera um .csv com separador ";" e BOM, que o Excel em português abre direto.
import { statusInfo, tipoNome, prioridadeInfo, numeroFmt, saldoAReter, atrasada } from './regras.js?v=20261218c';
import { dataBR, dataHora } from './util.js?v=20261218c';

const SHEETJS = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';

export function linhasSolicitacoes(lista) {
  return lista.map(s => ({
    'Número': numeroFmt(s.numero),
    'Status': statusInfo(s.status).nome,
    'Atrasada': atrasada(s) ? 'Sim' : 'Não',
    'Prioridade': prioridadeInfo(s.prioridade).nome,
    'Franqueado': s.franqueado || '',
    'Unidade': s.unidade || '',
    'Código': s.codigoFranquia || '',
    'Cidade/UF': s.cidadeUf || '',
    'Tipo de débito': tipoNome(s.tipoDebito),
    'Grande conta': s.grandeConta || '',
    'Valor solicitado': Number(s.valor) || 0,
    'Valor retido': Number(s.valorRetido) || 0,
    'Saldo a reter': s.status === 'cancelada' ? 0 : saldoAReter(s),
    'Data da solicitação': dataBR(s.dataSolicitacao),
    'Prazo': dataBR(s.prazo),
    'Repasse previsto: cliente': s.repasseCliente || '',
    'Repasse previsto: período': s.repassePeriodo || '',
    'Repasse previsto: data': dataBR(s.repasseData),
    'Repasse previsto: valor': s.repasseValor ? Number(s.repasseValor) : '',
    'Data da retenção': dataBR(s.dataExecucao),
    'Baixa no Asaas': dataBR(s.dataBaixa),
    'Responsável': s.responsavelNome || '',
    'Ticket': s.ticket || '',
    'Boletos': s.boletos || '',
    'Repasse de origem': s.repasse || '',
    'Restante ao franqueado': s.restante || '',
    'Descrição': s.descricao || '',
    'Obs. da execução': s.execucaoObs || '',
    'Motivo do cancelamento': s.motivoCancelamento || '',
    'Criado por': s.criadoPorNome || '',
    'Criado em': dataHora(s.criadoEm),
    'Última movimentação': `${s.ultimaAcao || ''} — ${s.atualizadoPorNome || ''}, ${dataHora(s.atualizadoEm)}`,
  }));
}

export async function baixarPlanilha(nomeBase, abas) {
  // abas: [{ nome, linhas: [ {col: valor} ], moedas: ['Valor solicitado', ...] }]
  try {
    const XLSX = await import(SHEETJS);
    const wb = XLSX.utils.book_new();
    for (const a of abas) {
      const ws = XLSX.utils.json_to_sheet(a.linhas.length ? a.linhas : [{ Aviso: 'Nenhum registro no filtro atual' }]);
      const cols = Object.keys(a.linhas[0] || { Aviso: '' });
      ws['!cols'] = cols.map(c => ({ wch: Math.min(48, Math.max(10, c.length + 2, ...a.linhas.slice(0, 200).map(l => String(l[c] ?? '').length + 1))) }));
      ws['!autofilter'] = { ref: ws['!ref'] };
      // Formato monetário brasileiro nas colunas de valor
      const range = XLSX.utils.decode_range(ws['!ref']);
      cols.forEach((c, ci) => {
        if (!(a.moedas || []).includes(c)) return;
        for (let r = 1; r <= range.e.r; r++) { const cel = ws[XLSX.utils.encode_cell({ r, c: ci })]; if (cel && typeof cel.v === 'number') cel.z = '"R$" #,##0.00'; }
      });
      XLSX.utils.book_append_sheet(wb, ws, a.nome.slice(0, 31));
    }
    XLSX.writeFile(wb, `${nomeBase}.xlsx`);
    return 'xlsx';
  } catch (e) {
    console.warn('SheetJS indisponível, exportando CSV:', e);
    const a = abas[0];
    const cols = Object.keys(a.linhas[0] || { Aviso: '' });
    const cel = v => typeof v === 'number' ? String(v).replace('.', ',') : `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '﻿' + [cols.map(cel).join(';'), ...a.linhas.map(l => cols.map(c => cel(l[c])).join(';'))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `${nomeBase}.csv` });
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return 'csv';
  }
}
