export const GROUND_BLOCK_ID = 0;

export const BLOCK_STYLES = [
  { id: 'classic', label: 'いろブロック', desc: 'ナンバーブロックスの色を楽しむシンプル表示' },
  { id: 'number', label: 'すうじ入り', desc: '1〜9の数字が大きく入ったブロック' },
  { id: 'face', label: 'かお付き', desc: 'キャラをイメージしたかわいい表情付き' },
];

export const RAINBOW_COLORS = [
  '#E52521', // 赤 (1)
  '#F58220', // 橙 (2)
  '#FFD200', // 黄 (3)
  '#3BB54A', // 緑 (4)
  '#29ABE2', // 青 (5)
  '#4F46A5', // 藍 (6)
  '#9333EA', // 紫
];

export const GREY_THREE_TONES = [
  '#555963', // 濃いグレー
  '#8C929E', // 中くらいグレー
  '#C6CBD4', // 薄いグレー
];

/**
 * ナンバーブロックス 1〜9 のブロック定義
 * 今後のアップデートで 10 以降のキャラや特殊ブロックもここに追加できます。
 */
export const NUMBER_BLOCKS = [
  {
    id: 1,
    number: 1,
    name: 'イチ',
    enName: 'One',
    colorLabel: 'あか',
    pattern: 'solid',
    color: '#E52521',
    highlight: '#FF6662',
    shadow: '#A31310',
    textColor: '#FFFFFF',
    noteFreq: 261.63, // C4 (ド)
  },
  {
    id: 2,
    number: 2,
    name: 'ニ',
    enName: 'Two',
    colorLabel: 'オレンジ',
    pattern: 'solid',
    color: '#F58220',
    highlight: '#FFAA55',
    shadow: '#BA5807',
    textColor: '#FFFFFF',
    noteFreq: 293.66, // D4 (レ)
  },
  {
    id: 3,
    number: 3,
    name: 'サン',
    enName: 'Three',
    colorLabel: 'きいろ',
    pattern: 'solid',
    color: '#FFD200',
    highlight: '#FFF07A',
    shadow: '#C29A00',
    textColor: '#4A3800',
    noteFreq: 329.63, // E4 (ミ)
  },
  {
    id: 4,
    number: 4,
    name: 'ヨン',
    enName: 'Four',
    colorLabel: 'みどり',
    pattern: 'solid',
    color: '#3BB54A',
    highlight: '#73DB7F',
    shadow: '#237D2F',
    textColor: '#FFFFFF',
    noteFreq: 349.23, // F4 (ファ)
  },
  {
    id: 5,
    number: 5,
    name: 'ゴ',
    enName: 'Five',
    colorLabel: 'あお',
    pattern: 'solid',
    color: '#29ABE2',
    highlight: '#6FD0FA',
    shadow: '#1576A3',
    textColor: '#FFFFFF',
    noteFreq: 392.0, // G4 (ソ)
  },
  {
    id: 6,
    number: 6,
    name: 'ロク',
    enName: 'Six',
    colorLabel: 'むらさき',
    pattern: 'solid',
    color: '#6E3BA8',
    highlight: '#9D6ED4',
    shadow: '#4A2178',
    textColor: '#FFFFFF',
    noteFreq: 440.0, // A4 (ラ)
  },
  {
    id: 7,
    number: 7,
    name: 'ナナ',
    enName: 'Seven',
    colorLabel: 'にじいろ',
    pattern: 'rainbow',
    color: '#FF5EAA',
    highlight: '#FFFFFF',
    shadow: '#4F46A5',
    palette: RAINBOW_COLORS,
    textColor: '#FFFFFF',
    noteFreq: 493.88, // B4 (シ)
  },
  {
    id: 8,
    number: 8,
    name: 'ハチ',
    enName: 'Eight',
    colorLabel: 'マゼンタ',
    pattern: 'solid',
    color: '#E61E8C',
    highlight: '#FF6BB8',
    shadow: '#A30E60',
    textColor: '#FFFFFF',
    noteFreq: 523.25, // C5 (高いド)
  },
  {
    id: 9,
    number: 9,
    name: 'キュウ',
    enName: 'Nine',
    colorLabel: '3色のグレー',
    pattern: 'grey3',
    color: '#8C929E',
    highlight: '#DCE0E8',
    shadow: '#424650',
    palette: GREY_THREE_TONES,
    textColor: '#FFFFFF',
    noteFreq: 587.33, // D5 (高いレ)
  },
];

export const BLOCK_BY_ID = new Map(NUMBER_BLOCKS.map((b) => [b.id, b]));

export function getBlockDef(id) {
  return BLOCK_BY_ID.get(id) ?? null;
}
