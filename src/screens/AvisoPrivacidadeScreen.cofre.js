// Dr.Sig Cofre: o aviso de privacidade do app trata de servidores e de IA,
// que o Cofre não usa. O que importa saber (tudo fica neste computador,
// trancado com a sua senha) está na própria tela de entrada do Cofre.
import { useEffect } from 'react';

export default function AvisoPrivacidadeScreen({ onAceitar }) {
  useEffect(() => { onAceitar(); }, []);
  return null;
}
