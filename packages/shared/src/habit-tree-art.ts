// nnkienn: vườn nhỏ — hình vẽ dùng chung cho web (<svg>) và Expo (react-native-svg)
import type { components } from "./api/generated";
import type { GardenTimePeriod } from "./habit-tree-view";

type HabitTree = components["schemas"]["HabitTree"];
export type TreeMood = HabitTree["mood"];
export type TreeShape =
  | { kind: "path"; d: string; fill: string; stroke?: string; width?: number }
  | { kind: "circle"; cx: number; cy: number; r: number; fill: string };

export const treeViewBox = { width: 220, height: 244 };
// nnkienn: lá cùng màu xanh ngọc của linh vật, chậu hồng theo bảng màu Nyxara Fit
const color = {
  leaf: "#2fbf9f", leafMid: "#45cdb0", leafDark: "#14917a", leafLight: "#7fe0c6", trunk: "#b06a4c",
  pot: "#f26b7a", potRim: "#e3566a", soil: "#8a5a44", face: "#671a2a", blush: "#ffb3bd",
  petal: "#ffd1dc", pollen: "#ffb02e", apple: "#e14c33", appleLight: "#ff9a82", water: "#5fb3f5", can: "#3d8fd6",
  shadow: "#17213714",
};

const point = (n: number) => Math.round(n * 10) / 10;

// nnkienn: chiếc lá tròn mập có gân sáng như lá trên đầu Fit, mọc từ (x, y) theo góc (độ, -90 = lên trên)
function leaf(x: number, y: number, angle: number, length: number, width: number, fill = color.leaf): TreeShape[] {
  const rad = angle * Math.PI / 180;
  const [dx, dy, px, py] = [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad)];
  const at = (along: number, side: number) => `${point(x + dx * length * along + px * width * side)} ${point(y + dy * length * along + py * width * side)}`;
  return [
    { kind: "path", d: `M${x} ${y}C${at(.15, .75)} ${at(.75, .7)} ${at(1, 0)}C${at(.75, -.7)} ${at(.15, -.75)} ${x} ${y}Z`, fill },
    { kind: "path", d: `M${at(.18, 0)}Q${at(.5, .12)} ${at(.72, 0)}`, fill: "none", stroke: color.leafLight, width: 1.6 },
  ];
}

const stem = (d: string, width: number): TreeShape => ({ kind: "path", d, fill: "none", stroke: color.leafDark, width });
const circle = (cx: number, cy: number, r: number, fill: string): TreeShape => ({ kind: "circle", cx, cy, r, fill });

// nnkienn: tán tròn bồng bềnh, lá có gân ló ra ở mép và nằm trên mặt tán, một vệt sáng thay chấm tròn
const canopy: TreeShape[] = [
  circle(110, 94, 38, color.leafDark), circle(80, 92, 24, color.leafDark), circle(140, 92, 24, color.leafDark),
  ...leaf(66, 74, -150, 20, 12), ...leaf(154, 74, -30, 20, 12), ...leaf(88, 36, -115, 18, 11),
  ...leaf(132, 36, -65, 18, 11), ...leaf(58, 96, 170, 17, 10), ...leaf(162, 96, 10, 17, 10),
  circle(110, 72, 42, color.leaf), circle(78, 84, 26, color.leaf), circle(142, 84, 26, color.leaf),
  circle(90, 54, 26, color.leaf), circle(130, 54, 26, color.leaf),
  ...leaf(98, 62, -125, 15, 9, color.leafMid), ...leaf(126, 70, -55, 15, 9, color.leafMid),
  ...leaf(108, 94, -95, 14, 8, color.leafMid), ...leaf(82, 86, -150, 13, 8, color.leafMid),
  ...leaf(140, 96, -35, 13, 8, color.leafMid),
  { kind: "path", d: "M74 64q6-20 30-26", fill: "none", stroke: color.leafLight, width: 4 },
];
const trunk: TreeShape = { kind: "path", fill: color.trunk,
  d: "M102 174C104 152 104 132 106 116L94 102 98 98 108 108 111 92H116L114 110 124 100 128 104 116 118C116 136 117 154 118 174Z" };

const flower = ([x, y]: number[]): TreeShape[] => [
  ...[0, 72, 144, 216, 288].map(a => circle(point(x + 4 * Math.cos(a * Math.PI / 180)), point(y + 4 * Math.sin(a * Math.PI / 180)), 3.6, color.petal)),
  circle(x, y, 2.4, color.pollen),
];
// nnkienn: táo trên cây đang chăm vẫn còn xanh
const greenApple = ([x, y]: number[]): TreeShape[] => [
  circle(x, y, 9, "#bce567"), circle(x - 3, y - 3, 2.6, "#f1ffca"), ...leaf(x + 1, y - 8, -50, 8, 4),
];

// nnkienn: mỗi mốc là bản vẽ trọn vẹn để mốc mới thay mốc cũ; mầm có hai lá lệch cỡ như lá của Fit
const stages: TreeShape[][] = [
  [{ kind: "path", d: "M102 170Q94 152 117 145Q127 166 111 172Z", fill: color.trunk },
    { kind: "path", d: "M105 162q0-6 8-11", fill: "none", stroke: "#ffd1a6", width: 3 }],
  [stem("M110 174C110 162 107 150 112 138", 4.5), ...leaf(111, 141, -165, 30, 17), ...leaf(112, 139, -25, 38, 21)],
  [stem("M110 174C107 150 113 126 110 100", 5), ...leaf(109, 156, -170, 24, 13), ...leaf(110, 142, -10, 26, 14),
    ...leaf(110, 126, -160, 28, 15), ...leaf(111, 116, -20, 30, 16), ...leaf(110, 103, -130, 24, 14), ...leaf(111, 101, -45, 28, 15)],
  [trunk, ...canopy],
  [trunk, ...canopy, ...[[82, 80], [118, 54], [142, 92], [100, 100], [128, 78], [72, 104], [150, 66], [96, 66]].flatMap(flower)],
  [trunk, ...canopy, ...[[84, 88], [122, 62], [142, 100], [104, 106], [96, 60], [148, 72]].flatMap(greenApple)],
];

const pot: TreeShape[] = [
  { kind: "path", d: "M60 238a50 4 0 1 0 100 0a50 4 0 1 0-100 0Z", fill: color.shadow },
  { kind: "path", d: "M74 172a36 5 0 1 0 72 0a36 5 0 1 0-72 0Z", fill: color.soil },
  { kind: "path", d: "M66 170h88a6 6 0 0 1 6 6v4a6 6 0 0 1-6 6H66a6 6 0 0 1-6-6v-4a6 6 0 0 1 6-6Z", fill: color.potRim },
  { kind: "path", d: "M68 186h84l-8 44a8 8 0 0 1-8 6H84a8 8 0 0 1-8-6Z", fill: color.pot },
  circle(86, 214, 5, color.blush), circle(134, 214, 5, color.blush),
];

const line = (d: string): TreeShape => ({ kind: "path", d, fill: "none", stroke: color.face, width: 2.6 });
const faces: Record<TreeMood, TreeShape[]> = {
  waiting: [circle(97, 205, 4, color.face), circle(123, 205, 4, color.face),
    circle(98.3, 203.6, 1.3, "#ffffff"), circle(124.3, 203.6, 1.3, "#ffffff"), line("M105 215q5 4 10 0")],
  happy: [line("M92 206q5-7 10 0"), line("M118 206q5-7 10 0"), { kind: "path", d: "M102 213q8 10 16 0Z", fill: color.face }],
};

// nnkienn: bình tưới và ba giọt nước, mỗi nền tảng tự cho nghiêng và rơi
export const treeCan: TreeShape[] = [
  { kind: "path", d: "M150 34h34a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6h-34a6 6 0 0 1-6-6V40a6 6 0 0 1 6-6Z", fill: color.water },
  { kind: "path", d: "M146 46 118 34l-3 6 30 14Z", fill: color.can },
  { kind: "path", d: "M190 42q14 4 8 18", fill: "none", stroke: color.can, width: 4 },
];
export const treeDrops: TreeShape[] = [0, 1, 2].map(i => circle(114 - i * 6, 44 + i * 4, 3, color.water));

// nnkienn: vườn nhỏ — quả táo nhỏ (khung 24×24) cho mốc cuối trên đường hành trình, cùng màu với táo trên cây
export const treeApple: TreeShape[] = [
  circle(12, 14, 7, color.apple), circle(9.5, 11.5, 2, color.appleLight), ...leaf(12, 7, -45, 7, 3.5),
];
// nnkienn: màu «đã xong» của ba việc lấy đúng màu lá đậm, để dấu tích và cây cùng một sắc
export const treeDone = color.leafDark;

// nnkienn: tám chiếc lá bung ra từ giữa cây khi lên mốc; góc dùng cho hướng bay
export const treeBurst = [0, 45, 90, 135, 180, 225, 270, 315].map(angle => ({
  angle, shapes: leaf(110, 110, angle, 14, 8, angle % 90 ? color.leafMid : color.leaf),
}));

// nnkienn: hai hàng cây táo nhỏ hai bên chậu, thu tán theo khoảng trống của mỗi cây
function orchard(count: number): TreeShape[] {
  const rows = Math.ceil(count / 2);
  const r = Math.min(17, 27 / Math.max(1, rows));
  const trees: TreeShape[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const x = i % 2 ? 193 : 27;
    const y = 160 - (2.2 + Math.floor(i / 2) * 2.4) * r;
    trees.push(
      { kind: "path", d: `M${x} ${y}v${r * 2.2}`, fill: "none", stroke: color.trunk, width: r * .38 },
      circle(x, y - r * .7, r, color.leafMid),
      circle(x - r * .6, y, r * .9, color.leaf), circle(x + r * .6, y, r * .9, color.leaf),
      circle(x, y - r, r * .25, color.apple), circle(x - r * .72, y, r * .25, color.apple),
      circle(x + r * .68, y + r * .22, r * .25, color.apple),
    );
  }
  return trees;
}

const bench: TreeShape[] = [
  { kind: "path", d: "M9 193v-26h42v26h-4v-9H13v9Z", fill: "#a55f60" },
  { kind: "path", d: "M6 164h48v6H6Zm0 9h48v5H6Zm-2 7h52v6H4Z", fill: "#ff9c87" },
];
const butterfly: TreeShape[] = [
  { kind: "path", d: "M192 54C168 24 164 55 182 56C174 69 189 73 192 54Z", fill: color.pot },
  { kind: "path", d: "M192 54C202 19 220 42 203 51C216 61 202 70 192 54Z", fill: "#ff96ae" },
  circle(180, 48, 3, color.petal), circle(203, 43, 3, color.petal),
  line("M193 49l-3 12m3-12q-1-6-6-7m6 7q3-6 6-7"),
];
const sunshine: TreeShape[] = [
  { kind: "path", d: "M28 5v7m0 32v7M5 28h7m32 0h7M12 12l5 5m22 22 5 5M12 44l5-5m22-22 5-5", fill: "none", stroke: color.pollen, width: 4 },
  circle(28, 28, 12, "#ffbf56"),
];
// nnkienn: ánh đèn đom đóm ấm áp thay mặt trời gắt khi đã sang tối
const nightLantern: TreeShape[] = [
  circle(34, 34, 18, "#ffd97d28"),
  circle(34, 34, 8, "#ffe599aa"),
  circle(34, 34, 4, "#fff8dc"),
  circle(182, 42, 3, "#ffe89e"),
  circle(166, 26, 2, "#fff3c4"),
  circle(56, 22, 2.2, "#ffe89e"),
];
const dew: TreeShape[] = [
  { kind: "path", d: "M37 193C31 203 24 209 24 216A13 13 0 0 0 50 216C50 209 43 203 37 193Z", fill: color.water },
  circle(33, 215, 3.5, "#d9f6ff"),
];
const breeze: TreeShape[] = [
  { kind: "path", d: "M166 77h34c13 0 8-15 1-9m-22 17h13c10 0 6 11 1 7", fill: "none", stroke: color.can, width: 3 },
];

type GardenProps = components["schemas"]["GardenProps"];

// nnkienn: dựng hình vườn theo cảnh, đạo cụ backend và ánh sáng thời gian thực trong ngày
export function treeArt(
  stageIndex: number,
  mood: TreeMood,
  matureCount: number,
  scene: HabitTree["scene"],
  props?: GardenProps | null,
  period?: GardenTimePeriod,
) {
  const background: TreeShape[] = [];
  if (scene === "window") {
    const glassFill = period === "night" ? "#1e326688"
      : period === "sunset" ? "#ffb88c55"
      : period === "dawn" ? "#ffd6e055"
      : "#d4f1ff66";
    const frameStroke = period === "night" ? "#f4d8b8cc"
      : period === "sunset" ? "#fff0d6dd"
      : "#ffffffcc";
    const sillFill = period === "night" ? "#c98b63" : period === "sunset" ? "#e59f71" : "#f2c6a0";
    const sillEdge = period === "night" ? "#8c573c" : "#c78b5e";
    background.push(
      // Kính cửa sổ kèm ánh sáng xiên nhẹ và bệ gỗ ấm để chậu cây không bị lơ lửng
      { kind: "path", d: "M24 154V30H196V154H24Z", fill: glassFill },
      { kind: "path", d: "M42 146L92 38h20L62 146Z", fill: period === "night" ? "#fff3c418" : "#ffffff38" },
      { kind: "path", d: "M128 146L164 68h14L142 146Z", fill: period === "night" ? "#fff3c412" : "#ffffff26" },
      { kind: "path", d: "M24 154V30H196V154H24M110 30v124M24 92h172", fill: "none", stroke: frameStroke, width: 6 },
      { kind: "path", d: "M12 154h196a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5v-4a5 5 0 0 1 5-5Z", fill: sillFill },
      { kind: "path", d: "M14 166h192v3H14Z", fill: sillEdge },
    );
  } else if (props?.has_yard) {
    const yardFill = period === "night" ? "#2e6f67"
      : period === "sunset" ? "#6eb89f"
      : "#9be7d5";
    background.push({ kind: "path", d: "M1 175C1 127 219 127 219 175S1 230 1 175Z", fill: yardFill });
  }
  background.push(...orchard(matureCount));
  if (props?.has_bench) background.push(...bench);
  if (props?.has_butterfly) background.push(...butterfly);
  if (props?.has_breeze) background.push(...breeze);
  if (props?.has_sunshine) background.push(...(period === "night" ? nightLantern : sunshine));
  if (props?.has_dew) background.push(...dew);
  return { background, plant: stages[stageIndex], pot: [...pot, ...faces[mood]] };
}
