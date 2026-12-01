// Antes era um único campo de texto livre tentando "adivinhar" DDI e se o
// número era celular ou fixo — nunca foi confiável (número internacional
// sem "+" digitado, celular sem o 9 extra, etc). Agora são 3 caixas
// explícitas: a pessoa escolhe o DDI e o DDD, e só o número em si é
// formatado (regra do hífen/espaço em formatarNumeroLocalTelefone).
import React, { useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import {
  parseTelefone, montarTelefone, formatarNumeroLocalTelefone, limparNumeroInternacional,
} from '../services/validacao';

function apenasDigitos(t) {
  return (t || '').replace(/\D/g, '');
}

// Só o Brasil tem a caixa de DDD separada e o número formatado. Com outro
// DDI (cliente de outro país), a caixa de DDD some e o número é livre: cada
// país agrupa os dígitos do seu jeito, e o tamanho também varia.
export default function TelefoneInput({ value, onChangeText, style, inputStyle }) {
  const inicial = useState(() => parseTelefone(value))[0];
  const [ddi, setDdi] = useState(inicial.ddi);
  const [ddd, setDdd] = useState(inicial.ddd);
  const [numero, setNumero] = useState(inicial.numero);
  const brasil = ddi === '55' || ddi === '';

  function atualizar(novoDdi, novoDdd, novoNumero) {
    setDdi(novoDdi);
    setDdd(novoDdd);
    setNumero(novoNumero);
    onChangeText(montarTelefone(novoDdi, novoDdd, novoNumero));
  }

  function mudarDdi(t) {
    const novoDdi = apenasDigitos(t).slice(0, 3);
    const viraBrasil = novoDdi === '55' || novoDdi === '';
    if (brasil && !viraBrasil) {
      // Saiu do Brasil: o que estava no DDD passa para o começo do número.
      const juntos = [ddd, formatarNumeroLocalTelefone(numero)].filter(Boolean).join(' ');
      atualizar(novoDdi, '', juntos);
    } else if (!brasil && viraBrasil) {
      // Voltou ao Brasil: os 2 primeiros dígitos viram o DDD.
      const d = apenasDigitos(numero);
      atualizar(novoDdi, d.slice(0, 2), d.slice(2, 11));
    } else {
      atualizar(novoDdi, ddd, numero);
    }
  }

  return (
    <View style={[s.linha, style]}>
      <View style={[s.caixaDDI, inputStyle]}>
        <TextInput
          style={s.textoDDI}
          value={ddi ? `+${ddi}` : '+'}
          onChangeText={mudarDdi}
          keyboardType="number-pad"
          maxLength={4}
          accessibilityLabel="Código do país"
        />
      </View>
      {brasil ? (
        <>
          <TextInput
            style={[s.caixaDDD, inputStyle]}
            value={ddd}
            onChangeText={(t) => atualizar(ddi, apenasDigitos(t).slice(0, 3), numero)}
            keyboardType="number-pad"
            maxLength={3}
            placeholder="DDD"
            placeholderTextColor="#A9A299"
          />
          <TextInput
            style={[s.caixaNumero, inputStyle]}
            value={formatarNumeroLocalTelefone(numero)}
            onChangeText={(t) => atualizar(ddi, ddd, apenasDigitos(t).slice(0, 9))}
            keyboardType="number-pad"
            maxLength={11}
            placeholder="9 9999-9999"
            placeholderTextColor="#A9A299"
          />
        </>
      ) : (
        <TextInput
          style={[s.caixaNumero, inputStyle]}
          value={numero}
          onChangeText={(t) => atualizar(ddi, '', limparNumeroInternacional(t).slice(0, 24))}
          keyboardType="phone-pad"
          maxLength={24}
          placeholder="Número com código de área"
          placeholderTextColor="#A9A299"
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  linha: { flexDirection: 'row', gap: 8 },
  caixaDDI: { width: 62 },
  textoDDI: {
    backgroundColor: '#FDFCFA', borderRadius: 12, paddingHorizontal: 10,
    paddingVertical: 12, fontSize: 15, color: '#302C28',
    borderWidth: 1, borderColor: '#EAE5DC', textAlign: 'center',
  },
  caixaDDD: {
    width: 56, backgroundColor: '#FDFCFA', borderRadius: 12, paddingHorizontal: 8,
    paddingVertical: 12, fontSize: 15, color: '#302C28',
    borderWidth: 1, borderColor: '#EAE5DC', textAlign: 'center',
  },
  caixaNumero: {
    flex: 1, backgroundColor: '#FDFCFA', borderRadius: 12, paddingHorizontal: 12,
    paddingVertical: 12, fontSize: 15, color: '#302C28',
    borderWidth: 1, borderColor: '#EAE5DC',
  },
});
