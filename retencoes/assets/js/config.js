// Configuração pública do app web Firebase (projeto inadimplencia-bee, o mesmo do Painel de Inadimplência).
// Estes valores NÃO são segredos: identificam o projeto para o navegador e são públicos por desenho no
// Firebase. Quem protege os dados são o login (Firebase Authentication) e as regras do Firestore
// (arquivo firestore.rules). Nenhuma chave de serviço/administrativa fica neste repositório.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDTuVv4rvXo0krQTJzMMAb_PPbPeVLju8s',
  authDomain: 'inadimplencia-bee.firebaseapp.com',
  projectId: 'inadimplencia-bee',
  storageBucket: 'inadimplencia-bee.firebasestorage.app',
  messagingSenderId: '730705152751',
  appId: '1:730705152751:web:c7a2c1e1f5c02b5147a91a',
};

// Versão do SDK carregada do CDN oficial do Google (gstatic). Mesma versão do Painel de Inadimplência.
export const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.13.0';

// Nomes das coleções (separadas das do Painel de Inadimplência para não misturar dados nem regras).
export const COL = {
  solicitacoes: 'retencoesSolicitacoes',
  historico: 'retencoesHistorico',
  usuarios: 'retencoesUsuarios',
  config: 'retencoesConfig',
};

// Valores padrão; o administrador pode alterar dias de alerta em Usuários → Configurações.
export const PADROES = {
  diasUteisPrazo: 3,   // prazo sugerido para uma solicitação nova
  diasSemMovimento: 2, // a partir de quantos dias sem movimentação o cartão fica sinalizado
};

// Endereço do intermediário (Google Apps Script) que avisa no Slack a cada nova solicitação.
// Não é segredo: o script só aceita pedidos de quem está logado no quadro e lê os dados do banco.
// Vazio = aviso desligado.
export const AVISO_SLACK_URL = 'https://script.google.com/macros/s/AKfycbxw4zF1E53INUO1710JIRnC454VxmGWlTHf-H_N4ObXDRNXqaZ3YJU5NNtcVHc2XNxR/exec';

// Endereço do script do Google que lê a planilha BASE-REPASSES (Faturamento) e devolve os
// repasses com vencimento de hoje em diante. Só responde a quem está logado no quadro.
// Vazio = linha "Próximo repasse" desligada nos cartões.
export const REPASSES_URL = 'https://script.google.com/macros/s/AKfycbzFCxZd1csMJ9ch4OQFWpUcnzDou5k7XJwsP5LaewCV_phyq_0XMx5Ex2E9XrG1BEgp/exec';

export const APP_VERSAO = '2.7.1';
