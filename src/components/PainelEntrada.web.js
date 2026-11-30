// ─── Entrada e cadastro, na versão de computador ────────────────────────
//
// No celular a tela é a onda verde no alto e o formulário embaixo. Numa
// tela larga isso vira uma faixa esticada de lado a lado com um formulário
// fino perdido no meio. Aqui a tela se divide: à esquerda, o Dr.Sig e o que
// ele faz; à direita, o formulário numa coluna de leitura confortável.
import { View, Text, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { papel, salvia } from '../theme';
import { estilosSemEscala } from '../web/larguraMaxima';

const PONTOS = [
  { icone: 'calendar-outline', texto: 'A agenda da semana inteira, com férias, horários avulsos e quem vem a cada quinze dias.' },
  { icone: 'document-text-outline', texto: 'O registro de cada sessão guardado na ficha do cliente.' },
  { icone: 'cash-outline', texto: 'Cobrança, recibos e notas fiscais do mês, sem planilha.' },
];

export default function PainelEntrada({ children }) {
  const { width } = useWindowDimensions();
  const estreita = width < 900;
  return (
    <View style={s.tudo}>
      {estreita ? null : (
        <View style={s.marca}>
          <Text style={s.logo}>Dr.Sig</Text>
          <Text style={s.frase}>O consultório inteiro num lugar só.</Text>
          <Text style={s.sub}>Feito para psicanalistas.</Text>
          <View style={s.pontos}>
            {PONTOS.map((p) => (
              <View key={p.icone} style={s.ponto}>
                <View style={s.pontoIcone}><Ionicons name={p.icone} size={18} color="#FFFFFF" /></View>
                <Text style={s.pontoTxt}>{p.texto}</Text>
              </View>
            ))}
          </View>
          <Text style={s.rodape}>No computador e no celular, com a mesma conta.</Text>
        </View>
      )}
      <View style={s.lado}>
        <View style={s.coluna}>{children}</View>
      </View>
    </View>
  );
}

const s = estilosSemEscala({
  tudo: { flex: 1, flexDirection: 'row', backgroundColor: papel.base },
  marca: {
    width: '42%', maxWidth: 560, minWidth: 380, backgroundColor: salvia.funda,
    paddingHorizontal: 56, paddingVertical: 64, justifyContent: 'center',
  },
  logo: { fontSize: 44, fontWeight: '700', fontStyle: 'italic', color: '#FFFFFF', letterSpacing: -0.5 },
  frase: { fontSize: 26, fontWeight: '600', color: '#FFFFFF', marginTop: 28, lineHeight: 34 },
  sub: { fontSize: 16, color: salvia.veuForte, marginTop: 6 },
  pontos: { marginTop: 40, gap: 20 },
  ponto: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  pontoIcone: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  pontoTxt: { flex: 1, fontSize: 15, color: '#F2F7F4', lineHeight: 22, paddingTop: 7 },
  rodape: { fontSize: 13, color: salvia.suave, marginTop: 48 },
  lado: { flex: 1, alignItems: 'center' },
  coluna: { flex: 1, width: '100%', maxWidth: 500, paddingTop: 40 },
});
