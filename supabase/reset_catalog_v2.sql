-- BREED MUSIC 2.0: substituição do catálogo antigo por quatro perfis iniciais.
-- ATENÇÃO: faz backup antes. Este script APAGA os registros de artists, songs e ingestion_audit
-- do projeto Supabase atual, mas NÃO apaga o bucket music-audio nem seus arquivos.
begin;

alter table public.artists add column if not exists auto_publish boolean not null default false;

-- Limpa somente o banco de catálogo. O bucket Storage permanece intacto.
delete from public.ingestion_audit;
delete from public.songs;
delete from public.artists;

insert into public.artists
  (name,slug,youtube_channel_id,youtube_channel_url,audio_permission_status,is_active,auto_publish)
values
  ('Henrique Mendonça','henrique-mendonca','UCEUyKlyA1ePwt0cqr24B4iw','https://www.youtube.com/@henriquemendonca','pending_written',false,false),
  ('M4rkim','m4rkim','UC8F_XIeG-FYJ8ezSB352MYg','https://www.youtube.com/@M4rkim','pending_written',false,false),
  ('Basara','basara','UCNVyVWsvo0NBdAvMi111BzQ','https://www.youtube.com/@BasaraMusic','pending_written',false,false),
  ('Marquin','marquin',null,null,'pending_written',false,false);

-- Pré-cadastro dos títulos para reconciliar com os vídeos oficiais encontrados na sincronização.
-- Não há arquivos de áudio, IDs de vídeo ou aprovação automática nesta etapa.
insert into public.songs (artist_id,title,status,rights_approved)
select a.id, v.title, 'candidate', false
from (values
  ('henrique-mendonca','Yoriichi (Demon Slayer) - A Canção do Sol | Henrique Mendonça'),
  ('henrique-mendonca','Akaza (Demon Slayer) - Crepúsculo | Henrique Mendonça'),
  ('henrique-mendonca','Barou Shoei (Blue Lock) - Crowned | Henrique Mendonça'),
  ('henrique-mendonca','Don Lorenzo (Blue Lock) - Aka Zombie | Henrique Mendonça'),
  ('henrique-mendonca','Bonds of Redemption | Thorfinn (Vinland Saga) - Henrique Mendonça'),
  ('m4rkim','Sukuna (Jujutsu Kaisen) - Rei das Maldições | M4rkim'),
  ('m4rkim','Hashiras x Kokushibou (Kimetsu no Yaiba) - Castelo Infinito | M4rkim'),
  ('m4rkim','Vilões (Animes) - Coração Sujo | M4rkim'),
  ('m4rkim','Qin Shi Huang (Shuumatsu no Valkyrie) - China | M4rkim'),
  ('m4rkim','Sukuna (Jujutsu Kaisen) - Santuário Malevolente | M4rkim'),
  ('basara','Gear 5 | Luffy Pt. 3 (One Piece) | Basara'),
  ('basara','Luar de Sangue | Luas Superiores (Demon Slayer) | Basara'),
  ('basara','A Nova Era | Yonkous (One Piece) | Basara'),
  ('basara','Sukuna VS. Satoru Gojo | Santuário Infinito (Jujutsu Kaisen) | Basara ft. @DaaruiOficial'),
  ('basara','Monarca Das Sombras | Sung Jin Woo Pt. II (Solo Leveling) | Basara')
) as v(artist_slug,title)
join public.artists a on a.slug=v.artist_slug;

commit;
