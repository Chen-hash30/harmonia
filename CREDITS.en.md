# Sample sources and licenses

[简体中文](CREDITS.md) | English

Harmonia's code is licensed under the [MIT License](LICENSE). **Neither this repository nor the installer contains any sample files.** The first time you use a real-sample source, the app downloads it from the library's public repository listed below and caches it locally (by default in `%APPDATA%\Harmonia\samples`; configurable under Settings → Data location).

| Library | Author | License | Downloaded from | Used in Harmonia for |
|---|---|---|---|---|
| Salamander Grand Piano V3 | Alexander Holm | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | [Tonejs/audio](https://github.com/Tonejs/audio) (mp3 version) | Grand piano |
| FluidR3_GM SoundFont | Frank Wen et al.; pre-rendered by Benjamin Gleitzman | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) | Electric piano, organ, music box, guitars, bass, sax, vibraphone, synths, choir; approximations for guzheng, pipa and dizi |
| VSCO 2 Community Edition | Versilian Studios LLC | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [sgossner/VSCO-2-CE](https://github.com/sgossner/VSCO-2-CE) | Strings, violin, cello, harp, flute, clarinet, brass, marimba, glockenspiel |
| Virtuosity Drums | Versilian Studios LLC, Karoryfer Samples; drummer Austin McMahon | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [sfzinstruments/virtuosity_drums](https://github.com/sfzinstruments/virtuosity_drums) | Drum kits "Jazz · close-mic" (kick and snare close mics + overheads) and "Jazz · room" (mid mic); tambourine, shaker, cowbell, claves |
| AVL Drumkits | Glen MacArthur | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [studiorack/avl-drumkits](https://github.com/studiorack/avl-drumkits) | Drum kits "Pop · Pearl" (Pearl drums + Sabian cymbals) and "Rock · Ludwig" (Ludwig drums + Zildjian cymbals) |

## Music you make with these samples

- **CC0** (VSCO 2, Virtuosity Drums): no restrictions, no attribution required.
- **CC BY 3.0** (Salamander, FluidR3) and **CC BY-SA 3.0** (AVL Drumkits): when you publish music that uses these samples, please credit them, e.g. "uses samples from Salamander Grand Piano, FluidR3_GM and AVL Drumkits" in the description.
- As the author of AVL Drumkits notes, music made with the samples can be licensed freely; **if you modify the samples themselves or build a new sample library from them**, you must release it under CC BY-SA with attribution.

## Processing notes

- Some VSCO 2 file names are an octave off from the pitch that actually sounds; Harmonia uses the pitch measured from the audio.
- On load, the app trims leading silence and normalizes level; the original cached files are never modified.

Thanks to all the sample library authors for sharing their work.
