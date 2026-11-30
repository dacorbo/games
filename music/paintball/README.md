# Paintball's music

Makes `games/paintball/songs`. Not part of the game or its build.

1. `python3 -m venv v && v/bin/pip install numpy scipy soundfile numba && v/bin/pip install --no-deps tinysoundfont` (and ffmpeg). On Python 3.9, tinysoundfont needs `from __future__ import annotations` atop its files, and its `__init__.py` cut down to `from .synth import Synth, SoundFontException`.
2. Into `dl/`: `VCSL.json` and `VSCO-2-CE.json` from `https://api.github.com/repos/sgossner/<name>/git/trees/HEAD?recursive=1`, and [MuseScore_General.sf2](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/) as `ms.sf2`. Then `v/bin/python get.py` (3 GB).
3. `v/bin/python warpath.py`, or another. It leaves the layers, the ending and a preview in `out/`, and prints the loop's length, which `games/paintball/music.ts` has to match to the sample.

`eng.py` is the sampler and effects, `kit.py` and `song.py` the instruments, `stems.py` the loops and layers.
