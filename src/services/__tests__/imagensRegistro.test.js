jest.mock('../supabase', () => ({ supabase: {} }));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));

const { ehImagemGuardada, ehRegistroDeImagem } = require('../imagensRegistro');

describe('imagem guardada como registro', () => {
  test('caminho do armazenamento privado conta como imagem guardada', () => {
    expect(ehImagemGuardada('u-1/p-2/1700000000000-abc.jpg')).toBe(true);
  });

  test('endereços antigos não contam (aparelho, internet, importação do Drive)', () => {
    expect(ehImagemGuardada('file:///data/foto.jpg')).toBe(false);
    expect(ehImagemGuardada('content://media/1')).toBe(false);
    expect(ehImagemGuardada('https://exemplo.com/a.jpg')).toBe(false);
    expect(ehImagemGuardada('drive:1AbC')).toBe(false);
    expect(ehImagemGuardada('')).toBe(false);
    expect(ehImagemGuardada(null)).toBe(false);
  });

  test('só registro do tipo imagem com caminho guardado', () => {
    expect(ehRegistroDeImagem({ type: 'image', file_uri: 'u/p/a.jpg' })).toBe(true);
    expect(ehRegistroDeImagem({ type: 'text', file_uri: 'u/p/a.jpg' })).toBe(false);
    expect(ehRegistroDeImagem({ type: 'image', file_uri: 'https://x/a.jpg' })).toBe(false);
    expect(ehRegistroDeImagem(null)).toBe(false);
  });
});
