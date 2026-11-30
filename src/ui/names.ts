/**
 * Name suggestions at character creation, by people (the name field also takes any
 * typed name — the only free-text field in the game, WORLD_BIBLE / ROADMAP §1).
 * Each entry is [English, 繁體中文]; the chosen form follows the interface language.
 */
type Pair = [string, string];
const HUMAN_GIVEN: Pair[] = [['Eleanor', '艾蓮諾'], ['Harriet', '哈莉特'], ['Claire', '克萊兒'], ['Maud', '莫德'], ['Iris', '艾莉絲'], ['Beatrice', '碧翠絲'], ['Nina', '妮娜'], ['Ruby', '露比'], ['Rosalind', '蘿莎琳'], ['Olivia', '奧莉薇亞'], ['Imogen', '伊莫珍'], ['Agatha', '阿嘉莎']];
const HUMAN_FAMILY: Pair[] = [['Ashworth', '艾許沃思'], ['Blackwood', '布萊克伍德'], ['Hale', '海爾'], ['Carter', '卡特'], ['Pembroke', '彭布羅克'], ['Thorne', '索恩'], ['Walsh', '沃許'], ['Fairfax', '費爾法克斯'], ['Lockwood', '洛克伍德'], ['Novak', '諾瓦克']];
const GIVEN: Record<string, Pair[]> = {
  'species.human': HUMAN_GIVEN,
  'species.half_elf': [['Elin', '艾琳'], ['Sylvie', '希薇'], ['Ariel', '艾瑞兒'], ['Linnea', '琳妮亞'], ['Rowan', '羅溫'], ['Talia', '塔莉亞'], ['Fenna', '芬娜'], ['Wynne', '溫妮']],
  'species.elf': [['Aelith', '艾莉絲'], ['Nimriel', '寧瑞爾'], ['Sereth', '瑟瑞絲'], ['Ilanthe', '伊蘭瑟'], ['Lúthien', '露希恩'], ['Thaela', '塔艾拉'], ['Ysolde', '伊索德'], ['Caeryn', '凱琳']],
  'species.drow': [['Vhaera', '薇艾拉'], ['Ilvra', '伊芙菈'], ['Zessyr', '澤希爾'], ['Nathrae', '娜瑟芮'], ['Quave', '奎芙'], ['Shyntre', '欣崔'], ['Ardulace', '雅杜蕾絲'], ['Vierna', '薇爾娜']],
  'species.tiefling': [['Lilith', '莉莉絲'], ['Damaya', '達瑪雅'], ['Nyx', '妮克絲'], ['Orianna', '奧莉安娜'], ['Raven', '瑞雯'], ['Seraphina', '瑟拉菲娜'], ['Vexa', '薇克莎'], ['Kallista', '卡莉絲塔']],
  'species.dragonborn': [['Kaida', '凱妲'], ['Sora', '蘇拉'], ['Thava', '塔瓦'], ['Akra', '雅卡'], ['Bryn', '布琳'], ['Rhoxa', '蘿莎'], ['Ember', '安柏'], ['Jheri', '潔芮']],
  'species.dhampir': [['Mina', '米娜'], ['Carmilla', '卡蜜拉'], ['Lenore', '蕾諾兒'], ['Isabeau', '伊莎波'], ['Noor', '努兒'], ['Vesper', '薇絲佩'], ['Ilse', '伊爾瑟'], ['Ruth', '露絲']],
  'species.fae': [['Pippa', '皮帕'], ['Bluebell', '藍鈴'], ['Tansy', '坦西'], ['Wisp', '薇絲'], ['Clover', '克蘿芙'], ['Fern', '芬恩'], ['Juniper', '茱妮珀'], ['Mabli', '瑪布莉']],
  'species.beastfolk': [['Kaya', '卡雅'], ['Luna', '露娜'], ['Fang', '芳'], ['Nala', '娜菈'], ['Raina', '蕾娜'], ['Saskia', '莎絲琪雅'], ['Tova', '朵娃'], ['Wren', '芮恩']],
  'species.siren': [['Coralie', '珂拉莉'], ['Marina', '瑪莉娜'], ['Ondine', '昂汀'], ['Nerissa', '奈瑞莎'], ['Thalassa', '塔拉莎'], ['Pearl', '珍珠'], ['Ysara', '伊莎拉'], ['Delphine', '黛芬']],
  'species.construct': [['Ada', '艾達'], ['Seven', '七'], ['Lumen', '流明'], ['Echo', '回聲'], ['Vera', '薇拉'], ['Ione', '艾歐妮'], ['Pax', '帕克絲'], ['Tess', '黛絲']],
  'species.dwarf': [['Helga', '赫爾加'], ['Brunhild', '布倫希爾'], ['Dagny', '達格妮'], ['Ingrid', '英格麗'], ['Sigrun', '西格倫'], ['Thora', '索菈'], ['Gudrun', '古德倫'], ['Marta', '瑪塔']],
  'species.dryad': [['Willow', '薇蘿'], ['Linden', '林登'], ['Hazel', '海柔'], ['Aspen', '艾絲本'], ['Myrtle', '默朵'], ['Rowan', '蘿溫'], ['Sorrel', '索蕾'], ['Laurel', '蘿蕾']],
};
const FAMILY: Record<string, Pair[]> = {
  'species.human': HUMAN_FAMILY,
  'species.half_elf': [['Greaves', '葛里夫斯'], ['Ashgrove', '艾許格羅'], ['Silvan', '席凡'], ['Marlowe', '馬洛'], ['Moss', '莫斯'], ['Hale', '海爾']],
  'species.elf': [['Silvaine', '席凡'], ['Moonbrook', '月溪'], ['Aerendil', '艾倫迪爾'], ['Thalion', '塔利昂'], ['Starwell', '星井']],
  'species.drow': [['Moreau', '莫羅'], ['Xiloscient', '席洛'], ['Despana', '德絲帕娜'], ['Auvry', '奧芙瑞'], ['Baenre', '貝恩芮']],
  'species.tiefling': [['Vesper', '維斯珀'], ['Ashbourne', '艾許伯恩'], ['Crimson', '克林森'], ['Morrow', '莫羅'], ['Hex', '赫克斯']],
  'species.dragonborn': [['Vance', '萬斯'], ['Kerrhylon', '凱瑞隆'], ['Daardendrian', '達登卓安'], ['Myastan', '米亞斯坦'], ['Flint', '弗林特']],
  'species.dhampir': [['Harker', '哈克'], ['Drăgulescu', '德拉古列斯庫'], ['Nightingale', '奈汀格爾'], ['Ravenscroft', '雷文斯克羅夫特'], ['Ash', '艾許']],
  'species.fae': [['Sterling', '斯特林'], ['Thistledown', '薊絨'], ['Meadowsweet', '繡線菊'], ['Dewdrop', '朝露'], ['Hollyhock', '蜀葵']],
  'species.beastfolk': [['Crawford', '克勞福德'], ['Greymane', '灰鬃'], ['Swiftfoot', '迅足'], ['Snowpelt', '雪皮'], ['Ironjaw', '鐵顎']],
  'species.siren': [['Baker', '貝克'], ['Tidesong', '潮歌'], ['Saltwhistle', '鹽笛'], ['Deepwell', '深井'], ['Merrow', '梅洛']],
  'species.construct': [['Kovač', '科瓦奇'], ['Mk-IV', '四型'], ['Brass', '黃銅'], ['Halvorsen', '哈爾沃森'], ['Atelier', '工房']],
  'species.dwarf': [['Ironvein', '鐵脈'], ['Stonebrook', '石溪'], ['Duncan', '鄧肯'], ['Hammerfall', '錘落'], ['Coalbrand', '炭印']],
  'species.dryad': [['Green', '格林'], ['Oakheart', '橡心'], ['Mossbank', '苔岸'], ['Emba', '恩巴'], ['Fernhill', '蕨丘']],
};
export function namePool(species: string, zh: boolean): { given: string[]; family: string[] } {
  const pick = (m: Record<string, Pair[]>) => (m[species] ?? m['species.human']!).map((p) => (zh ? p[1] : p[0]));
  return { given: pick(GIVEN), family: pick(FAMILY) };
}
/** Joined the way each language writes it: "Claire Carter" / 「克萊兒・卡特」, and Chinese names family-first: 「陳雨婷」. */
export const joinName = (given: string, family: string, zh: boolean) => {
  if (!family) return given;
  if (!zh) return `${given} ${family}`;
  const cjk = (s: string) => /^[一-鿿]{1,2}$/.test(s);
  return cjk(family) && cjk(given) ? `${family}${given}` : `${given}・${family}`;
};
