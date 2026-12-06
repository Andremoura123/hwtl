/**
 * Voz do Chapeu Seletor.
 * Cada fala toca o arquivo voice/<nome>.<extensao> (ex.: voice/pensando-1.mp3).
 * Os nomes e textos estao em ROTEIRO.txt. Fala sem arquivo aparece so em texto.
 * As perguntas nunca tem voz: aparecem em texto quando o Chapeu termina de falar.
 */
window.HAT_VOICE = {
  // Formato dos arquivos: "mp3", "ogg", "wav" ou "m4a".
  extensao: "mp3",
  // Volume da voz, de 0 a 1.
  volume: 1,
};
