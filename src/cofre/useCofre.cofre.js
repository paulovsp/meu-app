// Estado do cofre para a casca (menu): aviso de cópia de segurança,
// gravação pendente e a tranca automática por inatividade.
import { useEffect, useState } from 'react';
import { aoMudar, situacao, precisaDeCopia } from './cofre';
import { vigiarInatividade } from './trancaAutomatica';

export default function useCofre(trancar) {
  const [sit, setSit] = useState(situacao());
  useEffect(() => aoMudar(setSit), []);
  useEffect(() => (sit.aberto ? vigiarInatividade(trancar) : undefined), [sit.aberto]);
  return {
    ...sit,
    precisaDeCopia: precisaDeCopia(),
  };
}
