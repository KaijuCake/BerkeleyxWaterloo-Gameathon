"""Match old and new eight-bar performances at one playback level."""
import json
from pathlib import Path
import subprocess
import tempfile

from audio_dsp import write_pcm


def integrated_loudness(path, ffmpeg):
    report = subprocess.run([ffmpeg,'-hide_banner','-nostats','-i',str(path),'-af',
                             'loudnorm=print_format=json','-f','null','-'],
                            check=True,stderr=subprocess.PIPE,text=True).stderr
    return float(json.loads(report[report.rindex('{'):report.rindex('}')+1])['input_i'])


def match_reference(id, audio, archive, ffmpeg, read_stereo):
    with tempfile.TemporaryDirectory() as folder:
        new,old=(Path(folder)/name for name in ('current.wav','previous.wav'))
        write_pcm(new,audio,24)
        filename=id+'.wav'
        old.write_bytes((archive/filename).read_bytes() if isinstance(archive,Path) else archive.read(filename))
        previous=read_stereo(old)
        if previous.shape!=audio.shape:
            raise ValueError(f'Performance lengths differ for {id}')
        new_level=integrated_loudness(new,ffmpeg)
        old_level=integrated_loudness(old,ffmpeg)
    target=min(new_level,old_level)
    return audio*10**((target-new_level)/20), previous*10**((target-old_level)/20),target
