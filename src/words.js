export const DEFAULT_PACK_ID = 'animals';
export const ROUND_WORD_COUNT = 24;

/**
 * 每个主题固定 24 个词，正好填满一块 4 × 6 的词板。
 * 取词时只洗牌、不重复；主题「大杂烩」本身也是一副固定牌组。
 */
export const PACKS = [
  {
    id: 'animals',
    name: '动物王国',
    icon: '🐾',
    blurb: '从长颈鹿到小企鹅',
    tone: '#E36B45',
    soft: '#F6D4C6',
    words: [
      '长颈鹿', '大象', '熊猫', '老虎', '狮子', '兔子',
      '狐狸', '小熊', '猴子', '企鹅', '袋鼠', '河马',
      '斑马', '考拉', '青蛙', '海豚', '鲸鱼', '鲨鱼',
      '章鱼', '螃蟹', '猫头鹰', '孔雀', '骆驼', '松鼠',
    ],
  },
  {
    id: 'kitchen',
    name: '厨房大乱斗',
    icon: '🍜',
    blurb: '深夜千万别玩这一库',
    tone: '#D9952F',
    soft: '#F8E2B4',
    words: [
      '火锅', '饺子', '包子', '馒头', '煎蛋', '拉面',
      '寿司', '披萨', '汉堡', '薯条', '蛋糕', '奶茶',
      '咖啡', '西瓜', '草莓', '菠萝', '玉米', '蘑菇',
      '茄子', '辣椒', '烤鸭', '粽子', '汤圆', '炸鸡',
    ],
  },
  {
    id: 'jobs',
    name: '职业百宝箱',
    icon: '🎨',
    blurb: '长大后我想成为…',
    tone: '#55735D',
    soft: '#D5E2D3',
    words: [
      '医生', '老师', '警察', '消防员', '厨师', '画家',
      '歌手', '演员', '律师', '护士', '司机', '农民',
      '作家', '记者', '宇航员', '科学家', '快递员', '理发师',
      '摄影师', '飞行员', '程序员', '魔术师', '运动员', '侦探',
    ],
  },
  {
    id: 'places',
    name: '奇妙去处',
    icon: '🗺️',
    blurb: '猜猜你此刻身在何处',
    tone: '#4E7A8A',
    soft: '#CEE0E5',
    words: [
      '长城', '故宫', '西湖', '黄山', '泰山', '沙漠',
      '海滩', '森林', '草原', '雪山', '游乐园', '博物馆',
      '图书馆', '动物园', '植物园', '火车站', '机场', '码头',
      '灯塔', '城堡', '村庄', '城市', '校园', '医院',
    ],
  },
  {
    id: 'campus',
    name: '校园时光',
    icon: '🎒',
    blurb: '那些年我们一起用过的东西',
    tone: '#A26F90',
    soft: '#EAD9E4',
    words: [
      '黑板', '粉笔', '书包', '铅笔', '橡皮', '尺子',
      '课本', '作业', '操场', '食堂', '校车', '水杯',
      '闹钟', '雨伞', '眼镜', '手表', '钥匙', '耳机',
      '相机', '篮球', '跳绳', '便当', '奖状', '班服',
    ],
  },
  {
    id: 'mix',
    name: '大杂烩',
    icon: '🎲',
    blurb: '五个词库各来一点',
    tone: '#9B6C3E',
    soft: '#EDDEC7',
    words: [
      '熊猫', '企鹅', '长颈鹿', '河马',
      '火锅', '奶茶', '蛋糕', '寿司',
      '医生', '宇航员', '魔术师', '消防员',
      '长城', '城堡', '灯塔', '游乐园',
      '相机', '篮球', '耳机', '雨伞',
      '松鼠', '饺子', '侦探', '雪山',
    ],
  },
];

export const PACK_MAP = new Map(PACKS.map((pack) => [pack.id, pack]));

export function packSummary(pack) {
  return {
    id: pack.id,
    name: pack.name,
    icon: pack.icon,
    blurb: pack.blurb,
    tone: pack.tone,
    soft: pack.soft,
    wordCount: pack.words.length,
  };
}

export function listPackSummaries() {
  return PACKS.map(packSummary);
}

export function getPack(packId) {
  return PACK_MAP.get(packId) || null;
}

export function packHasWord(packId, word) {
  return PACK_MAP.get(packId)?.words.includes(word) ?? false;
}
