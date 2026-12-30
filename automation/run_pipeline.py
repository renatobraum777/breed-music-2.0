#!/usr/bin/env python3
"""BREED MUSIC authorized audio pipeline.
Only processes tracks already approved in the BREED admin API for artists that are
active with written permission status. Approval can be automatic per channel or manual.
No cookies, login, DRM,
paywall, or access-control bypass options are used.
"""
from __future__ import annotations
import os, sys, tempfile, subprocess, time
from pathlib import Path
import requests

API = os.environ.get("BREED_API_URL", "").rstrip("/")
TOKEN = os.environ.get("BREED_INGEST_TOKEN", "")
LIMIT = max(1, min(8, int(os.environ.get("MAX_TRACKS_PER_RUN", "3"))))
MAX_BYTES = 45 * 1024 * 1024
SESSION = requests.Session()
SESSION.headers.update({"Authorization": f"Bearer {TOKEN}"})


def require_config() -> None:
    if not API.startswith("https://"):
        raise SystemExit("BREED_API_URL precisa ser uma URL HTTPS do Worker.")
    if not TOKEN:
        raise SystemExit("BREED_INGEST_TOKEN não foi configurado nos Secrets do GitHub Actions.")
    if len(TOKEN) < 24:
        raise SystemExit("BREED_INGEST_TOKEN tem menos de 24 caracteres. Configure o mesmo token forte (32+ caracteres) usado no secret INGEST_TOKEN do Cloudflare Worker.")


def request_json(method: str, path: str, **kwargs):
    response = SESSION.request(method, f"{API}{path}", timeout=(15, 90), **kwargs)
    if not response.ok:
        raise RuntimeError(f"API {path} respondeu {response.status_code}: {response.text[:500]}")
    return response.json() if response.content else {}


def download_audio(video_url: str, output_dir: Path, song_id: str) -> Path:
    template = str(output_dir / f"{song_id}.%(ext)s")
    command = [
        "yt-dlp", "--no-playlist", "--no-progress", "--no-warnings",
        "--extract-audio", "--audio-format", "mp3", "--audio-quality", "5",
        "--output", template, video_url,
    ]
    result = subprocess.run(command, capture_output=True, text=True, timeout=900, check=False)
    if result.returncode != 0:
        message = (result.stderr or result.stdout or "yt-dlp falhou")[-1200:]
        raise RuntimeError(message)
    audio = output_dir / f"{song_id}.mp3"
    if not audio.exists() or audio.stat().st_size == 0:
        candidates = list(output_dir.glob(f"{song_id}.*"))
        if not candidates:
            raise RuntimeError("O processamento terminou sem gerar um arquivo de áudio.")
        audio = candidates[0]
    if audio.stat().st_size > MAX_BYTES:
        raise RuntimeError("Arquivo passou do limite de 45 MB do plano gratuito.")
    return audio


def ingest(track: dict, audio_path: Path) -> None:
    song_id = str(track["id"])
    source_url = str(track.get("source_url") or "")
    with audio_path.open("rb") as stream:
        files = {"file": (f"{song_id}.mp3", stream, "audio/mpeg")}
        data = {
            "song_id": song_id,
            "rights_confirmation": "confirmed",
            "source_provider": "BREED authorized audio pipeline (yt-dlp + FFmpeg)",
            "source_reference": source_url,
        }
        response = SESSION.post(f"{API}/api/admin/ingest", data=data, files=files, timeout=(30, 240))
    if not response.ok:
        raise RuntimeError(f"Ingestão recusada ({response.status_code}): {response.text[:500]}")


def main() -> int:
    require_config()
    print("1/3 - Sincronizando metadados dos canais ativos...")
    result = request_json("POST", "/api/admin/sync")
    print(f"Canais consultados: {result.get('checked', 0)}")
    print("2/3 - Buscando faixas aprovadas para ingestão automática...")
    tracks = request_json("GET", f"/api/admin/pipeline/tracks?limit={LIMIT}")
    print(f"Faixas na fila: {len(tracks)}")
    if not tracks:
        print("Nenhuma faixa elegível. Verifique canal ativo, autorização e aprovação automática ou manual.")
        return 0
    succeeded = 0
    failed = 0
    for index, track in enumerate(tracks, 1):
        title = str(track.get("title") or track.get("id"))
        url = str(track.get("source_url") or "")
        if not url.startswith("https://www.youtube.com/"):
            print(f"[{index}/{len(tracks)}] Ignorada URL inválida: {title}")
            failed += 1
            continue
        print(f"[{index}/{len(tracks)}] Processando: {title}")
        with tempfile.TemporaryDirectory(prefix="breed-audio-") as temp:
            try:
                audio = download_audio(url, Path(temp), str(track["id"]))
                ingest(track, audio)
                succeeded += 1
                print(f"  Publicada ({audio.stat().st_size:,} bytes).")
            except (RuntimeError, subprocess.TimeoutExpired, requests.RequestException) as exc:
                failed += 1
                print(f"  FALHA: {exc}", file=sys.stderr)
        time.sleep(2)
    print(f"3/3 - Finalizado. Publicadas: {succeeded}; falhas: {failed}.")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
