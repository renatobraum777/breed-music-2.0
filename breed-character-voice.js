(() => {
  'use strict';
  // Clipes incorporados por URL direta do arquivo MP3 publicado na página de origem.
  // Máximo de 8 por personagem. A interface só exibe VOICE quando há gravações cadastradas.
  // As páginas de origem e a identificação do áudio ficam registradas para rastreabilidade.
  window.BREED_CHARACTER_VOICE = {
    gojo: [
      {
        src: 'https://anime-soundboard.com/audio/anime-dub-next-500/2937-satoru-gojo.mp3',
        title: 'Gojo · Fala marcante',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/satoru-gojo-2937/'
      },
      {
        src: 'https://anime-soundboard.com/audio/jujutsu-kaisen-gojo-domain.mp3',
        title: 'Gojo · Expansão de Domínio',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/satoru-gojo-2937/'
      },
      {
        src: 'https://anime-soundboard.com/audio/jujutsu-kaisen-yowai-mo.mp3',
        title: 'Gojo · Yowai Mo',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/satoru-gojo-2937/'
      },
      {
        src: 'https://anime-soundboard.com/audio/imported/2155-gojo-200-hollow-purple.mp3',
        title: 'Gojo · Hollow Purple',
        language: 'en',
        kind: 'combate',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/satoru-gojo-2937/'
      }
    ],
    denji: [
      {
        src: 'https://anime-soundboard.com/audio/targeted-seo-53/2280-denji-reaction-huh-really.mp3',
        title: 'Denji · Huh, really?',
        language: 'en',
        kind: 'reação',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/denji-reaction-huh-really-2280/'
      },
      {
        src: 'https://anime-soundboard.com/audio/targeted-seo-53/2278-denji-reaction-ugh-i-don-t-wanna.mp3',
        title: 'Denji · Ugh, I don’t wanna',
        language: 'en',
        kind: 'reação',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/denji-reaction-ugh-i-don-t-wanna-2278/'
      },
      {
        src: 'https://anime-soundboard.com/audio/targeted-seo-53/2279-denji-tadaan-reaction.mp3',
        title: 'Denji · Tadaan',
        language: 'ja',
        kind: 'reação',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/denji-tadaan-reaction-2279/'
      },
      {
        src: 'https://anime-soundboard.com/audio/targeted-seo-53/2276-denji-short-voice-clip.mp3',
        title: 'Denji · Fala curta',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/denji-reaction-huh-really-2280/'
      }
    ],
    inosuke: [
      {
        src: 'https://anime-soundboard.com/audio/demon-slayer-inosuke-laugh.mp3',
        title: 'Inosuke · Risada',
        language: 'ja',
        kind: 'risada',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/anime/demon-slayer/'
      }
    ],
    megumi: [
      {
        src: 'https://anime-soundboard.com/audio/anime-dub-next-500/3002-yeah-so-are-you-megumi-fushiguro.mp3',
        title: 'Megumi · Yeah, so are you',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/yeah-so-are-you-megumi-fushiguro-3002/'
      }
    ],
    aizen: [
      {
        src: 'https://anime-soundboard.com/audio/anime-dub-next-500/2599-aizen-039-s-zanpakuto-english-dub.mp3',
        title: 'Aizen · Kyoka Suigetsu',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/sound/aizen-039-s-zanpakuto-english-dub-2599/'
      },
      {
        src: 'https://anime-soundboard.com/audio/imported/2122-aizen-hado-99.mp3',
        title: 'Aizen · Hado 99',
        language: 'en',
        kind: 'combate',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/anime/bleach/'
      },
      {
        src: 'https://anime-soundboard.com/audio/imported/2123-aizen-reiatsu-de.mp3',
        title: 'Aizen · Reiatsu',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/anime/bleach/'
      },
      {
        src: 'https://anime-soundboard.com/audio/imported/2125-aizen-yokoso-full.mp3',
        title: 'Aizen · Yokoso',
        language: 'en',
        kind: 'frase',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/anime/bleach/'
      }
    ],
    ichigo: [
      {
        src: 'https://anime-soundboard.com/audio/imported/2171-ichigo-bankai.mp3',
        title: 'Ichigo · Bankai',
        language: 'en',
        kind: 'combate',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/anime/bleach/'
      },
      {
        src: 'https://anime-soundboard.com/audio/imported/2172-ichigo-vasto-lord.mp3',
        title: 'Ichigo · Vasto Lorde',
        language: 'en',
        kind: 'combate',
        sourceName: 'Anime Soundboard',
        sourceUrl: 'https://anime-soundboard.com/en/anime/bleach/'
      }
    ]
  };
})();
