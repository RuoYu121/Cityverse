import type {Point} from '../network';

export const TRACE_WIDTH = 1024;
export const TRACE_HEIGHT = 701;
export const TRACE_SCALE = 0.56;

export const pxToWorld = (px: number, py: number): Point => ({
  x: Math.round((px - TRACE_WIDTH / 2) * TRACE_SCALE * 10) / 10,
  z: Math.round((py - TRACE_HEIGHT / 2) * TRACE_SCALE * 10) / 10,
});

export type TracedNode = {
  key: string;
  px: number;
  py: number;
  name: string;
};

// Roundabout center at (108, 206), radius 42px (world radius ~23.5m)
const RB_CX = 108;
const RB_CY = 206;
const RB_R = 42;
const rbPt = (deg: number): [number, number] => [
  Math.round(RB_CX + Math.cos((deg * Math.PI) / 180) * RB_R),
  Math.round(RB_CY + Math.sin((deg * Math.PI) / 180) * RB_R),
];

export const TRACED_NODES: TracedNode[] = [
  // Far-west column (Guangzhou Ave East side, x ~ 16)
  {key: 'w_top', px: 16, py: 42, name: '越秀星汇西'},
  {key: 'w_nt_n', px: 16, py: 132, name: '南天北路西'},
  {key: 'w_nt_w', px: 16, py: 198, name: '南天广场西'},
  {key: 'w_nt_s', px: 16, py: 248, name: '南天南口'},
  {key: 'w_hc', px: 16, py: 285, name: '花城大道广州大道口'},
  {key: 'w_mm', px: 16, py: 404, name: '名门大厦'},
  {key: 'w_yy', px: 16, py: 496, name: '远洋明珠大厦'},
  {key: 'w_bl', px: 16, py: 610, name: '保利香槟西'},
  {key: 'w_s', px: 16, py: 682, name: '兴业南路西'},

  // NW Corridor & 6-node Traffic Roundabout (around 108, 206)
  {key: 'xy_top', px: 106, py: 40, name: '越秀·星汇云锦'},
  {key: 'rb_top_n', px: 108, py: 120, name: '礼顿环岛北口'},
  {key: 'rb_n', px: rbPt(-90)[0], py: rbPt(-90)[1], name: '南天环岛北'},
  {key: 'rb_ne', px: rbPt(-30)[0], py: rbPt(-30)[1], name: '礼顿环岛东'},
  {key: 'rb_se', px: rbPt(30)[0], py: rbPt(30)[1], name: '慢云环岛东南'},
  {key: 'rb_s', px: rbPt(90)[0], py: rbPt(90)[1], name: '南天环岛南'},
  {key: 'rb_sw', px: rbPt(150)[0], py: rbPt(150)[1], name: '南天环岛西南'},
  {key: 'rb_nw', px: rbPt(210)[0], py: rbPt(210)[1], name: '南天环岛西北'},
  {key: 'hc_rb', px: 108, py: 294, name: '慢云花城口'},
  {key: 'jt_w', px: 138, py: 410, name: '建滔广场'},
  {key: 'xy_bk', px: 134, py: 502, name: '兴业银行'},
  {key: 'bl_c', px: 132, py: 610, name: '保利香槟花园'},
  {key: 'bl_s', px: 130, py: 682, name: '保利香槟南'},

  // Huasui Rd (slanted vertical avenue x ~ 206..244)
  {key: 'hs_0', px: 244, py: 34, name: '礼顿北广场'},
  {key: 'hs_1', px: 240, py: 112, name: '礼顿阳光北'},
  {key: 'hs_2', px: 236, py: 174, name: '礼顿阳光大厦'},
  {key: 'my_mid', px: 186, py: 254, name: '慢云·港润双城公寓'},
  {key: 'hs_hc', px: 228, py: 306, name: '华穗花城路口'},
  {key: 'hs_4', px: 222, py: 418, name: '农行信贷按揭中心'},
  {key: 'hs_5', px: 216, py: 504, name: '华利华穗路口'},
  {key: 'hs_6', px: 212, py: 598, name: '华穗南广场'},
  {key: 'hs_7', px: 206, py: 682, name: '华穗临江口'},

  // Mid-West Enclave (Tianhe High School, Jiayu, Guangzhou Customs, Nanyue, Xingchen)
  {key: 'th_n', px: 368, py: 30, name: '天河中学北'},
  {key: 'jy_1', px: 354, py: 174, name: '天河中学(珠江新区)'},
  {key: 'jy_m', px: 350, py: 246, name: '嘉裕·君玥公馆'},
  {key: 'jy_hc', px: 346, py: 319, name: '广州海关花城口'},
  {key: 'ny_4', px: 378, py: 406, name: '南岳大厦'},
  {key: 'xc_5', px: 380, py: 504, name: '星辰大厦'},
  {key: 'hj_w6', px: 356, py: 590, name: '华成嘉苑'},
  {key: 'hj_w7', px: 352, py: 682, name: '合景西临江'},

  // Huaxia Rd Central Spine (Metro Line 3, slanted x ~ 486..498)
  {key: 'hx_0', px: 498, py: 26, name: '华夏北路口'},
  {key: 'hx_1', px: 496, py: 112, name: '华夏高新口'},
  {key: 'hx_2', px: 494, py: 174, name: '中华人民共和国广州海关'},
  {key: 'hx_3', px: 492, py: 254, name: '华夏海明口'},
  {key: 'hx_hc', px: 490, py: 333, name: '珠江新城站(地铁)'},
  {key: 'hx_4', px: 490, py: 418, name: '富力盈凯广场'},
  {key: 'hx_5', px: 488, py: 504, name: '华利华夏路口'},
  {key: 'hx_6', px: 488, py: 596, name: '富力中心'},
  {key: 'hx_7', px: 486, py: 682, name: '合景国际金融广场'},

  // Mid-East Spine (Guangdong Telecom, GT Spring, Friendship Store, IFC West, Children's Palace)
  {key: 'me_0', px: 604, py: 24, name: '富力君悦北'},
  {key: 'me_1', px: 604, py: 114, name: '广州富力君悦大酒店'},
  {key: 'me_2', px: 604, py: 184, name: '浦发信用卡中心'},
  {key: 'me_3', px: 594, py: 264, name: '高德春广场西'},
  {key: 'me_hc', px: 596, py: 343, name: '广州友谊商店北'},
  {key: 'me_4', px: 592, py: 426, name: '富力盈凯东'},
  {key: 'me_5', px: 590, py: 504, name: '广州友谊商店'},
  {key: 'me_6', px: 598, py: 596, name: '第二少年宫北'},
  {key: 'me_7', px: 600, py: 682, name: '广州市第二少年宫'},

  // Zhujiang West Rd (curving organically around Huacheng Square & IFC West Tower!)
  {key: 'zw_0', px: 722, py: 22, name: '妇儿中心西'},
  {key: 'zw_1', px: 712, py: 118, name: '广东全球通大厦'},
  {key: 'zw_2', px: 694, py: 204, name: '高德置地广场·春广场'},
  {key: 'zw_3', px: 676, py: 280, name: '春广场花城西'},
  {key: 'zw_hc', px: 692, py: 352, name: '花城大道西入口'},
  {key: 'zw_4', px: 722, py: 432, name: '西塔IFC北'},
  {key: 'zw_5', px: 734, py: 514, name: '广州国际金融中心IFC'},
  {key: 'zw_6', px: 732, py: 596, name: '花城南广场西'},
  {key: 'zw_7', px: 724, py: 680, name: '花城广场南门'},

  // Zhujiang East Rd (curving organically around Flower City Mall, GT Autumn & CTF/K11!)
  {key: 'ze_0', px: 896, py: 22, name: '妇儿中心'},
  {key: 'ze_1', px: 908, py: 130, name: '珠江投资大厦'},
  {key: 'ze_2', px: 928, py: 222, name: '高德秋广场西'},
  {key: 'ze_3', px: 936, py: 296, name: '花城汇东街'},
  {key: 'ze_hc', px: 918, py: 374, name: '花城大道APM'},
  {key: 'ze_4', px: 892, py: 444, name: '周大福金融中心北'},
  {key: 'ze_5', px: 874, py: 518, name: '广州K11购物艺术中心'},
  {key: 'ze_6', px: 878, py: 598, name: '广州图书馆西'},
  {key: 'ze_7', px: 890, py: 680, name: '广州图书馆南'},

  // Xiancun Rd Far-East Spine (x ~ 1002)
  {key: 'ee_0', px: 1002, py: 24, name: '珠江东路北'},
  {key: 'ee_1', px: 1004, py: 138, name: '高德置地秋北'},
  {key: 'ee_2', px: 1004, py: 244, name: '高德置地广场·秋广场'},
  {key: 'ee_hc', px: 1004, py: 382, name: '花城大道东'},
  {key: 'ee_4', px: 1002, py: 472, name: '万联证券'},
  {key: 'ee_5', px: 1002, py: 564, name: '摩根大通大厦'},
  {key: 'ee_7', px: 1000, py: 680, name: '广州图书馆'},
];

const keyIndex = new Map(TRACED_NODES.map((n, i) => [n.key, i]));

export const TRACED_LINKS: Array<[number, number]> = (
  [
    // Far-west column
    ['w_top', 'w_nt_n'],
    ['w_nt_n', 'w_nt_w'],
    ['w_nt_w', 'w_nt_s'],
    ['w_nt_s', 'w_hc'],
    ['w_hc', 'w_mm'],
    ['w_mm', 'w_yy'],
    ['w_yy', 'w_bl'],
    ['w_bl', 'w_s'],

    // NW 6-node roundabout loop + spoke avenues
    ['rb_n', 'rb_ne'],
    ['rb_ne', 'rb_se'],
    ['rb_se', 'rb_s'],
    ['rb_s', 'rb_sw'],
    ['rb_sw', 'rb_nw'],
    ['rb_nw', 'rb_n'],
    ['xy_top', 'rb_top_n'],
    ['rb_top_n', 'rb_n'],
    ['w_nt_w', 'rb_nw'],
    ['w_nt_s', 'rb_sw'],
    ['rb_s', 'hc_rb'],
    ['rb_se', 'my_mid'],
    ['my_mid', 'hs_hc'],
    ['rb_ne', 'hs_2'],

    // West local streets
    ['w_top', 'xy_top'],
    ['xy_top', 'hs_0'],
    ['w_nt_n', 'rb_top_n'],
    ['rb_top_n', 'hs_1'],
    ['w_hc', 'hc_rb'],
    ['hc_rb', 'hs_hc'],
    ['w_mm', 'jt_w'],
    ['jt_w', 'hs_4'],
    ['w_yy', 'xy_bk'],
    ['xy_bk', 'hs_5'],
    ['w_bl', 'bl_c'],
    ['bl_c', 'hs_6'],
    ['w_s', 'bl_s'],
    ['bl_s', 'hs_7'],
    ['jt_w', 'xy_bk'],
    ['xy_bk', 'bl_c'],
    ['bl_c', 'bl_s'],
    ['hc_rb', 'jt_w'],

    // Huasui Rd vertical
    ['hs_0', 'hs_1'],
    ['hs_1', 'hs_2'],
    ['hs_2', 'hs_hc'],
    ['hs_hc', 'hs_4'],
    ['hs_4', 'hs_5'],
    ['hs_5', 'hs_6'],
    ['hs_6', 'hs_7'],

    // Tianhe High School & Guangzhou Customs enclave
    ['hs_0', 'th_n'],
    ['th_n', 'hx_0'],
    ['hs_1', 'hx_1'],
    ['hs_2', 'jy_1'],
    ['jy_1', 'hx_2'],
    ['jy_1', 'jy_m'],
    ['jy_m', 'jy_hc'],
    ['jy_m', 'hx_3'],
    ['hs_hc', 'jy_hc'],
    ['jy_hc', 'hx_hc'],
    ['hs_4', 'ny_4'],
    ['ny_4', 'hx_4'],
    ['hs_5', 'xc_5'],
    ['xc_5', 'hx_5'],
    ['ny_4', 'xc_5'],
    ['xc_5', 'hj_w6'],
    ['hj_w6', 'hx_6'],
    ['hj_w6', 'hj_w7'],
    ['hs_7', 'hj_w7'],
    ['hj_w7', 'hx_7'],

    // Huaxia Rd vertical spine
    ['hx_0', 'hx_1'],
    ['hx_1', 'hx_2'],
    ['hx_2', 'hx_3'],
    ['hx_3', 'hx_hc'],
    ['hx_hc', 'hx_4'],
    ['hx_4', 'hx_5'],
    ['hx_5', 'hx_6'],
    ['hx_6', 'hx_7'],

    // Mid-east CBD blocks (west of Huacheng Square)
    ['hx_0', 'me_0'],
    ['me_0', 'zw_0'],
    ['hx_1', 'me_1'],
    ['me_1', 'zw_1'],
    ['hx_2', 'me_2'],
    ['me_2', 'zw_2'],
    ['hx_3', 'me_3'],
    ['me_3', 'zw_3'],
    ['hx_hc', 'me_hc'],
    ['me_hc', 'zw_hc'],
    ['hx_4', 'me_4'],
    ['me_4', 'zw_4'],
    ['hx_5', 'me_5'],
    ['me_5', 'zw_5'],
    ['hx_6', 'me_6'],
    ['me_6', 'zw_6'],
    ['hx_7', 'me_7'],
    ['me_7', 'zw_7'],
    ['me_0', 'me_1'],
    ['me_1', 'me_2'],
    ['me_2', 'me_3'],
    ['me_3', 'me_hc'],
    ['me_hc', 'me_4'],
    ['me_4', 'me_5'],
    ['me_5', 'me_6'],
    ['me_6', 'me_7'],

    // Zhujiang West Rd (curving edge along Huacheng Square)
    ['zw_0', 'zw_1'],
    ['zw_1', 'zw_2'],
    ['zw_2', 'zw_3'],
    ['zw_3', 'zw_hc'],
    ['zw_hc', 'zw_4'],
    ['zw_4', 'zw_5'],
    ['zw_5', 'zw_6'],
    ['zw_6', 'zw_7'],

    // Cross links spanning Huacheng Square at north, Jinsui, Huacheng Ave & Linjiang Ave ONLY
    ['zw_0', 'ze_0'],
    ['zw_1', 'ze_1'],
    ['zw_hc', 'ze_hc'],
    ['zw_7', 'ze_7'],

    // Zhujiang East Rd (curving eastern edge of Huacheng Square)
    ['ze_0', 'ze_1'],
    ['ze_1', 'ze_2'],
    ['ze_2', 'ze_3'],
    ['ze_3', 'ze_hc'],
    ['ze_hc', 'ze_4'],
    ['ze_4', 'ze_5'],
    ['ze_5', 'ze_6'],
    ['ze_6', 'ze_7'],

    // Far-east K11 / GT Autumn / Guangzhou Library blocks
    ['ze_0', 'ee_0'],
    ['ze_1', 'ee_1'],
    ['ze_2', 'ee_2'],
    ['ze_hc', 'ee_hc'],
    ['ze_4', 'ee_4'],
    ['ze_5', 'ee_5'],
    ['ze_7', 'ee_7'],
    ['ee_0', 'ee_1'],
    ['ee_1', 'ee_2'],
    ['ee_2', 'ee_hc'],
    ['ee_hc', 'ee_4'],
    ['ee_4', 'ee_5'],
    ['ee_5', 'ee_7'],
  ] as Array<[string, string]>
).map(([a, b]) => [keyIndex.get(a)!, keyIndex.get(b)!]);

// Primary Arterials for dual-color SVG & 3D boulevard dividers
export const HUAXIA_SPINE_KEYS = [
  'hx_0',
  'hx_1',
  'hx_2',
  'hx_3',
  'hx_hc',
  'hx_4',
  'hx_5',
  'hx_6',
  'hx_7',
];
export const HUACHENG_AVE_KEYS = ['w_hc', 'hc_rb', 'hs_hc', 'jy_hc', 'hx_hc', 'me_hc', 'zw_hc', 'ze_hc', 'ee_hc'];

// Iconic sculpted non-rectangular Huacheng Square green lawn islands (in 1024x701 px space)
// Matching the criss-crossed geometric trapezoid gardens & southern diamond star plaza of the reference map!
export const TRACED_PARK_LAWNS_PX: Array<Array<[number, number]>> = [
  // North-of-Jinsui pocket (妇儿中心 south garden)
  [
    [736, 38],
    [880, 38],
    [888, 106],
    [728, 102],
  ],
  // Huacheng North (花城汇) — 4 geometric lawns sliced by diagonal promenades around the central axis
  [
    [724, 142],
    [800, 144],
    [784, 212],
    [714, 200],
  ],
  [
    [820, 144],
    [892, 146],
    [906, 216],
    [834, 214],
  ],
  [
    [708, 218],
    [780, 224],
    [762, 330],
    [708, 328],
  ],
  [
    [836, 224],
    [908, 228],
    [910, 304],
    [852, 344],
    [822, 338],
  ],
  // Huacheng South (中轴广场景观) — iconic bowtie & southern diagonal star garden
  [
    [724, 378],
    [788, 384],
    [796, 466],
    [746, 462],
  ],
  [
    [822, 388],
    [888, 396],
    [868, 468],
    [822, 466],
  ],
  [
    [752, 488],
    [854, 492],
    [854, 578],
    [752, 576],
  ],
  // Southern geometric diamond & twin flanking trapezoids (Library / Children's Palace axis)
  [
    [776, 594],
    [840, 596],
    [858, 660],
    [754, 658],
  ],
  // Tianhe High School green sports pitch (strictly inside north school parcel above py=112 road)
  [
    [260, 46],
    [478, 42],
    [478, 96],
    [258, 98],
  ],
];

// Central NW Roundabout green landscape island
export const ROUNDABOUT_ISLAND_PX = {cx: RB_CX, cy: RB_CY, r: 23};

// Geometric reflecting water basins along Huacheng Axis (in 1024x701 px space)
export const TRACED_POOLS_PX: Array<Array<[number, number]>> = [
  // North sunken plaza water basin
  [
    [788, 152],
    [826, 154],
    [828, 208],
    [788, 206],
  ],
  // Mid Huacheng Mall reflecting pool
  [
    [786, 232],
    [828, 236],
    [818, 328],
    [776, 324],
  ],
  // Grand IFC–K11 central reflecting pool
  [
    [792, 392],
    [822, 396],
    [822, 466],
    [794, 464],
  ],
  // South Plaza geometric basin
  [
    [776, 514],
    [838, 516],
    [836, 562],
    [774, 560],
  ],
];

// Signature lavender commercial plaza podium outlines in SVG (1024x701 px space)
export const TRACED_MALL_ZONES_PX: Array<{name: string; points: Array<[number, number]>}> = [
  {
    name: '高德置地广场·春广场',
    points: [
      [564, 198],
      [682, 206],
      [664, 286],
      [554, 276],
    ],
  },
  {
    name: '高德置地广场·秋广场',
    points: [
      [940, 224],
      [996, 228],
      [996, 366],
      [930, 362],
    ],
  },
  {
    name: '广州K11购物艺术中心',
    points: [
      [888, 456],
      [994, 462],
      [994, 576],
      [882, 570],
    ],
  },
  {
    name: '广州国际金融中心IFC',
    points: [
      [604, 498],
      [718, 504],
      [716, 584],
      [602, 578],
    ],
  },
  {
    name: '中华人民共和国广州海关',
    points: [
      [362, 186],
      [482, 186],
      [478, 314],
      [358, 308],
    ],
  },
];

// Landmark labels for vector SVG comparison (x, y in 1024x701 px space)
export const TRACED_SVG_LABELS: Array<{text: string; px: number; py: number; size?: number; color?: string; bold?: boolean}> = [
  {text: '越秀·星汇云锦', px: 68, py: 32},
  {text: '礼顿阳光大厦', px: 174, py: 152},
  {text: '南天广场', px: 52, py: 184},
  {text: '慢云·港润双城', px: 162, py: 244},
  {text: '广州市天河中学', px: 366, py: 98, size: 12, color: '#2b6a48', bold: true},
  {text: '嘉裕·君玥公馆', px: 292, py: 214},
  {text: '中华人民共和国', px: 422, py: 236, size: 11, color: '#a83333', bold: true},
  {text: '广州海关', px: 422, py: 252, size: 12, color: '#a83333', bold: true},
  {text: '富力君悦大酒店', px: 660, py: 62},
  {text: '广东全球通大厦', px: 552, py: 138},
  {text: '高德置地广场', px: 622, py: 236, size: 12, color: '#7a488c', bold: true},
  {text: '· 春广场', px: 622, py: 252, size: 11, color: '#7a488c'},
  {text: '妇儿中心', px: 822, py: 38, color: '#a83333'},
  {text: '珠江投资大厦', px: 944, py: 82},
  {text: '花城汇购物中心', px: 808, py: 186, size: 12, color: '#276a45', bold: true},
  {text: '高德置地广场·秋广场', px: 960, py: 292, size: 11, color: '#7a488c', bold: true},
  {text: '万联证券', px: 952, py: 344},
  {text: '花城大道', px: 82, py: 292, size: 12, color: '#8f3045', bold: true},
  {text: '珠江新城 (地铁3/5号线)', px: 492, py: 320, size: 12, color: '#1b5599', bold: true},
  {text: '花城大道 (APM)', px: 832, py: 356, size: 11, color: '#a83333', bold: true},
  {text: '名门大厦', px: 46, py: 372},
  {text: '建滔广场', px: 102, py: 410},
  {text: '农行信贷中心', px: 180, py: 400},
  {text: '南岳大厦', px: 348, py: 392},
  {text: '富力盈凯广场', px: 536, py: 446},
  {text: '广州友谊商店', px: 646, py: 486},
  {text: '远洋明珠大厦', px: 46, py: 518},
  {text: '星辰大厦', px: 288, py: 466},
  {text: '华利路', px: 382, py: 516, size: 11, color: '#455464', bold: true},
  {text: '广州国际金融中心 (西塔IFC)', px: 660, py: 544, size: 11, color: '#244b6e', bold: true},
  {text: '广州K11购物艺术中心 (东塔CTF)', px: 938, py: 520, size: 11, color: '#7a488c', bold: true},
  {text: '保利香槟花园', px: 132, py: 618},
  {text: '富力中心', px: 542, py: 576, bold: true},
  {text: '合景国际金融广场', px: 548, py: 656},
  {text: '广州市第二少年宫', px: 664, py: 648},
  {text: '广州图书馆', px: 944, py: 644, size: 12, color: '#244b6e', bold: true},
  {text: '华穗路', px: 222, py: 462, size: 11, color: '#455464'},
  {text: '华夏路', px: 492, py: 462, size: 11, color: '#9c6c18', bold: true},
  {text: '珠江东路', px: 916, py: 186, size: 11, color: '#455464'},
];
