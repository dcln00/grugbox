import sys
from pathlib import Path

import soundfile
from kokoro import KPipeline


def main():
    text_path, voice, output_path = sys.argv[1:]
    text = Path(text_path).read_text(encoding="utf-8")
    pipeline = KPipeline(lang_code="a", device="cpu", repo_id="hexgrad/Kokoro-82M")
    with soundfile.SoundFile(output_path, "w", 24000, 1, subtype="PCM_16") as recording:
        for result in pipeline(text, voice=voice, split_pattern=r"\n+"):
            if result.audio is None or not result.audio.numel():
                raise RuntimeError("Kokoro returned an empty audio chunk.")
            recording.write(result.audio.cpu().numpy())
        if recording.tell() == 0:
            raise RuntimeError("Kokoro returned no audio.")


if __name__ == "__main__":
    main()
