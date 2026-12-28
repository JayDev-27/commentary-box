"""Dub a video into Hindi with Sarvam's Dubbing API, in the speaker's own voice.

    .venv/bin/python scripts/dub.py ~/Movies/demo.mp4            # costs about 40 rupees a minute
    .venv/bin/python scripts/dub.py ~/Movies/demo.mp4 --to ta-IN
    .venv/bin/python scripts/dub.py --job JOB_ID ~/Movies/demo.mp4   # pick up a job already paid for

The dubbed video and its subtitles are saved next to the original.
"""

import argparse
import os
import sys
import time
import urllib.request
from pathlib import Path

from dotenv import load_dotenv
from pydantic import ValidationError
from sarvamai import SarvamAI

ENDED = {"completed", "partial_failure", "failed", "deleted"}
FORMATS = {"video": ".mp4", "srt": ".srt"}


def wait_for(check, minutes=60):
    deadline = time.monotonic() + minutes * 60
    while time.monotonic() < deadline:
        found = check()
        if found:
            return found
        time.sleep(10)
    raise TimeoutError("Sarvam is taking too long. Run this again with --job to pick it up.")


def main():
    parser = argparse.ArgumentParser(description="Dub a video with Sarvam.")
    parser.add_argument("video", type=Path)
    parser.add_argument("--from", dest="source", default="en-IN", help="the language spoken in the video")
    parser.add_argument("--to", default="hi-IN", help="the language to dub into")
    parser.add_argument("--speakers", type=int, default=1)
    parser.add_argument("--job", help="a job that was already started")
    args = parser.parse_args()
    if not args.video.is_file():
        sys.exit(f"There is no video at {args.video}")
    load_dotenv(Path(__file__).parent.parent / ".env")
    if not os.environ.get("SARVAM_API_KEY"):
        sys.exit("Add SARVAM_API_KEY to .env first.")
    dubbing = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"], timeout=60).dubbing

    job = args.job
    if not job:
        made = dubbing.create(
            source_language_code=args.source,
            target_language_codes=[args.to],
            export_options=list(FORMATS),
            voice_cloning=True,
            num_speakers=args.speakers,
            job_name=args.video.name,
        ).data
        job = made.job_id
        print(f"Job {job}: uploading {args.video.name}", flush=True)
        dubbing.upload(made.upload_url, args.video)
        try:
            dubbing.start(job_id=job)
        except ValidationError:
            pass  # it did start: the SDK expects job_id in the reply, and Sarvam sends project_id

    def ended():
        live = dubbing.get_live_status(job_id=job).data
        print(f"{live.progress or 0:>3}%  {live.current_step_label or live.status}", flush=True)
        return live if live.status in ENDED else None

    live = wait_for(ended)
    if live.status in ("failed", "deleted"):
        sys.exit(f"Dubbing failed: {live.error_message or live.status}")

    def exported():
        files = {e.export_type: e for e in dubbing.get_export_status(job_id=job, limit=100).data.exports or [] if e.target_language == args.to and not e.is_stale}
        return files if all(kind in files and files[kind].status in ("completed", "failed") for kind in FORMATS) else None

    lost = False
    for kind, made in wait_for(exported).items():
        if kind not in FORMATS:
            continue
        if made.status != "completed":
            print(f"Sarvam could not make the {kind} file.")
            lost = True
            continue
        out = args.video.with_name(f"{args.video.stem}-{args.to}{FORMATS[kind]}")
        urllib.request.urlretrieve(made.download_url, out)
        print(f"Saved {out}")
    sys.exit(lost)


if __name__ == "__main__":
    main()
