// ─── Botão "voltar" do navegador e do mouse ─────────────────────────────
//
// O app não usa os endereços do navegador para navegar entre telas. Sem
// isto, o "voltar" do navegador, do mouse ou o Alt+← saíam do Dr.Sig (a
// página anterior era a em branco), e como a sessão não fica salva, a
// pessoa caía de volta na tela de entrada.
//
// Aqui o "voltar" do navegador passa a fazer o mesmo que a seta do app:
// volta uma tela. Na primeira tela, não faz nada. No celular não roda.
import { Platform } from 'react-native';
import { navigationRef } from '../navigation/navigationRef';

let instalado = false;

export function instalarVoltarDoNavegador() {
  if (Platform.OS !== 'web' || instalado || typeof window === 'undefined') return;
  instalado = true;
  // Um degrau extra no histórico: o "voltar" consome este degrau, e não a página.
  window.history.pushState({ drsig: true }, '');
  window.addEventListener('popstate', () => {
    window.history.pushState({ drsig: true }, '');
    if (navigationRef.isReady() && navigationRef.canGoBack()) navigationRef.goBack();
  });
}
