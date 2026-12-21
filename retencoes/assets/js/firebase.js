// Inicialização do Firebase (Auth + Firestore) carregando o SDK modular do CDN oficial.
// Carregamento dinâmico: se o CDN falhar, a tela mostra um erro compreensível em vez de quebrar.
import { FIREBASE_CONFIG, FIREBASE_SDK } from './config.js?v=20261221c';

export let fb = null; // { app, auth, db, ...funções do SDK }

export async function iniciarFirebase() {
  if (fb) return fb;
  const [appMod, authMod, fsMod] = await Promise.all([
    import(`${FIREBASE_SDK}/firebase-app.js`),
    import(`${FIREBASE_SDK}/firebase-auth.js`),
    import(`${FIREBASE_SDK}/firebase-firestore.js`),
  ]);
  const app = appMod.initializeApp(FIREBASE_CONFIG, 'retencoes');
  const auth = authMod.getAuth(app);
  const db = fsMod.getFirestore(app);
  fb = { app, auth, db, ...authMod, ...fsMod };
  return fb;
}
