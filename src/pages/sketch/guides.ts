// Croquis templates, nine heads tall, drawn for this app. Coordinates are for a 1200 x 1600 sheet with the figure centred on x = 0.
export type GuideId = 'front' | 'back' | 'side' | 'walk' | 'flat'
export interface Guide { name: string; outline: string[]; detail: string[]; labels?: [text: string, y: number][] }
type P = [x: number, y: number]

const r = (n: number) => Math.round(n * 10) / 10
/** A smooth line through the points (Catmull-Rom as béziers). */
function smooth(p: P[], closed = false): string {
  const n = p.length, at = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))])
  let d = `M${p[0][0]} ${p[0][1]}`
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    d += `C${r(b[0] + (c[0] - a[0]) / 6)} ${r(b[1] + (c[1] - a[1]) / 6)} ${r(c[0] - (e[0] - b[0]) / 6)} ${r(c[1] - (e[1] - b[1]) / 6)} ${c[0]} ${c[1]}`
  }
  return closed ? `${d}Z` : d
}
const flip = (p: P[]): P[] => p.map(([x, y]) => [-x, y])
const both = (p: P[]) => [smooth(p), smooth(flip(p))]
const turn = (p: P[], deg: number, ox: number, oy: number): P[] => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return p.map(([x, y]) => [r(ox + (x - ox) * c - (y - oy) * s), r(oy + (x - ox) * s + (y - oy) * c)]) }

const headHalf: P[] = [[0, 80], [30, 88], [49, 118], [51, 158], [42, 200], [22, 232], [0, 240]]
const head = smooth([...headHalf, ...flip(headHalf).reverse().slice(1, -1)], true)
const neck: P[] = [[20, 230], [20, 262], [30, 284], [66, 300], [104, 314]]
const arm: P[] = [[104, 314], [122, 334], [128, 372], [130, 450], [136, 560], [148, 650], [154, 728], [164, 772], [163, 812], [152, 842], [143, 826], [141, 782], [138, 730], [124, 650], [112, 560], [106, 470], [98, 396]]
const torso: P[] = [[98, 396], [90, 432], [72, 500], [57, 560], [72, 622], [91, 690], [94, 750]]
const leg: P[] = [[94, 750], [88, 860], [72, 960], [60, 1040], [66, 1120], [60, 1220], [44, 1330], [38, 1400], [42, 1446], [50, 1496], [42, 1518], [26, 1518], [18, 1490], [18, 1440], [20, 1400], [22, 1330], [20, 1220], [16, 1120], [20, 1040], [16, 930], [6, 800], [0, 744]]
const line = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}L${x2} ${y2}`
const body = [head, ...both(neck), ...both(arm), ...both(torso), ...both(leg)]

const profile: P[] = [[0, 80], [30, 92], [47, 124], [50, 154], [63, 180], [51, 192], [53, 208], [45, 234], [22, 240], [12, 262], [18, 298], [44, 350], [74, 408], [56, 452], [38, 500], [33, 560], [43, 630], [38, 710], [48, 800], [44, 920], [33, 1030], [28, 1090], [18, 1200], [6, 1320], [2, 1392], [26, 1446], [62, 1496], [76, 1514], [48, 1521], [8, 1508], [-24, 1521], [-36, 1504], [-30, 1450], [-24, 1396], [-34, 1290], [-46, 1180], [-34, 1080], [-24, 1034], [-40, 920], [-58, 800], [-79, 706], [-66, 636], [-32, 560], [-42, 480], [-62, 384], [-50, 312], [-28, 276], [-30, 236], [-54, 196], [-61, 144], [-40, 98]]
const sideArm: P[] = [[-8, 326], [10, 344], [13, 420], [8, 500], [7, 560], [18, 650], [24, 730], [36, 780], [34, 826], [22, 838], [10, 800], [4, 732], [-10, 650], [-24, 560], [-30, 480], [-32, 400], [-26, 344]]

// Weight on one hip, one foot crossing in front of the other.
const frontLeg: P[] = [[-86, 693], [-88, 800], [-70, 920], [-40, 1040], [-42, 1120], [-30, 1230], [-10, 1340], [-6, 1402], [-10, 1446], [-10, 1500], [2, 1522], [22, 1520], [30, 1490], [24, 1440], [20, 1400], [22, 1330], [26, 1220], [22, 1120], [8, 1040], [8, 920], [4, 800], [2, 760]]
const backLeg: P[] = [[96, 687], [100, 800], [88, 920], [70, 1026], [76, 1100], [78, 1190], [68, 1290], [62, 1344], [68, 1392], [66, 1430], [50, 1440], [40, 1416], [42, 1380], [42, 1338], [38, 1270], [32, 1180], [28, 1100], [28, 1030], [18, 930], [4, 780]]
const sway = (p: P[]): P[] => p.map(([x, y]) => { const hip = Math.max(0, Math.min(1, (y - 420) / 260)); return [r(x + 5 * hip), r(y - x * 0.05 * (1 - hip) + x * -0.03 * hip)] })

const flatHalf: P[] = [[62, 300], [120, 318], [196, 348]], flatHole: P[] = [[196, 348], [172, 420], [176, 500], [214, 560]], flatSide: P[] = [[214, 560], [190, 680], [164, 800], [184, 910], [214, 1040], [222, 1180], [228, 1340]]
export const GUIDES: Record<GuideId, Guide> = {
  front: { name: 'Front', outline: body, detail: [line(0, 88, 0, 236), 'M-46 164Q0 174 46 164', smooth([[-30, 284], [0, 302], [30, 284]]), line(0, 302, 0, 744), smooth([[-90, 418], [0, 432], [90, 418]]), smooth([[-57, 560], [0, 568], [57, 560]]), smooth([[-91, 690], [0, 704], [91, 690]]), smooth([[24, 1030], [40, 1040], [56, 1030]]), smooth([[-24, 1030], [-40, 1040], [-56, 1030]])] },
  back: { name: 'Back', outline: body, detail: [smooth([[-20, 250], [0, 256], [20, 250]]), line(0, 284, 0, 660), ...both([[28, 350], [52, 392], [44, 440]]), smooth([[-57, 560], [0, 552], [57, 560]]), smooth([[-86, 668], [0, 660], [86, 668]]), line(0, 660, 0, 748), ...both([[4, 752], [40, 770], [78, 750]]), ...both([[26, 1044], [40, 1050], [56, 1044]]), ...both([[24, 1452], [32, 1470], [40, 1452]])] },
  side: { name: 'Side', outline: [smooth(profile, true), smooth(sideArm, true)], detail: ['M-24 296Q-4 306 18 298', smooth([[-60, 424], [6, 430], [70, 418]]), smooth([[-32, 560], [0, 566], [33, 560]]), smooth([[-79, 696], [-20, 706], [39, 700]])] },
  walk: { name: 'Walking', outline: [head, ...both(neck), ...[torso, flip(torso)].map((p) => smooth(sway(p.slice(0, 6)))), smooth(sway(turn(arm, -7, 104, 320))), smooth(sway(turn(flip(arm), 3, -104, 320))), smooth(frontLeg), smooth(backLeg)], detail: [line(0, 88, 0, 236), 'M-46 164Q0 174 46 164', smooth([[-30, 285], [0, 302], [30, 283]]), smooth([[0, 302], [-3, 430], [3, 560], [5, 750]]), smooth(sway([[-90, 418], [0, 432], [90, 418]])), smooth(sway([[-57, 560], [0, 568], [57, 560]])), smooth(sway([[-91, 690], [0, 704], [91, 690]]))] },
  flat: { name: 'Garment flat', outline: [smooth([[-62, 300], [-34, 346], [0, 360], [34, 346], [62, 300]]), ...both(flatHalf), ...both(flatHole), ...both(flatSide), line(-228, 1340, 228, 1340)], detail: [line(0, 220, 0, 1420), line(-330, 348, 330, 348), line(-330, 560, 330, 560), line(-330, 800, 330, 800), line(-330, 1000, 330, 1000), line(-330, 1340, 330, 1340)], labels: [['Shoulder', 348], ['Bust', 560], ['Waist', 800], ['Hip', 1000], ['Knee', 1340]] },
}
export const GUIDE_IDS = Object.keys(GUIDES) as GuideId[]
