// Funções puras para associar músicas a vídeos do canal do artista.
const IGNORED = new Set(['a','o','as','os','de','da','do','das','dos','e','um','uma','mp3','song','rap','ft','feat']);

export function normalizeText(value) {
  return String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function titleTokens(title) {
  const clean = String(title || '').replace(/\.?\bmp3\b/gi, ' ').replace(/\(\d+\)/g, ' ');
  return normalizeText(clean).split(' ').filter(t => t && !IGNORED.has(t));
}

// Só devolve um vídeo quando há uma única correspondência segura.
export function findCoverVideo(songTitle, videos) {
  const wanted = titleTokens(songTitle);
  if (!wanted.length || (wanted.length === 1 && wanted[0].length < 4)) return null;
  const matches = videos.filter(video => {
    const found = new Set(titleTokens(video.title));
    return wanted.every(t => found.has(t));
  });
  if (matches.length === 1) return matches[0];
  // Desempate: trecho do título (antes de | - ( [) igual ao nome da música.
  const key = wanted.join(' ');
  const exact = matches.filter(video =>
    String(video.title).split(/[|()\[\]]| - /).some(part => titleTokens(part).join(' ') === key));
  return exact.length === 1 ? exact[0] : null;
}
