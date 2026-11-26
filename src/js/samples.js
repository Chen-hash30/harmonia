/* Harmonia — 真实录音采样引擎
 * 采样来源（均可免费使用，详见 CREDITS.md）：
 *   · Salamander Grand Piano V3 — Alexander Holm，CC BY 3.0（Tone.js 提供的 mp3 版本）
 *   · FluidR3_GM — Frank Wen 等，CC BY 3.0（Benjamin Gleitzman 预渲染的 midi-js-soundfonts）
 *   · VSCO 2 Community Edition — Versilian Studios，CC0 1.0（公有领域）
 *   · Virtuosity Drums — Versilian Studios & Karoryfer Samples，CC0 1.0（原声爵士鼓组）
 *   · AVL Drumkits — Glen MacArthur，CC BY-SA 3.0（Black Pearl / Red Zeppelin 干声鼓组）
 * 采样按需下载并缓存在本机，未下载完成时自动使用合成音色。
 */
(function (global) {
  'use strict';
  const LIBS = {
    salamander: { name: 'Salamander', full: 'Salamander Grand Piano V3', license: 'CC BY 3.0', author: 'Alexander Holm', repo: 'Tonejs/audio', ref: 'master' },
    fluid: { name: 'FluidR3', full: 'FluidR3_GM SoundFont', license: 'CC BY 3.0', author: 'Frank Wen / Benjamin Gleitzman', repo: 'gleitz/midi-js-soundfonts', ref: 'gh-pages' },
    vsco: { name: 'VSCO 2', full: 'VSCO 2 Community Edition', license: 'CC0 1.0', author: 'Versilian Studios', repo: 'sgossner/VSCO-2-CE', ref: 'master' },
    vd: { name: 'Virtuosity', full: 'Virtuosity Drums', license: 'CC0 1.0', author: 'Versilian Studios & Karoryfer Samples', repo: 'sfzinstruments/virtuosity_drums', ref: 'master' },
    avl: { name: 'AVL', full: 'AVL Drumkits', license: 'CC BY-SA 3.0', author: 'Glen MacArthur', repo: 'studiorack/avl-drumkits', ref: 'main' }
  };
  // 原声鼓组：每个鼓件 [仓库路径, 力度层, 轮换序号, 字节数]（mid 话筒位置，官方 06-mid-mic 预设即单独使用此位置）
  const VD_KIT = {"kick":[["Samples/mid/kick/mid_kick_snon_vl1_rr1.flac",1,1,274991],["Samples/mid/kick/mid_kick_snon_vl1_rr2.flac",1,2,229175],["Samples/mid/kick/mid_kick_snon_vl2_rr1.flac",2,1,234232],["Samples/mid/kick/mid_kick_snon_vl2_rr2.flac",2,2,221792],["Samples/mid/kick/mid_kick_snon_vl3_rr1.flac",3,1,275974],["Samples/mid/kick/mid_kick_snon_vl3_rr2.flac",3,2,282943],["Samples/mid/kick/mid_kick_snon_vl4_rr1.flac",4,1,285149],["Samples/mid/kick/mid_kick_snon_vl4_rr2.flac",4,2,299216]],"snare":[["Samples/mid/snare/mid_snare_center_vl4.flac",4,1,179765],["Samples/mid/snare/mid_snare_center_vl10.flac",10,1,229554],["Samples/mid/snare/mid_snare_center_vl16.flac",16,1,205928],["Samples/mid/snare/mid_snare_center_vl22.flac",22,1,221274],["Samples/mid/snare/mid_snare_center_vl28.flac",28,1,241162],["Samples/mid/snare/mid_snare_center_vl33.flac",33,1,265663],["Samples/mid/snare/mid_snare_center_vl36.flac",36,1,249869]],"rimshot":[["Samples/mid/snare/mid_snare_rimshot_vl3.flac",3,1,352760],["Samples/mid/snare/mid_snare_rimshot_vl6.flac",6,1,278257],["Samples/mid/snare/mid_snare_rimshot_vl9.flac",9,1,260942],["Samples/mid/snare/mid_snare_rimshot_vl12.flac",12,1,260301]],"xstick":[["Samples/mid/snare/mid_snare_crossstick_vl4.flac",4,1,331885],["Samples/mid/snare/mid_snare_crossstick_vl8.flac",8,1,321069],["Samples/mid/snare/mid_snare_crossstick_vl12.flac",12,1,341116],["Samples/mid/snare/mid_snare_crossstick_vl16.flac",16,1,308115]],"hhc":[["Samples/mid/hh/mid_hh_closed_vl1_rr1.flac",1,1,91567],["Samples/mid/hh/mid_hh_closed_vl1_rr2.flac",1,2,69375],["Samples/mid/hh/mid_hh_closed_vl2_rr1.flac",2,1,83468],["Samples/mid/hh/mid_hh_closed_vl2_rr2.flac",2,2,78372],["Samples/mid/hh/mid_hh_closed_vl3_rr1.flac",3,1,96320],["Samples/mid/hh/mid_hh_closed_vl3_rr2.flac",3,2,96470],["Samples/mid/hh/mid_hh_closed_vl4_rr1.flac",4,1,122698],["Samples/mid/hh/mid_hh_closed_vl4_rr2.flac",4,2,120365]],"hhp":[["Samples/mid/hh/mid_hh_pedal_vl1_rr1.flac",1,1,229894],["Samples/mid/hh/mid_hh_pedal_vl1_rr2.flac",1,2,208714],["Samples/mid/hh/mid_hh_pedal_vl2_rr1.flac",2,1,240694],["Samples/mid/hh/mid_hh_pedal_vl2_rr2.flac",2,2,223496],["Samples/mid/hh/mid_hh_pedal_vl3_rr1.flac",3,1,282743],["Samples/mid/hh/mid_hh_pedal_vl3_rr2.flac",3,2,293102]],"hho":[["Samples/mid/hh/mid_hh_open_vl1_rr1.flac",1,1,1036001],["Samples/mid/hh/mid_hh_open_vl2_rr1.flac",2,1,953760],["Samples/mid/hh/mid_hh_open_vl3_rr1.flac",3,1,1187356],["Samples/mid/hh/mid_hh_open_vl4_rr1.flac",4,1,1493113]],"crash":[["Samples/mid/crash/mid_crash_crash_vl1_rr1.flac",1,1,1431477],["Samples/mid/crash/mid_crash_crash_vl2_rr1.flac",2,1,1609725],["Samples/mid/crash/mid_crash_crash_vl3_rr1.flac",3,1,1832655]],"ride":[["Samples/mid/ride/mid_ride_ride_vl1_rr1.flac",1,1,1280792],["Samples/mid/ride/mid_ride_ride_vl1_rr2.flac",1,2,982174],["Samples/mid/ride/mid_ride_ride_vl2_rr1.flac",2,1,1085707],["Samples/mid/ride/mid_ride_ride_vl2_rr2.flac",2,2,1089137],["Samples/mid/ride/mid_ride_ride_vl3_rr1.flac",3,1,1058738],["Samples/mid/ride/mid_ride_ride_vl3_rr2.flac",3,2,888753]],"bell":[["Samples/mid/ride/mid_ride_bell_vl1_rr1.flac",1,1,690253],["Samples/mid/ride/mid_ride_bell_vl2_rr1.flac",2,1,744941],["Samples/mid/ride/mid_ride_bell_vl3_rr1.flac",3,1,1037002]],"ltom":[["Samples/mid/ltom/mid_ltom_center_vl4.flac",4,1,277591],["Samples/mid/ltom/mid_ltom_center_vl8.flac",8,1,568236],["Samples/mid/ltom/mid_ltom_center_vl12.flac",12,1,561706],["Samples/mid/ltom/mid_ltom_center_vl16.flac",16,1,502824]],"htom":[["Samples/mid/htom/mid_htom_center_vl4.flac",4,1,217562],["Samples/mid/htom/mid_htom_center_vl8.flac",8,1,238187],["Samples/mid/htom/mid_htom_center_vl12.flac",12,1,222272],["Samples/mid/htom/mid_htom_center_vl16.flac",16,1,278571]],"tamb":[["Samples/perc/close/tambourine/Tamb1_Shake_rr1_Close.wav",1,1,127086],["Samples/perc/close/tambourine/Tamb1_Shake_rr2_Close.wav",1,2,124444],["Samples/perc/close/tambourine/Tamb1_Shake_rr3_Close.wav",1,3,106336]],"shaker":[["Samples/perc/close/shaker/LShaker_Shake1D_rr1_Close.wav",1,1,138788],["Samples/perc/close/shaker/LShaker_Shake1D_rr2_Close.wav",1,2,131786],["Samples/perc/close/shaker/LShaker_Shake1D_rr3_Close.wav",1,3,118624]],"cowbell":[["Samples/perc/close/cowbell/Cowbell1_Normal_v1_rr1_Close.wav",1,1,91688],["Samples/perc/close/cowbell/Cowbell1_Normal_v2_rr1_Close.wav",2,1,87536],["Samples/perc/close/cowbell/Cowbell1_Normal_v3_rr1_Close.wav",3,1,83002]],"claves":[["Samples/perc/close/claves/Claves1_Hit_v1_rr1_Close.wav",1,1,99976],["Samples/perc/close/claves/Claves1_Hit_v2_rr1_Close.wav",2,1,95958],["Samples/perc/close/claves/Claves1_Hit_v3_rr1_Close.wav",3,1,114434]]};
  // 鼓件在整套鼓里的目标电平（保留每个鼓件内部各力度层的真实强弱差异）
  const VD_LEVEL = { kick: 1.0, snare: 0.85, rimshot: 0.85, xstick: 0.55, hhc: 0.42, hhp: 0.36, hho: 0.5, crash: 0.55, ride: 0.45, bell: 0.5, ltom: 0.8, htom: 0.78, tamb: 0.4, shaker: 0.36, cowbell: 0.45, claves: 0.45 };
  const AVL_LEVEL = Object.assign({}, VD_LEVEL, { clap: 0.6, mtom: 0.78, crash2: 0.52, splash: 0.42, hhc: 0.4, hhp: 0.34, hho: 0.46 });
  // GM 鼓音符 → [鼓件, 变调倍率]；没有的音符继续用合成音色
  const VD_MAP = {
    35: ['kick', 1], 36: ['kick', 1], 37: ['xstick', 1], 38: ['snare', 1], 40: ['rimshot', 1],
    41: ['ltom', 0.89], 43: ['ltom', 0.94], 45: ['ltom', 1], 47: ['htom', 0.9], 48: ['htom', 0.95], 50: ['htom', 1],
    42: ['hhc', 1], 44: ['hhp', 1], 46: ['hho', 1],
    49: ['crash', 1], 57: ['crash', 0.96], 55: ['crash', 1.15], 51: ['ride', 1], 59: ['ride', 1.03], 53: ['bell', 1],
    54: ['tamb', 1], 56: ['cowbell', 1], 70: ['shaker', 1], 82: ['shaker', 1], 75: ['claves', 1]
  };
  const AVL_MAP = {
    35: ['kick', 1], 36: ['kick', 1], 37: ['xstick', 1], 38: ['snare', 1], 39: ['clap', 1], 40: ['rimshot', 1],
    41: ['ltom', 0.94], 43: ['ltom', 1], 45: ['mtom', 0.97], 47: ['mtom', 1], 48: ['htom', 1], 50: ['htom', 1.06],
    42: ['hhc', 1], 44: ['hhp', 1], 46: ['hho', 1],
    49: ['crash', 1], 57: ['crash2', 1], 55: ['splash', 1], 51: ['ride', 1], 59: ['ride', 1.02], 53: ['bell', 1],
    54: ['tamb', 1], 56: ['cowbell', 1], 70: ['shaker', 1], 82: ['shaker', 1]
  };
  // 原始录音的声像（取自官方 sfz 映射）
  const AVL_PAN = { snare: -0.2, rimshot: -0.2, xstick: -0.2, ltom: 0.4, mtom: -0.16, htom: -0.16, hhc: -0.36, hhp: -0.36, hho: -0.36, crash: -0.24, crash2: 0.24, splash: -0.16, ride: 0.48, bell: 0.48, tamb: 0.63, cowbell: -0.63, shaker: -0.63 };
  /**
   * 原声鼓组。files：{ 鼓件: [[仓库路径, 力度层, 轮换序号, 字节数, 话筒], ...] }
   * 同一下击打的多个话筒（近距 + overhead）同时播放，按录音时的原始比例混合，与官方 basic kit 预设一致。
   */
  const DRUM_KITS = {
    vdc: { lib: 'vd', label: '爵士 · 近距', title: 'Virtuosity Drums · 底鼓 / 军鼓近距话筒 + overhead，干净有力', files: {"kick":[["Samples/kickmic/kick/kickmic_kick_snon_vl1_rr1.flac",1,1,103238,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl1_rr1.flac",1,1,233145,"oh"],["Samples/kickmic/kick/kickmic_kick_snon_vl1_rr2.flac",1,2,85389,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl1_rr2.flac",1,2,193912,"oh"],["Samples/kickmic/kick/kickmic_kick_snon_vl2_rr1.flac",2,1,89460,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl2_rr1.flac",2,1,199624,"oh"],["Samples/kickmic/kick/kickmic_kick_snon_vl2_rr2.flac",2,2,85349,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl2_rr2.flac",2,2,189099,"oh"],["Samples/kickmic/kick/kickmic_kick_snon_vl3_rr1.flac",3,1,107117,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl3_rr1.flac",3,1,238351,"oh"],["Samples/kickmic/kick/kickmic_kick_snon_vl3_rr2.flac",3,2,110359,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl3_rr2.flac",3,2,244684,"oh"],["Samples/kickmic/kick/kickmic_kick_snon_vl4_rr1.flac",4,1,112410,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl4_rr1.flac",4,1,250462,"oh"],["Samples/kickmic/kick/kickmic_kick_snon_vl4_rr2.flac",4,2,117300,"kickmic"],["Samples/oh/kick/oh_kick_snon_vl4_rr2.flac",4,2,263000,"oh"]],"snare":[["Samples/snaremic/snare/snaremic_snare_center_vl4.flac",4,1,68180,"snaremic"],["Samples/oh/snare/oh_snare_center_vl4.flac",4,1,155769,"oh"],["Samples/snaremic/snare/snaremic_snare_center_vl10.flac",10,1,88281,"snaremic"],["Samples/oh/snare/oh_snare_center_vl10.flac",10,1,200657,"oh"],["Samples/snaremic/snare/snaremic_snare_center_vl16.flac",16,1,80031,"snaremic"],["Samples/oh/snare/oh_snare_center_vl16.flac",16,1,180951,"oh"],["Samples/snaremic/snare/snaremic_snare_center_vl22.flac",22,1,86829,"snaremic"],["Samples/oh/snare/oh_snare_center_vl22.flac",22,1,195187,"oh"],["Samples/snaremic/snare/snaremic_snare_center_vl28.flac",28,1,96707,"snaremic"],["Samples/oh/snare/oh_snare_center_vl28.flac",28,1,214082,"oh"],["Samples/snaremic/snare/snaremic_snare_center_vl33.flac",33,1,106992,"snaremic"],["Samples/oh/snare/oh_snare_center_vl33.flac",33,1,237081,"oh"],["Samples/snaremic/snare/snaremic_snare_center_vl36.flac",36,1,101557,"snaremic"],["Samples/oh/snare/oh_snare_center_vl36.flac",36,1,223974,"oh"]],"rimshot":[["Samples/snaremic/snare/snaremic_snare_rimshot_vl3.flac",3,1,148260,"snaremic"],["Samples/oh/snare/oh_snare_rimshot_vl3.flac",3,1,319189,"oh"],["Samples/snaremic/snare/snaremic_snare_rimshot_vl6.flac",6,1,119190,"snaremic"],["Samples/oh/snare/oh_snare_rimshot_vl6.flac",6,1,254746,"oh"],["Samples/snaremic/snare/snaremic_snare_rimshot_vl9.flac",9,1,118668,"snaremic"],["Samples/oh/snare/oh_snare_rimshot_vl9.flac",9,1,247172,"oh"],["Samples/snaremic/snare/snaremic_snare_rimshot_vl12.flac",12,1,108902,"snaremic"],["Samples/oh/snare/oh_snare_rimshot_vl12.flac",12,1,236423,"oh"]],"xstick":[["Samples/snaremic/snare/snaremic_snare_crossstick_vl4.flac",4,1,122022,"snaremic"],["Samples/oh/snare/oh_snare_crossstick_vl4.flac",4,1,284850,"oh"],["Samples/snaremic/snare/snaremic_snare_crossstick_vl8.flac",8,1,117773,"snaremic"],["Samples/oh/snare/oh_snare_crossstick_vl8.flac",8,1,275184,"oh"],["Samples/snaremic/snare/snaremic_snare_crossstick_vl12.flac",12,1,126901,"snaremic"],["Samples/oh/snare/oh_snare_crossstick_vl12.flac",12,1,294292,"oh"],["Samples/snaremic/snare/snaremic_snare_crossstick_vl16.flac",16,1,116223,"snaremic"],["Samples/oh/snare/oh_snare_crossstick_vl16.flac",16,1,269396,"oh"]],"hhc":[["Samples/oh/hh/oh_hh_closed_vl1_rr1.flac",1,1,79433,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl1_rr1.flac",1,1,33976,"snaremic"],["Samples/oh/hh/oh_hh_closed_vl1_rr2.flac",1,2,60762,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl1_rr2.flac",1,2,25883,"snaremic"],["Samples/oh/hh/oh_hh_closed_vl2_rr1.flac",2,1,73755,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl2_rr1.flac",2,1,31477,"snaremic"],["Samples/oh/hh/oh_hh_closed_vl2_rr2.flac",2,2,69306,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl2_rr2.flac",2,2,29626,"snaremic"],["Samples/oh/hh/oh_hh_closed_vl3_rr1.flac",3,1,85639,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl3_rr1.flac",3,1,36700,"snaremic"],["Samples/oh/hh/oh_hh_closed_vl3_rr2.flac",3,2,85482,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl3_rr2.flac",3,2,36525,"snaremic"],["Samples/oh/hh/oh_hh_closed_vl4_rr1.flac",4,1,111711,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl4_rr1.flac",4,1,48628,"snaremic"],["Samples/oh/hh/oh_hh_closed_vl4_rr2.flac",4,2,109478,"oh"],["Samples/snaremic/hh/snaremic_hh_closed_vl4_rr2.flac",4,2,47606,"snaremic"]],"hhp":[["Samples/oh/hh/oh_hh_pedal_vl1_rr1.flac",1,1,198789,"oh"],["Samples/snaremic/hh/snaremic_hh_pedal_vl1_rr1.flac",1,1,85090,"snaremic"],["Samples/oh/hh/oh_hh_pedal_vl1_rr2.flac",1,2,181345,"oh"],["Samples/snaremic/hh/snaremic_hh_pedal_vl1_rr2.flac",1,2,77669,"snaremic"],["Samples/oh/hh/oh_hh_pedal_vl2_rr1.flac",2,1,210256,"oh"],["Samples/snaremic/hh/snaremic_hh_pedal_vl2_rr1.flac",2,1,90500,"snaremic"],["Samples/oh/hh/oh_hh_pedal_vl2_rr2.flac",2,2,195030,"oh"],["Samples/snaremic/hh/snaremic_hh_pedal_vl2_rr2.flac",2,2,83709,"snaremic"],["Samples/oh/hh/oh_hh_pedal_vl3_rr1.flac",3,1,245386,"oh"],["Samples/snaremic/hh/snaremic_hh_pedal_vl3_rr1.flac",3,1,105206,"snaremic"],["Samples/oh/hh/oh_hh_pedal_vl3_rr2.flac",3,2,254347,"oh"],["Samples/snaremic/hh/snaremic_hh_pedal_vl3_rr2.flac",3,2,108913,"snaremic"]],"hho":[["Samples/oh/hh/oh_hh_open_vl1_rr1.flac",1,1,911893,"oh"],["Samples/snaremic/hh/snaremic_hh_open_vl1_rr1.flac",1,1,391431,"snaremic"],["Samples/oh/hh/oh_hh_open_vl2_rr1.flac",2,1,851427,"oh"],["Samples/snaremic/hh/snaremic_hh_open_vl2_rr1.flac",2,1,368729,"snaremic"],["Samples/oh/hh/oh_hh_open_vl3_rr1.flac",3,1,1050271,"oh"],["Samples/snaremic/hh/snaremic_hh_open_vl3_rr1.flac",3,1,453647,"snaremic"],["Samples/oh/hh/oh_hh_open_vl4_rr1.flac",4,1,1350021,"oh"],["Samples/snaremic/hh/snaremic_hh_open_vl4_rr1.flac",4,1,610335,"snaremic"]],"crash":[["Samples/oh/crash/oh_crash_crash_vl1_rr1.flac",1,1,1264401,"oh"],["Samples/oh/crash/oh_crash_crash_vl2_rr1.flac",2,1,1426940,"oh"],["Samples/oh/crash/oh_crash_crash_vl3_rr1.flac",3,1,1628049,"oh"]],"ride":[["Samples/oh/ride/oh_ride_ride_vl1_rr1.flac",1,1,1107361,"oh"],["Samples/oh/ride/oh_ride_ride_vl1_rr2.flac",1,2,862504,"oh"],["Samples/oh/ride/oh_ride_ride_vl2_rr1.flac",2,1,961942,"oh"],["Samples/oh/ride/oh_ride_ride_vl2_rr2.flac",2,2,967228,"oh"],["Samples/oh/ride/oh_ride_ride_vl3_rr1.flac",3,1,945050,"oh"],["Samples/oh/ride/oh_ride_ride_vl3_rr2.flac",3,2,803470,"oh"]],"bell":[["Samples/oh/ride/oh_ride_bell_vl1_rr1.flac",1,1,600750,"oh"],["Samples/oh/ride/oh_ride_bell_vl2_rr1.flac",2,1,659602,"oh"],["Samples/oh/ride/oh_ride_bell_vl3_rr1.flac",3,1,938303,"oh"]],"ltom":[["Samples/oh/ltom/oh_ltom_center_vl4.flac",4,1,240008,"oh"],["Samples/snaremic/ltom/snaremic_ltom_center_vl4.flac",4,1,101435,"snaremic"],["Samples/oh/ltom/oh_ltom_center_vl8.flac",8,1,488698,"oh"],["Samples/snaremic/ltom/snaremic_ltom_center_vl8.flac",8,1,207707,"snaremic"],["Samples/oh/ltom/oh_ltom_center_vl12.flac",12,1,485609,"oh"],["Samples/snaremic/ltom/snaremic_ltom_center_vl12.flac",12,1,207534,"snaremic"],["Samples/oh/ltom/oh_ltom_center_vl16.flac",16,1,435742,"oh"],["Samples/snaremic/ltom/snaremic_ltom_center_vl16.flac",16,1,185327,"snaremic"]],"htom":[["Samples/oh/htom/oh_htom_center_vl4.flac",4,1,186999,"oh"],["Samples/snaremic/htom/snaremic_htom_center_vl4.flac",4,1,81127,"snaremic"],["Samples/oh/htom/oh_htom_center_vl8.flac",8,1,206749,"oh"],["Samples/snaremic/htom/snaremic_htom_center_vl8.flac",8,1,90290,"snaremic"],["Samples/oh/htom/oh_htom_center_vl12.flac",12,1,194373,"oh"],["Samples/snaremic/htom/snaremic_htom_center_vl12.flac",12,1,85423,"snaremic"],["Samples/oh/htom/oh_htom_center_vl16.flac",16,1,246151,"oh"],["Samples/snaremic/htom/snaremic_htom_center_vl16.flac",16,1,106547,"snaremic"]],"tamb":[["Samples/perc/close/tambourine/Tamb1_Shake_rr1_Close.wav",1,1,127086,"close"],["Samples/perc/close/tambourine/Tamb1_Shake_rr2_Close.wav",1,2,124444,"close"],["Samples/perc/close/tambourine/Tamb1_Shake_rr3_Close.wav",1,3,106336,"close"]],"shaker":[["Samples/perc/close/shaker/LShaker_Shake1D_rr1_Close.wav",1,1,138788,"close"],["Samples/perc/close/shaker/LShaker_Shake1D_rr2_Close.wav",1,2,131786,"close"],["Samples/perc/close/shaker/LShaker_Shake1D_rr3_Close.wav",1,3,118624,"close"]],"cowbell":[["Samples/perc/close/cowbell/Cowbell1_Normal_v1_rr1_Close.wav",1,1,91688,"close"],["Samples/perc/close/cowbell/Cowbell1_Normal_v2_rr1_Close.wav",2,1,87536,"close"],["Samples/perc/close/cowbell/Cowbell1_Normal_v3_rr1_Close.wav",3,1,83002,"close"]],"claves":[["Samples/perc/close/claves/Claves1_Hit_v1_rr1_Close.wav",1,1,99976,"close"],["Samples/perc/close/claves/Claves1_Hit_v2_rr1_Close.wav",2,1,95958,"close"],["Samples/perc/close/claves/Claves1_Hit_v3_rr1_Close.wav",3,1,114434,"close"]]}, map: VD_MAP, level: VD_LEVEL },
    avlbp: { lib: 'avl', label: '流行 · Pearl', title: 'AVL Black Pearl · Pearl 鼓 + Sabian 镲，干声、紧实，适合流行与摇滚', files: {"clap":[["Samples/39-HandClap-1.flac",1,1,24824,"close"],["Samples/39-HandClap-2.flac",2,1,26439,"close"],["Samples/39-HandClap-3.flac",3,1,28126,"close"],["Samples/39-HandClap-4.flac",4,1,29259,"close"],["Samples/39-HandClap-5.flac",5,1,29987,"close"]],"xstick":[["Samples/37-Sidestick2-1.flac",1,1,20409,"close"],["Samples/37-Sidestick2-2.flac",2,1,21115,"close"],["Samples/37-Sidestick2-3.flac",3,1,21666,"close"],["Samples/37-Sidestick2-4.flac",4,1,21218,"close"],["Samples/37-Sidestick2-5.flac",5,1,22268,"close"]],"hhc":[["Samples/42-SabianRockHatClosed-1.flac",1,1,20257,"close"],["Samples/42-SabianRockHatClosed-2.flac",2,1,22807,"close"],["Samples/42-SabianRockHatClosed-3.flac",3,1,26648,"close"],["Samples/42-SabianRockHatClosed-4.flac",4,1,24735,"close"],["Samples/42-SabianRockHatClosed-5.flac",5,1,25933,"close"]],"hhp":[["Samples/44-SabianRockHatPedal-1.flac",1,1,21784,"close"],["Samples/44-SabianRockHatPedal-2.flac",2,1,22880,"close"],["Samples/44-SabianRockHatPedal-3.flac",3,1,22504,"close"],["Samples/44-SabianRockHatPedal-4.flac",4,1,22698,"close"],["Samples/44-SabianRockHatPedal-5.flac",5,1,23026,"close"]],"hho":[["Samples/46-SabianRockHatSemiOpen-1.flac",1,1,32131,"close"],["Samples/46-SabianRockHatSemiOpen-2.flac",2,1,37521,"close"],["Samples/46-SabianRockHatSemiOpen-3.flac",3,1,41235,"close"],["Samples/46-SabianRockHatSemiOpen-4.flac",4,1,44362,"close"],["Samples/46-SabianRockHatSemiOpen-5.flac",5,1,44870,"close"]],"splash":[["Samples/55-ZildjianA10Splash-1.flac",1,1,105332,"close"],["Samples/55-ZildjianA10Splash-2.flac",2,1,111441,"close"],["Samples/55-ZildjianA10Splash-3.flac",3,1,119200,"close"],["Samples/55-ZildjianA10Splash-4.flac",4,1,118766,"close"],["Samples/55-ZildjianA10Splash-5.flac",5,1,120893,"close"]],"tamb":[["Samples/54-Tambourine-1.flac",1,1,29661,"close"],["Samples/54-Tambourine-2.flac",2,1,31342,"close"],["Samples/54-Tambourine-3.flac",3,1,32790,"close"],["Samples/54-Tambourine-4.flac",4,1,33825,"close"],["Samples/54-Tambourine-5.flac",5,1,33286,"close"]],"cowbell":[["Samples/56-Cowbell-1.flac",1,1,31301,"close"],["Samples/56-Cowbell-2.flac",2,1,33922,"close"],["Samples/56-Cowbell-3.flac",3,1,33898,"close"],["Samples/56-Cowbell-4.flac",4,1,34162,"close"],["Samples/56-Cowbell-5.flac",5,1,36840,"close"]],"shaker":[["Samples/64-Maraca-1.flac",1,1,16055,"close"],["Samples/64-Maraca-2.flac",2,1,16536,"close"],["Samples/64-Maraca-3.flac",3,1,16977,"close"],["Samples/64-Maraca-4.flac",4,1,17464,"close"],["Samples/64-Maraca-5.flac",5,1,17751,"close"]],"kick":[["Samples/36-Pearl22Kick-1.flac",1,1,41222,"close"],["Samples/36-Pearl22Kick-2.flac",2,1,40794,"close"],["Samples/36-Pearl22Kick-3.flac",3,1,47187,"close"],["Samples/36-Pearl22Kick-4.flac",4,1,46572,"close"],["Samples/36-Pearl22Kick-5.flac",5,1,50652,"close"]],"snare":[["Samples/38-PearlSnare2-1.flac",1,1,31102,"close"],["Samples/38-PearlSnare2-2.flac",2,1,49756,"close"],["Samples/38-PearlSnare2-3.flac",3,1,40176,"close"],["Samples/38-PearlSnare2-4.flac",4,1,43368,"close"],["Samples/38-PearlSnare2-5.flac",5,1,45114,"close"]],"rimshot":[["Samples/40-PearlSnare2Edge-1.flac",1,1,43712,"close"],["Samples/40-PearlSnare2Edge-2.flac",2,1,47281,"close"],["Samples/40-PearlSnare2Edge-3.flac",3,1,50220,"close"],["Samples/40-PearlSnare2Edge-4.flac",4,1,50639,"close"],["Samples/40-PearlSnare2Edge-5.flac",5,1,51542,"close"]],"ltom":[["Samples/41-Pearl16FloorTom-1.flac",1,1,54711,"close"],["Samples/41-Pearl16FloorTom-2.flac",2,1,56834,"close"],["Samples/41-Pearl16FloorTom-3.flac",3,1,61628,"close"],["Samples/41-Pearl16FloorTom-4.flac",4,1,62432,"close"],["Samples/41-Pearl16FloorTom-5.flac",5,1,65530,"close"]],"mtom":[["Samples/47-Pearl13Tom2-1.flac",1,1,66096,"close"],["Samples/47-Pearl13Tom2-2.flac",2,1,73585,"close"],["Samples/47-Pearl13Tom2-3.flac",3,1,70303,"close"],["Samples/47-Pearl13Tom2-4.flac",4,1,64630,"close"],["Samples/47-Pearl13Tom2-5.flac",5,1,62010,"close"]],"htom":[["Samples/45-Pearl12Tom-1.flac",1,1,36379,"close"],["Samples/45-Pearl12Tom-2.flac",2,1,41106,"close"],["Samples/45-Pearl12Tom-3.flac",3,1,47258,"close"],["Samples/45-Pearl12Tom-4.flac",4,1,54437,"close"],["Samples/45-Pearl12Tom-5.flac",5,1,62054,"close"]],"crash":[["Samples/49-SabianAA16Crash-1.flac",1,1,90401,"close"],["Samples/49-SabianAA16Crash-2.flac",2,1,84517,"close"],["Samples/49-SabianAA16Crash-3.flac",3,1,103705,"close"],["Samples/49-SabianAA16Crash-4.flac",4,1,121535,"close"],["Samples/49-SabianAA16Crash-5.flac",5,1,134462,"close"]],"crash2":[["Samples/57-SabianAAX17Crash-1.flac",1,1,70913,"close"],["Samples/57-SabianAAX17Crash-2.flac",2,1,106923,"close"],["Samples/57-SabianAAX17Crash-3.flac",3,1,132079,"close"],["Samples/57-SabianAAX17Crash-4.flac",4,1,159063,"close"],["Samples/57-SabianAAX17Crash-5.flac",5,1,175321,"close"]],"ride":[["Samples/51-SabianAAX20Ride-1.flac",1,1,69670,"close"],["Samples/51-SabianAAX20Ride-2.flac",2,1,71770,"close"],["Samples/51-SabianAAX20Ride-3.flac",3,1,90116,"close"],["Samples/51-SabianAAX20Ride-4.flac",4,1,120767,"close"],["Samples/51-SabianAAX20Ride-5.flac",5,1,131313,"close"]],"bell":[["Samples/53-SabianAAX20RideBell-1.flac",1,1,43630,"close"],["Samples/53-SabianAAX20RideBell-2.flac",2,1,64079,"close"],["Samples/53-SabianAAX20RideBell-3.flac",3,1,79148,"close"],["Samples/53-SabianAAX20RideBell-4.flac",4,1,65253,"close"],["Samples/53-SabianAAX20RideBell-5.flac",5,1,72798,"close"]]}, map: AVL_MAP, level: AVL_LEVEL, pan: AVL_PAN },
    avlrz: { lib: 'avl', label: '摇滚 · Ludwig', title: 'AVL Red Zeppelin · Ludwig 26 寸底鼓 + Zildjian 镲，厚重的摇滚音色', files: {"clap":[["Samples/39-HandClap-1.flac",1,1,24824,"close"],["Samples/39-HandClap-2.flac",2,1,26439,"close"],["Samples/39-HandClap-3.flac",3,1,28126,"close"],["Samples/39-HandClap-4.flac",4,1,29259,"close"],["Samples/39-HandClap-5.flac",5,1,29987,"close"]],"xstick":[["Samples/37-Sidestick2-1.flac",1,1,20409,"close"],["Samples/37-Sidestick2-2.flac",2,1,21115,"close"],["Samples/37-Sidestick2-3.flac",3,1,21666,"close"],["Samples/37-Sidestick2-4.flac",4,1,21218,"close"],["Samples/37-Sidestick2-5.flac",5,1,22268,"close"]],"hhc":[["Samples/42-SabianRockHatClosed-1.flac",1,1,20257,"close"],["Samples/42-SabianRockHatClosed-2.flac",2,1,22807,"close"],["Samples/42-SabianRockHatClosed-3.flac",3,1,26648,"close"],["Samples/42-SabianRockHatClosed-4.flac",4,1,24735,"close"],["Samples/42-SabianRockHatClosed-5.flac",5,1,25933,"close"]],"hhp":[["Samples/44-SabianRockHatPedal-1.flac",1,1,21784,"close"],["Samples/44-SabianRockHatPedal-2.flac",2,1,22880,"close"],["Samples/44-SabianRockHatPedal-3.flac",3,1,22504,"close"],["Samples/44-SabianRockHatPedal-4.flac",4,1,22698,"close"],["Samples/44-SabianRockHatPedal-5.flac",5,1,23026,"close"]],"hho":[["Samples/46-SabianRockHatSemiOpen-1.flac",1,1,32131,"close"],["Samples/46-SabianRockHatSemiOpen-2.flac",2,1,37521,"close"],["Samples/46-SabianRockHatSemiOpen-3.flac",3,1,41235,"close"],["Samples/46-SabianRockHatSemiOpen-4.flac",4,1,44362,"close"],["Samples/46-SabianRockHatSemiOpen-5.flac",5,1,44870,"close"]],"splash":[["Samples/55-ZildjianA10Splash-1.flac",1,1,105332,"close"],["Samples/55-ZildjianA10Splash-2.flac",2,1,111441,"close"],["Samples/55-ZildjianA10Splash-3.flac",3,1,119200,"close"],["Samples/55-ZildjianA10Splash-4.flac",4,1,118766,"close"],["Samples/55-ZildjianA10Splash-5.flac",5,1,120893,"close"]],"tamb":[["Samples/54-Tambourine-1.flac",1,1,29661,"close"],["Samples/54-Tambourine-2.flac",2,1,31342,"close"],["Samples/54-Tambourine-3.flac",3,1,32790,"close"],["Samples/54-Tambourine-4.flac",4,1,33825,"close"],["Samples/54-Tambourine-5.flac",5,1,33286,"close"]],"cowbell":[["Samples/56-Cowbell-1.flac",1,1,31301,"close"],["Samples/56-Cowbell-2.flac",2,1,33922,"close"],["Samples/56-Cowbell-3.flac",3,1,33898,"close"],["Samples/56-Cowbell-4.flac",4,1,34162,"close"],["Samples/56-Cowbell-5.flac",5,1,36840,"close"]],"shaker":[["Samples/64-Maraca-1.flac",1,1,16055,"close"],["Samples/64-Maraca-2.flac",2,1,16536,"close"],["Samples/64-Maraca-3.flac",3,1,16977,"close"],["Samples/64-Maraca-4.flac",4,1,17464,"close"],["Samples/64-Maraca-5.flac",5,1,17751,"close"]],"kick":[["Samples/36-Ludwig26Kick-1.flac",1,1,50011,"close"],["Samples/36-Ludwig26Kick-2.flac",2,1,52943,"close"],["Samples/36-Ludwig26Kick-3.flac",3,1,50129,"close"],["Samples/36-Ludwig26Kick-4.flac",4,1,45421,"close"],["Samples/36-Ludwig26Kick-5.flac",5,1,48913,"close"]],"snare":[["Samples/38-PorkpieSnare-1.flac",1,1,34930,"close"],["Samples/38-PorkpieSnare-2.flac",2,1,42606,"close"],["Samples/38-PorkpieSnare-3.flac",3,1,42246,"close"],["Samples/38-PorkpieSnare-4.flac",4,1,42437,"close"],["Samples/38-PorkpieSnare-5.flac",5,1,39722,"close"]],"rimshot":[["Samples/40-PorkpieSnareEdge-1.flac",1,1,41400,"close"],["Samples/40-PorkpieSnareEdge-2.flac",2,1,47409,"close"],["Samples/40-PorkpieSnareEdge-3.flac",3,1,45356,"close"],["Samples/40-PorkpieSnareEdge-4.flac",4,1,48390,"close"],["Samples/40-PorkpieSnareEdge-5.flac",5,1,55615,"close"]],"ltom":[["Samples/43-Ludwig18FloorTom-1.flac",1,1,41400,"close"],["Samples/43-Ludwig18FloorTom-2.flac",2,1,39577,"close"],["Samples/43-Ludwig18FloorTom-3.flac",3,1,46884,"close"],["Samples/43-Ludwig18FloorTom-4.flac",4,1,49340,"close"],["Samples/43-Ludwig18FloorTom-5.flac",5,1,47468,"close"]],"mtom":[["Samples/41-Ludwig16FloorTom-1.flac",1,1,59023,"close"],["Samples/41-Ludwig16FloorTom-2.flac",2,1,57121,"close"],["Samples/41-Ludwig16FloorTom-3.flac",3,1,58878,"close"],["Samples/41-Ludwig16FloorTom-4.flac",4,1,61276,"close"],["Samples/41-Ludwig16FloorTom-5.flac",5,1,64558,"close"]],"htom":[["Samples/45-Ludwig14Tom-1.flac",1,1,35421,"close"],["Samples/45-Ludwig14Tom-2.flac",2,1,39842,"close"],["Samples/45-Ludwig14Tom-3.flac",3,1,39584,"close"],["Samples/45-Ludwig14Tom-4.flac",4,1,39328,"close"],["Samples/45-Ludwig14Tom-5.flac",5,1,41213,"close"]],"crash":[["Samples/49-ZildjianA20Crash-1.flac",1,1,202702,"close"],["Samples/49-ZildjianA20Crash-2.flac",2,1,237282,"close"],["Samples/49-ZildjianA20Crash-3.flac",3,1,259363,"close"],["Samples/49-ZildjianA20Crash-4.flac",4,1,249097,"close"],["Samples/49-ZildjianA20Crash-5.flac",5,1,248117,"close"]],"crash2":[["Samples/57-ZildjianK17Crash-1.flac",1,1,125889,"close"],["Samples/57-ZildjianK17Crash-2.flac",2,1,149683,"close"],["Samples/57-ZildjianK17Crash-3.flac",3,1,155946,"close"],["Samples/57-ZildjianK17Crash-4.flac",4,1,156011,"close"],["Samples/57-ZildjianK17Crash-5.flac",5,1,170671,"close"]],"ride":[["Samples/51-ZildjianA24Ride-1.flac",1,1,128708,"close"],["Samples/51-ZildjianA24Ride-2.flac",2,1,173700,"close"],["Samples/51-ZildjianA24Ride-3.flac",3,1,194850,"close"],["Samples/51-ZildjianA24Ride-4.flac",4,1,165570,"close"],["Samples/51-ZildjianA24Ride-5.flac",5,1,200364,"close"]],"bell":[["Samples/53-ZildjianA24RideBell-1.flac",1,1,93986,"close"],["Samples/53-ZildjianA24RideBell-2.flac",2,1,97395,"close"],["Samples/53-ZildjianA24RideBell-3.flac",3,1,96603,"close"],["Samples/53-ZildjianA24RideBell-4.flac",4,1,128889,"close"],["Samples/53-ZildjianA24RideBell-5.flac",5,1,152613,"close"]]}, map: AVL_MAP, level: AVL_LEVEL, pan: AVL_PAN },
    vd: { lib: 'vd', label: '爵士 · 房间', title: 'Virtuosity Drums · 中距离房间话筒，空间感强、混响多', files: Object.fromEntries(Object.entries(VD_KIT).map(([k, v]) => [k, v.map(x => x.concat(['mid']))])), map: VD_MAP, level: VD_LEVEL }
  };
  const kitSize = src => Object.values(DRUM_KITS[src].files).reduce((a, v) => a + v.reduce((b, f) => b + f[3], 0), 0);

  // 已核实：VSCO 文件名中的音高经频谱测量后统一换算为实际发声音高（MIDI 编号）
  const VSCO = {"strings":[["Strings/Cello Section/susvib/susvib_C1_v3_1.wav",36,3335948],["Strings/Cello Section/susvib/susvib_E1_v3_1.wav",40,3080426],["Strings/Cello Section/susvib/susvib_G1_v3_1.wav",43,3370496],["Strings/Cello Section/susvib/susvib_B1_v3_1.wav",47,3372962],["Strings/Cello Section/susvib/susvib_D2_v3_1.wav",50,3291368],["Strings/Cello Section/susvib/susvib_F2_v3_1.wav",53,3062696],["Strings/Violin Section/susVib/VlnEns_susVib_G2_v2.wav",55,2681324],["Strings/Violin Section/susVib/VlnEns_susVib_A2_v2.wav",57,2231504],["Strings/Violin Section/susVib/VlnEns_susVib_B2_v2.wav",59,2373380],["Strings/Violin Section/susVib/VlnEns_susVib_D3_v2.wav",62,2457908],["Strings/Violin Section/susVib/VlnEns_susVib_F#3_v2.wav",66,1720800],["Strings/Violin Section/susVib/VlnEns_susVib_A3_v2.wav",69,1671704],["Strings/Violin Section/susVib/VlnEns_susVib_C4_v2.wav",72,2017512],["Strings/Violin Section/susVib/VlnEns_susVib_E4_v2.wav",76,1702620],["Strings/Violin Section/susVib/VlnEns_susVib_G4_v2.wav",79,2150136],["Strings/Violin Section/susVib/VlnEns_susVib_B4_v2.wav",83,1923744],["Strings/Violin Section/susVib/VlnEns_susVib_D5_v2.wav",86,1976276]],"violin":[["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G3_f.wav",55,2936890],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A3_f.wav",57,2864482],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C4_f.wav",60,2334170],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E4_f.wav",64,2416566],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G4_f.wav",67,2366050],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A4_f.wav",69,2488526],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C5_f.wav",72,2497990],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E5_f.wav",76,2365174],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G5_f.wav",79,2222106],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A5_f.wav",81,1986834],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C6_f.wav",84,2162774],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_E6_f.wav",88,2363554],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_G6_f.wav",91,2164026],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A6_f.wav",93,2052254],["Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C7_f.wav",96,2176486]],"cello":[["Strings/Cello Section/susvib/susvib_C1_v3_1.wav",36,3335948],["Strings/Cello Section/susvib/susvib_E1_v3_1.wav",40,3080426],["Strings/Cello Section/susvib/susvib_G1_v3_1.wav",43,3370496],["Strings/Cello Section/susvib/susvib_B1_v3_1.wav",47,3372962],["Strings/Cello Section/susvib/susvib_D2_v3_1.wav",50,3291368],["Strings/Cello Section/susvib/susvib_F2_v3_1.wav",53,3062696],["Strings/Cello Section/susvib/susvib_A2_v3_1.wav",57,3082676],["Strings/Cello Section/susvib/susvib_C3_v3_1.wav",60,3019394],["Strings/Cello Section/susvib/susvib_E3_v3_1.wav",64,3278270],["Strings/Cello Section/susvib/susvib_G3_v3_1.wav",67,3335768],["Strings/Cello Section/susvib/susvib_B3_v3_1.wav",71,2865086],["Strings/Cello Section/susvib/susvib_D4_v3_1.wav",74,2801210],["Strings/Cello Section/susvib/susvib_F4_v3_1.wav",77,2726342]],"harp":[["Strings/Harp/KSHarp_E1_f.wav",28,4001190],["Strings/Harp/KSHarp_G1_mp.wav",31,1189890],["Strings/Harp/KSHarp_B1_mf.wav",35,2284022],["Strings/Harp/KSHarp_D2_mf.wav",38,1741118],["Strings/Harp/KSHarp_F2_mf.wav",41,3086590],["Strings/Harp/KSHarp_A2_mf.wav",45,2007670],["Strings/Harp/KSHarp_C3_mf.wav",48,1586172],["Strings/Harp/KSHarp_E3_mf.wav",52,2461138],["Strings/Harp/KSHarp_G3_mf.wav",55,1806874],["Strings/Harp/KSHarp_B3_mf.wav",59,1981130],["Strings/Harp/KSHarp_D4_mf.wav",62,1921690],["Strings/Harp/KSHarp_F4_mf.wav",65,1913498],["Strings/Harp/KSHarp_A4_mf.wav",69,2143618],["Strings/Harp/KSHarp_C5_mf.wav",72,1237142],["Strings/Harp/KSHarp_E5_mf.wav",76,1171586],["Strings/Harp/KSHarp_G5_mf.wav",79,1049778],["Strings/Harp/KSHarp_B5_mf.wav",83,779058],["Strings/Harp/KSHarp_D6_mf.wav",86,687750],["Strings/Harp/KSHarp_F6_mf.wav",89,413126],["Strings/Harp/KSHarp_A6_mf.wav",93,636870],["Strings/Harp/KSHarp_B6_mf.wav",95,483966],["Strings/Harp/KSHarp_D7_f.wav",98,396134],["Strings/Harp/KSHarp_F7_f.wav",101,332482]],"flute":[["Woodwinds/Flute/susvib/LDFlute_susvib_C3_v1_1.wav",60,2088144],["Woodwinds/Flute/susvib/LDFlute_susvib_E3_v1_1.wav",64,2802054],["Woodwinds/Flute/susvib/LDFlute_susvib_A3_v1_1.wav",69,2117124],["Woodwinds/Flute/susvib/LDFlute_susvib_C4_v1_1.wav",72,2009832],["Woodwinds/Flute/susvib/LDFlute_susvib_E4_v1_1.wav",76,2144718],["Woodwinds/Flute/susvib/LDFlute_susvib_A4_v1_1.wav",81,1942296],["Woodwinds/Flute/susvib/LDFlute_susvib_C5_v1_1.wav",84,1930938],["Woodwinds/Flute/susvib/LDFlute_susvib_E5_v1_1.wav",88,1586118],["Woodwinds/Flute/susvib/LDFlute_susvib_A5_v1_1.wav",93,1457676],["Woodwinds/Flute/susvib/LDFlute_susvib_C6_v1_1.wav",96,1260120]],"clarinet":[["Woodwinds/Clarinet/susLong/DCClar_susLong_D2_v2_rr1_sum.wav",50,1689164],["Woodwinds/Clarinet/susLong/DCClar_susLong_F2_v2_rr1_sum.wav",53,1835164],["Woodwinds/Clarinet/susLong/DCClar_susLong_A#2_v2_rr1_sum.wav",58,1909388],["Woodwinds/Clarinet/susLong/DCClar_susLong_D3_v2_rr1_sum.wav",62,1876188],["Woodwinds/Clarinet/susLong/DCClar_susLong_F3_v2_rr1_sum.wav",65,2069572],["Woodwinds/Clarinet/susLong/DCClar_susLong_A#3_v2_rr1_sum.wav",70,1791140],["Woodwinds/Clarinet/susLong/DCClar_susLong_D4_v2_rr1_sum.wav",74,2047596],["Woodwinds/Clarinet/susLong/DCClar_susLong_F4_v2_rr1_sum.wav",77,2142808],["Woodwinds/Clarinet/susLong/DCClar_susLong_A#4_v2_rr1_sum.wav",82,1823220],["Woodwinds/Clarinet/susLong/DCClar_susLong_D5_v2_rr1_sum.wav",86,1772224],["Woodwinds/Clarinet/susLong/DCClar_susLong_F#5_v2_rr1_sum.wav",90,1252444]],"brass":[["Brass/F Horn/sus/MOHorn_sus_A0_v1_1.wav",33,947196],["Brass/F Horn/sus/MOHorn_sus_C1_v2_1.wav",36,807756],["Brass/F Horn/sus/MOHorn_sus_D#1_v2_1.wav",39,970468],["Brass/F Horn/sus/MOHorn_sus_G1_v2_1.wav",43,1300556],["Brass/F Horn/sus/MOHorn_sus_A#1_v2_1.wav",46,2740036],["Brass/F Horn/sus/MOHorn_sus_D2_v2_1.wav",50,2583372],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_F2_v3_rr1.wav",53,980856],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_A2_v3_rr1.wav",57,1041256],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_C3_v3_rr1.wav",60,1234136],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_D#3_v3_rr1.wav",63,1654796],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_G3_v3_rr1.wav",67,1638452],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_A#3_v3_rr1.wav",70,1667240],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_D4_v3_rr1.wav",74,1422408],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_F4_v3_rr1.wav",77,1269372],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_A4_v3_rr1.wav",81,1730412],["Brass/Trumpet/sus/Sum_SHTrumpet_sus_C5_v3_rr1.wav",84,1339832]],"marimba":[["Percussion/Marimba/Marimba_hit_Outrigger_F1_loud_01.wav",41,972392],["Percussion/Marimba/Marimba_hit_Outrigger_C2_loud_01.wav",48,2236004],["Percussion/Marimba/Marimba_hit_Outrigger_G2_loud_01.wav",55,1855448],["Percussion/Marimba/Marimba_hit_Outrigger_B2_loud_01.wav",59,1585778],["Percussion/Marimba/Marimba_hit_Outrigger_F3_loud_01.wav",65,1589876],["Percussion/Marimba/Marimba_hit_Outrigger_C4_loud_01.wav",72,1016564],["Percussion/Marimba/Marimba_hit_Outrigger_G4_loud_01.wav",79,800102],["Percussion/Marimba/Marimba_hit_Outrigger_B4_loud_01.wav",83,694454],["Percussion/Marimba/Marimba_hit_Outrigger_F5_loud_01.wav",89,551306],["Percussion/Marimba/Marimba_hit_Outrigger_C6_loud_01.wav",96,472142]],"celesta":[["Percussion/Glock/glock_medium_G4.wav",79,1271310],["Percussion/Glock/glock_medium_C5.wav",84,1271310],["Percussion/Glock/glock_medium_G5.wav",91,1226714],["Percussion/Glock/glock_medium_C6.wav",96,1271310],["Percussion/Glock/glock_medium_G6.wav",103,843122],["Percussion/Glock/glock_medium_C7.wav",108,492418]]};
  const FLUID_NAME = {
    piano: 'acoustic_grand_piano', epiano: 'electric_piano_1', organ: 'drawbar_organ', musicbox: 'music_box', celesta: 'glockenspiel',
    strings: 'string_ensemble_1', violin: 'violin', cello: 'cello', harp: 'orchestral_harp', guitar: 'acoustic_guitar_steel',
    eguitar: 'electric_guitar_clean', bass: 'electric_bass_finger', synthBass: 'synth_bass_1', flute: 'flute', clarinet: 'clarinet',
    sax: 'alto_sax', brass: 'brass_section', marimba: 'marimba', vibraphone: 'vibraphone', lead: 'lead_2_sawtooth', pad: 'pad_2_warm',
    choir: 'choir_aahs', guzheng: 'koto', pipa: 'shamisen', dizi: 'shakuhachi'
  };
  const APPROX = { guzheng: '日本筝 Koto 近似', pipa: '三味线 Shamisen 近似', dizi: '尺八 Shakuhachi 近似' };
  const DEFAULT_SRC = {
    piano: 'salamander', strings: 'vsco', violin: 'vsco', cello: 'vsco', harp: 'vsco', flute: 'vsco', clarinet: 'vsco',
    brass: 'vsco', marimba: 'vsco', celesta: 'vsco', guzheng: 'synth', pipa: 'synth', dizi: 'synth', drums: 'vdc'
  };
  const SUSTAIN = new Set(['strings', 'violin', 'cello', 'flute', 'clarinet', 'brass', 'sax', 'organ', 'pad', 'choir', 'lead', 'dizi']);
  const RING = { harp: 1.4, marimba: 0.9, celesta: 1.6, vibraphone: 1.4, musicbox: 1.2, guzheng: 0.8, pipa: 0.5 };
  const BRIGHT = new Set(['piano', 'epiano', 'guitar', 'eguitar', 'harp', 'guzheng', 'pipa', 'bass']);
  const LEVEL = { piano: 0.55, strings: 0.42, violin: 0.42, cello: 0.45, brass: 0.42, flute: 0.42, clarinet: 0.42, harp: 0.55, marimba: 0.55, celesta: 0.38, pad: 0.32, choir: 0.38, lead: 0.3, organ: 0.32, synthBass: 0.5, bass: 0.6 };
  const FL_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const SAL_NOTES = { 0: 'C', 3: 'Ds', 6: 'Fs', 9: 'A' };

  function sourcesFor(id) {
    const out = [{ id: 'synth', label: '合成' }];
    if (id === 'piano') out.push({ id: 'salamander', label: 'Salamander', size: 3.4e6 });
    if (VSCO[id]) out.push({ id: 'vsco', label: 'VSCO 2', size: VSCO[id].reduce((a, f) => a + f[2], 0) });
    if (FLUID_NAME[id]) out.push({ id: 'fluid', label: APPROX[id] ? 'FluidR3·近似' : 'FluidR3', size: fileList(id, 'fluid').length * 26e3, approx: APPROX[id] });
    if (id === 'drums') ['vdc', 'avlbp', 'avlrz', 'vd'].forEach(k => out.push({ id: k, label: DRUM_KITS[k].label, title: DRUM_KITS[k].title, size: kitSize(k) }));
    return out;
  }
  function fileList(id, src) {
    if (DRUM_KITS[src]) {
      if (id !== 'drums') return [];
      const K = DRUM_KITS[src], lib = LIBS[K.lib], out = [];
      Object.entries(K.files).forEach(([piece, list]) => list.forEach(([p, vl, rr, sz, mic]) => out.push({ repo: lib.repo, ref: lib.ref, path: p, piece, vl, rr, mic, size: sz, cache: K.lib + '/' + p.replace(/^Samples\//, '') })));
      return out;
    }
    const lib = LIBS[src];
    if (src === 'vsco') return (VSCO[id] || []).map(([p, m, s]) => ({ repo: lib.repo, ref: lib.ref, path: p, midi: m, size: s, cache: 'vsco/' + p }));
    if (src === 'salamander') {
      const out = [];
      for (let m = 21; m <= 108; m++) { const n = SAL_NOTES[m % 12]; if (n == null) continue; const name = n + (Math.floor(m / 12) - 1); out.push({ repo: lib.repo, ref: lib.ref, path: 'salamander/' + name + '.mp3', midi: m, size: 110e3, cache: 'salamander/piano/' + name + '.mp3' }); }
      return out;
    }
    if (src === 'fluid') {
      const inst = global.Instruments.BY_ID[id]; const name = FLUID_NAME[id];
      if (!inst || !name) return [];
      const lo = Math.max(21, inst.range[0] - 2), hi = Math.min(108, inst.range[1] + 2);
      const roots = [];
      for (let m = lo; m <= hi; m += 3) roots.push(m);
      if (roots[roots.length - 1] < hi - 1) roots.push(hi);
      return roots.map(m => { const nn = FL_NOTES[m % 12] + (Math.floor(m / 12) - 1); return { repo: lib.repo, ref: lib.ref, path: 'FluidR3_GM/' + name + '-mp3/' + nn + '.mp3', midi: m, size: 26e3, cache: 'fluid/' + name + '/' + nn + '.mp3' }; });
    }
    return [];
  }

  // ---------------------------------------------------------------- 状态
  const S = {
    enabled: true, choice: {}, mirror: 'jsdelivr', custom: '',
    sets: new Map(),       // key(id|src) -> { notes:[{midi, buffer, offset, norm, ls, le}], ready }
    loading: new Map(),    // key -> Promise
    listeners: new Set(),
    status: new Map()      // key -> { state:'idle'|'loading'|'ready'|'error', done, total, error }
  };
  const key = (id, src) => id + '|' + src;
  function configure(settings) {
    S.enabled = settings.samplesEnabled !== false;
    S.choice = Object.assign({}, settings.sampleSources || {});
    S.mirror = settings.sampleMirror || 'jsdelivr';
    S.custom = settings.sampleMirrorCustom || '';
  }
  function sourceOf(id) {
    id = global.Instruments.resolve(id);
    const avail = sourcesFor(id).map(s => s.id);
    const c = S.choice[id] ?? DEFAULT_SRC[id] ?? (FLUID_NAME[id] ? 'fluid' : 'synth');
    return avail.includes(c) ? c : 'synth';
  }
  function setStatus(k, st) { S.status.set(k, Object.assign(S.status.get(k) || {}, st)); S.listeners.forEach(fn => { try { fn(k, S.status.get(k)); } catch (_) {} }); }
  function statusOf(id, src) { return S.status.get(key(id, src || sourceOf(id))) || { state: S.sets.has(key(id, src || sourceOf(id))) ? 'ready' : 'idle' }; }

  // ---------------------------------------------------------------- 加载：下载（主进程）→ 解码 → 预处理
  let decodeCtx = null;
  function getDecodeCtx() {
    if (global.AudioEngine && global.AudioEngine.ctx) return global.AudioEngine.ctx;
    if (!decodeCtx) decodeCtx = new (global.AudioContext || global.webkitAudioContext)();
    return decodeCtx;
  }
  function prep(buf, src) {
    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
    let peak = 0;
    for (let i = 0; i < ch0.length; i++) { const a = Math.max(Math.abs(ch0[i]), Math.abs(ch1[i])); if (a > peak) peak = a; }
    peak = peak || 1;
    // 去掉开头静音（VSCO 部分文件开头有 0.1~0.25 秒空白）
    let on = 0; const thr = peak * 0.02;
    while (on < ch0.length && Math.abs(ch0[on]) < thr && Math.abs(ch1[on]) < thr) on++;
    const offset = Math.max(0, on / buf.sampleRate - 0.004);
    // 截断过长尾部，节省内存
    const maxLen = Math.min(buf.length, Math.ceil((offset + (src === 'vsco' ? 9 : DRUM_KITS[src] ? 7 : 6)) * buf.sampleRate));
    let b = buf;
    if (maxLen < buf.length) {
      b = getDecodeCtx().createBuffer(buf.numberOfChannels, maxLen, buf.sampleRate);
      for (let c = 0; c < buf.numberOfChannels; c++) b.copyToChannel(buf.getChannelData(c).subarray(0, maxLen), c);
      const fade = Math.min(maxLen, Math.floor(buf.sampleRate * 0.05));
      for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < fade; i++) d[maxLen - 1 - i] *= i / fade; }
    }
    // 循环点（用于超过采样长度的持续音），吸附到正向过零点
    const d0 = b.getChannelData(0);
    const zc = t => { let i = Math.floor(t * b.sampleRate); for (let k = 0; k < 4000 && i + 1 < d0.length; k++, i++) if (d0[i] <= 0 && d0[i + 1] > 0) return i / b.sampleRate; return t; };
    const body = b.duration - offset;
    return { buffer: b, offset, norm: 1 / peak, peak, ls: zc(offset + body * 0.45), le: zc(offset + body * 0.85) };
  }
  function load(id, src, { cachedOnly = false } = {}) {
    id = global.Instruments.resolve(id);
    src = src || sourceOf(id);
    const k = key(id, src);
    if (src === 'synth' || S.sets.has(k)) return Promise.resolve(true);
    if (S.loading.has(k)) return S.loading.get(k);
    const files = fileList(id, src);
    if (!files.length || !global.native || !global.native.samplesEnsure) return Promise.resolve(false);
    const p = (async () => {
      try {
        if (cachedOnly) {
          const st = await global.native.samplesStatus(files.map(f => f.cache));
          if (!st.every(Boolean)) return false;
        }
        setStatus(k, { state: 'loading', done: 0, total: files.length, phase: 'download', error: null });
        const res = await global.native.samplesEnsure({ key: k, files, mirror: S.mirror, custom: S.custom });
        if (!res || !res.ok) throw new Error(res && res.error ? res.error : '下载失败');
        setStatus(k, { phase: 'decode', done: 0 });
        const ctx = getDecodeCtx();
        const notes = [];
        for (let i = 0; i < files.length; i++) {
          const u8 = await global.native.samplesRead(files[i].cache);
          if (!u8) continue;
          const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
          try { const buf = await ctx.decodeAudioData(ab); notes.push(Object.assign({ midi: files[i].midi, piece: files[i].piece, vl: files[i].vl, rr: files[i].rr, mic: files[i].mic }, prep(buf, src))); } catch (e) { console.warn('解码失败', files[i].path, e); }
          if (i % 2 === 0) setStatus(k, { done: i + 1 });
        }
        if (notes.length < Math.max(2, files.length * 0.6)) throw new Error('可用采样不足（' + notes.length + '/' + files.length + '）');
        if (DRUM_KITS[src]) {
          S.sets.set(k, { kit: buildKit(src, notes), rr: {}, src });
        } else {
          notes.sort((a, b) => a.midi - b.midi);
          // 同一乐器内统一响度（以中位数为准，保留音区之间的自然差异的一半）
          const ns = notes.map(n => n.norm).sort((a, b) => a - b); const med = ns[Math.floor(ns.length / 2)];
          notes.forEach(n => { n.norm = Math.sqrt(n.norm * med); });
          S.sets.set(k, { notes });
        }
        setStatus(k, { state: 'ready', done: files.length });
        return true;
      } catch (e) {
        setStatus(k, { state: 'error', error: String(e.message || e) });
        return false;
      } finally { S.loading.delete(k); }
    })();
    S.loading.set(k, p);
    return p;
  }
  /** 准备一组乐器；返回 { failed:[...] } */
  async function prepare(ids, opts = {}) {
    if (!S.enabled) return { failed: [] };
    const uniq = [...new Set(ids.map(i => global.Instruments.resolve(i)))].filter(id => sourceOf(id) !== 'synth' && !S.sets.has(key(id, sourceOf(id))));
    const failed = [];
    for (const id of uniq) { const ok = await load(id, sourceOf(id), opts); if (!ok && !opts.cachedOnly) failed.push(id); }
    return { failed };
  }
  function pending(ids) {
    if (!S.enabled) return [];
    return [...new Set(ids.map(i => global.Instruments.resolve(i)))].filter(id => sourceOf(id) !== 'synth' && !S.sets.has(key(id, sourceOf(id))));
  }

  // ---------------------------------------------------------------- 播放
  function play(ctx, out, id, midi, t, dur, vel) {
    if (!S.enabled) return null;
    const src = sourceOf(id);
    if (src === 'synth') return null;
    const set = S.sets.get(key(id, src));
    if (!set || !set.notes.length) return null;
    let best = set.notes[0], bd = 1e9;
    for (const n of set.notes) { const d = Math.abs(n.midi - midi) + (n.midi < midi ? 0.01 : 0); if (d < bd) { bd = d; best = n; } }
    const rate = Math.pow(2, (midi - best.midi) / 12);
    const v = Math.max(0.05, Math.min(1, vel));
    const sustain = SUSTAIN.has(id);
    const rel = RING[id] ?? (sustain ? 0.28 : id === 'piano' ? 0.35 : 0.22);
    const amp = best.norm * (LEVEL[id] ?? 0.45) * (0.18 + 0.82 * Math.pow(v, 1.5));
    const srcNode = ctx.createBufferSource();
    srcNode.buffer = best.buffer;
    srcNode.playbackRate.setValueAtTime(rate, t);
    const avail = (best.buffer.duration - best.offset) / rate;
    if (sustain && dur + rel > avail * 0.92 && best.le > best.ls + 0.2) { srcNode.loop = true; srcNode.loopStart = best.ls; srcNode.loopEnd = best.le; }
    const g = ctx.createGain();
    const atk = sustain ? 0.03 : 0.002;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + atk);
    const offAt = t + Math.max(dur, atk + 0.01);
    g.gain.setValueAtTime(amp, offAt);
    g.gain.setTargetAtTime(0, offAt, rel / 4);
    let node = srcNode;
    if (BRIGHT.has(id)) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5;
      f.frequency.value = Math.min(18000, 700 * Math.pow(2, v * 4.6));
      srcNode.connect(f); node = f;
    }
    node.connect(g); g.connect(out);
    const end = srcNode.loop ? offAt + rel * 1.6 + 0.05 : Math.min(t + avail, offAt + rel * 1.6 + 0.05);
    srcNode.start(t, best.offset);
    srcNode.stop(Math.max(t + 0.02, end));
    return end;
  }

  // ---------------------------------------------------------------- 原声鼓组：整理与播放
  /** 把解码后的采样整理成 鼓件 → 力度层 → 轮换 → 多话筒 的结构 */
  function buildKit(src, notes) {
    const K = DRUM_KITS[src], pieces = {};
    notes.forEach(n => { const P = (pieces[n.piece] = pieces[n.piece] || {}); const L = (P[n.vl] = P[n.vl] || {}); (L[n.rr] = L[n.rr] || []).push(n); });
    const kit = {};
    Object.entries(pieces).forEach(([piece, P]) => {
      const layers = Object.keys(P).map(Number).sort((a, b) => a - b).map(vl => Object.keys(P[vl]).map(Number).sort((a, b) => a - b).map(rr => {
        const mics = P[vl][rr];
        const pks = mics.map(m => m.peak || 0), mx = Math.max(...pks);
        return {
          bufs: mics.map(m => m.buffer),
          offset: Math.min(...mics.map(m => m.offset)),            // 多话筒必须用同一个起点，否则相位错开、声音发空
          peak: mx + 0.5 * (pks.reduce((a, b) => a + b, 0) - mx),
          dur: Math.max(...mics.map(m => m.buffer.duration))
        };
      }));
      const top = Math.max(...layers.flat().map(h => h.peak)) || 1;
      const g = (K.level[piece] ?? 0.5) / top;
      layers.forEach(L => L.forEach(h => { h.norm = g; }));
      kit[piece] = layers;
    });
    return kit;
  }
  const openHats = new WeakMap();
  function playDrum(ctx, out, id, midi, t, vel) {
    if (!S.enabled || id !== 'drums') return null;
    const src = sourceOf(id), K = DRUM_KITS[src];
    if (!K) return null;
    const set = S.sets.get(key(id, src));
    const m = K.map[midi];
    if (!set || !m || !set.kit[m[0]]) return null;
    const [piece, rate] = m;
    const layers = set.kit[piece];
    const v = Math.max(0.03, Math.min(1, vel));
    const li = Math.min(layers.length - 1, Math.floor(Math.pow(v, 0.9) * layers.length));
    const layer = layers[li];
    const rk = piece + li;
    const idx = (set.rr[rk] = ((set.rr[rk] ?? -1) + 1) % layer.length);
    const hit = layer[idx];
    // 踩镲：闭镲 / 踩镲落下时让正在响的开镲停止
    let hats = openHats.get(ctx);
    if (!hats) { hats = []; openHats.set(ctx, hats); }
    if (piece === 'hhc' || piece === 'hhp') {
      hats.forEach(h => { if (h.t < t && h.end > t) { try { h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(h.amp, t); h.g.gain.setTargetAtTime(0, t, 0.018); h.srcs.forEach(x => x.stop(t + 0.12)); } catch (_) {} h.end = t; } });
    }
    const g = ctx.createGain();
    const amp = hit.norm * (0.7 + 0.3 * v);
    g.gain.setValueAtTime(amp, t);
    const pan = K.pan && K.pan[piece];
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); }
    else g.connect(out);
    const end = t + (hit.dur - hit.offset) / rate;
    const srcs = hit.bufs.map(b => {
      const sn = ctx.createBufferSource();
      sn.buffer = b;
      sn.playbackRate.setValueAtTime(rate, t);
      sn.connect(g);
      sn.start(t, hit.offset);
      sn.stop(end + 0.01);
      return sn;
    });
    if (piece === 'hho') { hats.push({ srcs, g, t, end, amp }); if (hats.length > 24) hats.splice(0, hats.length - 24); }
    return end;
  }

  function sizeLabel(b) { return b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'; }
  function defaultTotal() {
    let s = 0;
    global.Instruments.LIST.forEach(i => { const src = sourceOf(i.id); const o = sourcesFor(i.id).find(x => x.id === src); if (o && o.size) s += o.size; });
    return s;
  }
  function unload(id, src) { S.sets.delete(key(id, src)); S.status.delete(key(id, src)); }
  function clearAll() { S.sets.clear(); S.status.clear(); S.listeners.forEach(fn => fn('*', null)); }

  if (global.native && global.native.onSamplesProgress) {
    global.native.onSamplesProgress((k, done, total) => { const st = S.status.get(k); if (st && st.phase === 'download') setStatus(k, { done, total }); });
  }

  global.Samples = {
    LIBS, VSCO, VD_KIT, VD_MAP, DRUM_KITS, buildKit, FLUID_NAME, DEFAULT_SRC, configure, sourceOf, sourcesFor, fileList, load, prepare, pending, play, playDrum, statusOf,
    onStatus: fn => { S.listeners.add(fn); return () => S.listeners.delete(fn); }, sizeLabel, defaultTotal, unload, clearAll,
    isReady: id => S.sets.has(key(global.Instruments.resolve(id), sourceOf(id))),
    get enabled() { return S.enabled; }, state: S
  };
})(window);
