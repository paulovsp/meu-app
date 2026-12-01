// Guardar um arquivo (PDF de recibo, planilha) no computador. Só existe no
// Dr.Sig Cofre (arquivos.cofre.js); no app e na versão de computador, os
// arquivos seguem pelos caminhos de sempre (e-mail, Downloads).
export async function salvarNoComputador() {
  throw new Error('Disponível só no Dr.Sig Cofre.');
}
