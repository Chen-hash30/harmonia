# 采样来源与授权

简体中文 | [English](CREDITS.en.md)

Harmonia 的代码按 [MIT License](LICENSE) 授权。**本仓库和安装包都不包含任何采样文件。**软件在你第一次使用某个真实采样音源时，才从下列采样库的公开仓库下载，并缓存在本机（默认 `%APPDATA%\Harmonia\samples`，可在「设置 → 数据存储位置」更改）。

| 采样库 | 作者 | 授权 | 下载自 | 在 Harmonia 中用于 |
|---|---|---|---|---|
| Salamander Grand Piano V3 | Alexander Holm | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | [Tonejs/audio](https://github.com/Tonejs/audio)（mp3 版本） | 三角钢琴 |
| FluidR3_GM SoundFont | Frank Wen 等；预渲染：Benjamin Gleitzman | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) | 电钢琴、管风琴、八音盒、吉他、贝斯、萨克斯、颤音琴、合成器、合唱；古筝、琵琶、竹笛的近似音色 |
| VSCO 2 Community Edition | Versilian Studios LLC | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [sgossner/VSCO-2-CE](https://github.com/sgossner/VSCO-2-CE) | 弦乐组、小提琴、大提琴、竖琴、长笛、单簧管、铜管组、马林巴、钟琴 |
| Virtuosity Drums | Versilian Studios LLC、Karoryfer Samples；鼓手 Austin McMahon | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [sfzinstruments/virtuosity_drums](https://github.com/sfzinstruments/virtuosity_drums) | 原声鼓组「爵士 · 近距」（底鼓、军鼓近距话筒 + overhead）与「爵士 · 房间」（中距离话筒）；铃鼓、沙锤、牛铃、响棒 |
| AVL Drumkits | Glen MacArthur | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [studiorack/avl-drumkits](https://github.com/studiorack/avl-drumkits) | 原声鼓组「流行 · Pearl」（Pearl 鼓 + Sabian 镲）与「摇滚 · Ludwig」（Ludwig 鼓 + Zildjian 镲） |

## 使用这些采样创作的作品

- **CC0**（VSCO 2、Virtuosity Drums）：没有任何限制，不需要署名。
- **CC BY 3.0**（Salamander、FluidR3）与 **CC BY-SA 3.0**（AVL Drumkits）：公开发布用到这些采样的作品时，请注明采样来源，例如在作品说明里写「使用了 Salamander Grand Piano、FluidR3_GM、AVL Drumkits 采样」。
- AVL Drumkits 的作者说明：用这些采样制作的音乐可以自由授权；**修改采样本身，或用它们制作新的采样库时**，需要按 CC BY-SA 以相同协议发布并署名。

## 处理说明

- VSCO 2 有些乐器的文件名标注的音高与实际发声差一个八度，Harmonia 按频谱实测的音高使用它们。
- 载入时会去掉采样开头的静音并统一响度，不会修改缓存中的原始文件。

感谢所有采样库的作者把作品开放给大家使用。
