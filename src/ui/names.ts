/**
 * Names to choose from at character creation (no typing on a phone), by people.
 * Each entry is [English, 繁體中文]; the chosen form follows the interface language.
 * Mods can't add to these yet (KNOWN_ISSUES); any name in any script is still valid to the kernel.
 */
type Pair = [string, string];
const GIVEN: Record<string, Pair[]> = {
  'species.human': [['Aster', '艾絲特'], ['Mira', '米菈'], ['Elowen', '艾洛雯'], ['Rosalind', '蘿莎琳'], ['Ivy', '艾薇'], ['Clara', '克拉拉'], ['Hazel', '海柔'], ['Juniper', '茱妮珀'], ['Maeve', '梅芙'], ['Odette', '奧黛特'], ['Wren', '雷恩'], ['Linnea', '琳妮雅']],
  'species.veyl': [['Sefa', '瑟法'], ['Ondine', '昂汀'], ['Lirael', '莉瑞爾'], ['Nerys', '奈莉絲'], ['Thessaly', '瑟莎莉'], ['Ilse', '伊爾瑟'], ['Coralie', '珂拉莉'], ['Maelis', '梅莉絲'], ['Ysara', '伊莎拉'], ['Nimue', '妮慕']],
  'species.ashkin': [['Brenna', '布蕾娜'], ['Kaida', '凱妲'], ['Rhosyn', '蘿辛'], ['Tamsa', '塔姆莎'], ['Ember', '安柏'], ['Saoirse', '瑟夏'], ['Vesna', '薇絲娜'], ['Ingrid', '英格麗'], ['Haldis', '哈蒂絲'], ['Runa', '露娜']],
  'species.aethari': [['Celestine', '瑟蕾絲汀'], ['Aurelie', '奧蕾莉'], ['Seraphine', '瑟拉菲娜'], ['Liora', '莉歐拉'], ['Elara', '艾拉拉'], ['Isolde', '伊索德'], ['Noctis', '諾緹絲'], ['Vespera', '薇絲佩拉'], ['Astrid', '艾絲翠'], ['Solenne', '索蓮']],
};
const FAMILY: Record<string, Pair[]> = {
  'species.human': [['Vale', '維爾'], ['Ashgrove', '艾許格羅'], ['Thorne', '索恩'], ['Hollis', '霍利斯'], ['Mercer', '默瑟'], ['Lindqvist', '林德維斯'], ['Fairweather', '費爾威瑟'], ['Blackwood', '布萊克伍德']],
  'species.veyl': [['of the Tide', '潮汐之女'], ['Merrow', '梅洛'], ['Saltwhistle', '鹽笛'], ['Deepwell', '深井'], ['Kelpmoor', '海藻澤'], ['Brightwater', '明水']],
  'species.ashkin': [['Ironvein', '鐵脈'], ['Cinderhall', '餘燼廳'], ['Stonebrook', '石溪'], ['Emberly', '安柏莉'], ['Hearthsworn', '爐誓'], ['Coalbrand', '炭印']],
  'species.aethari': [['Lumenhart', '流明哈特'], ['Starwell', '星井'], ['Dawnmere', '晨湖'], ['Skyreach', '天際'], ['Silvershade', '銀影'], ['Moonveil', '月紗']],
};
export function namePool(species: string, zh: boolean): { given: string[]; family: string[] } {
  const pick = (m: Record<string, Pair[]>) => (m[species] ?? m['species.human']!).map((p) => (zh ? p[1] : p[0]));
  return { given: pick(GIVEN), family: pick(FAMILY) };
}
/** Joined the way each language writes it: "Aster Vale" / "艾絲特・維爾". */
export const joinName = (given: string, family: string, zh: boolean) => (family ? (zh ? `${given}・${family}` : `${given} ${family}`) : given);
