// nnkienn: vườn nhỏ — hình vẽ dùng chung cho web (<svg>) và Expo (react-native-svg)
export type TreeMood = "happy" | "waiting" | "crying";
export type TreeShape =
  | { kind: "path"; d: string; fill: string; stroke?: string; width?: number }
  | { kind: "circle"; cx: number; cy: number; r: number; fill: string };

export const treeViewBox = { width: 220, height: 244 };
// nnkienn: lá cùng màu xanh ngọc của linh vật, chậu hồng theo bảng màu Nyxara Fit
const color = {
  leaf: "#2fbf9f", leafMid: "#45cdb0", leafDark: "#14917a", leafLight: "#7fe0c6", trunk: "#b06a4c",
  pot: "#f26b7a", potRim: "#e3566a", soil: "#8a5a44", face: "#671a2a", blush: "#ffb3bd",
  petal: "#ffd1dc", pollen: "#ffb02e", apple: "#e14c33", appleLight: "#ff9a82", tear: "#5fb3f5", can: "#3d8fd6",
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
const apple = ([x, y]: number[]): TreeShape[] => [
  circle(x, y, 9, color.apple), circle(x - 3, y - 3, 2.6, color.appleLight), ...leaf(x + 1, y - 8, -50, 8, 4),
];

// nnkienn: mỗi mốc là bản vẽ trọn vẹn để mốc mới thay mốc cũ; mầm có hai lá lệch cỡ như lá của Fit
const stages: TreeShape[][] = [
  [stem("M110 174q-1-6 1-11", 3), ...leaf(110, 164, -165, 13, 8), ...leaf(111, 163, -20, 16, 9)],
  [stem("M110 174C110 162 107 150 112 138", 4.5), ...leaf(111, 141, -165, 30, 17), ...leaf(112, 139, -25, 38, 21)],
  [stem("M110 174C107 150 113 126 110 100", 5), ...leaf(109, 156, -170, 24, 13), ...leaf(110, 142, -10, 26, 14),
    ...leaf(110, 126, -160, 28, 15), ...leaf(111, 116, -20, 30, 16), ...leaf(110, 103, -130, 24, 14), ...leaf(111, 101, -45, 28, 15)],
  [trunk, ...canopy],
  [trunk, ...canopy, ...[[82, 80], [118, 54], [142, 92], [100, 100], [128, 78], [72, 104], [150, 66], [96, 66]].flatMap(flower)],
  [trunk, ...canopy, ...[[84, 88], [122, 62], [142, 100], [104, 106], [96, 60], [148, 72]].flatMap(apple)],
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
  crying: [line("M92 203q5 6 10 0"), line("M118 203q5 6 10 0"), line("M103 221q7-7 14 0")],
};
// nnkienn: giọt nước mắt tách riêng để mỗi nền tảng tự cho rơi
export const treeTears: TreeShape[] = [
  { kind: "path", d: "M95 210q-4 6 0 9q4-3 0-9Z", fill: color.tear },
  { kind: "path", d: "M125 210q-4 6 0 9q4-3 0-9Z", fill: color.tear },
];

// nnkienn: bình tưới và ba giọt nước, mỗi nền tảng tự cho nghiêng và rơi
export const treeCan: TreeShape[] = [
  { kind: "path", d: "M150 34h34a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6h-34a6 6 0 0 1-6-6V40a6 6 0 0 1 6-6Z", fill: color.tear },
  { kind: "path", d: "M146 46 118 34l-3 6 30 14Z", fill: color.can },
  { kind: "path", d: "M190 42q14 4 8 18", fill: "none", stroke: color.can, width: 4 },
];
export const treeDrops: TreeShape[] = [0, 1, 2].map(i => circle(114 - i * 6, 44 + i * 4, 3, color.tear));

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

// nnkienn: bản vẽ của một mốc và một tâm trạng; cây vẽ trước để gốc khuất sau miệng chậu
export function treeArt(stageIndex: number, mood: TreeMood) {
  return { plant: stages[Math.min(Math.max(stageIndex, 0), stages.length - 1)], pot: [...pot, ...faces[mood]] };
}
