"""Magic in Seamist City: the eight disciplines as the university teaches them, the
seventeen spells, the books that teach them, where to buy them, and which classes
teach which spells (WORLD_BIBLE §4.2)."""
from common import Pack
from magic_data import SPELLS, DISCIPLINES

P = Pack('magic', 'arcana')
s = P.s

DISC = {
    'arcane': ('以太塑能', 'Aether shaping', '把以太捏成形狀的基本功。每個人第一學期都要學，大多數人第一學期都學不好。'),
    'elemental': ('元素塑能', 'Elemental evocation', '火、冰、雷、風。塑能學院的本行，也是保險公司最痛恨的科目。'),
    'healing': ('藥理治癒', 'Restorative pharmacology', '用以太和藥理一起修補身體。煉金學院和醫務室都在用。'),
    'illusion': ('幻術', 'Illusion', '讓別人看見、聽見、相信不存在的東西。幻術學院的第一堂課就是倫理。'),
    'rune': ('符文電路', 'Rune circuitry', '把咒語刻進物體，讓它自己運作。這個時代有一半的東西，都靠它在運轉。'),
    'enchantment': ('附魔', 'Enchantment', '讓東西——或人——暫時變得更好。合法的那一種。'),
    'summoning': ('契約召喚', 'Contract summoning', '和異界的小生物簽約，請牠們來幫忙。契約要公平，牠們會記仇。'),
    'necromancy': ('靈魂術', 'Soul-craft', '死靈與靈魂法醫的禁區邊緣。用得好可以救人，用得不好，會被裂隙署請去喝茶。'),
}
for d in DISCIPLINES:
    k = d['id'].split('.')[1]
    zh, en, desc = DISC[k]
    P.add('discipline', {**d, 'name_key': s(f'{d["id"]}.name', zh, en), 'description_key': s(f'{d["id"]}.desc', desc)})

SPELL_TEXT = {
    'arcane_bolt': ('以太飛彈', 'Aether bolt', '把以太壓成一顆會飛的光彈。教科書第一個戰鬥法術，也是決鬥社裡最常被嘲笑「只會這一招」的那一招。'),
    'mage_light': ('照明術', 'Light', '手心浮起一顆柔和的光球。停電、找鑰匙、在禁書庫裡讀書，都很好用。'),
    'arcane_ward': ('以太護盾', 'Aether ward', '在身邊撐起一層半透明的以太膜。要一直專心，一分心就破。'),
    'arcane_volley': ('以太齊射', 'Aether volley', '同時射出一排光彈，覆蓋整片範圍。施展完通常會頭痛一下午。'),
    'flame_lance': ('火焰長槍', 'Flame lance', '一道細長的高溫火柱。下雨天很難點著；在室內施放之前，請先看看天花板是不是木頭。'),
    'frost_bind': ('寒霜束縛', 'Frost bind', '讓目標的腳邊結冰，把它凍在原地。對付偷腳踏車的人特別有效。'),
    'mend_wounds': ('癒合術', 'Mend wounds', '把傷口的邊緣拉近、縫合。不會留疤，但會癢三天。'),
    'purge': ('淨化', 'Purge', '把毒、詛咒、燒傷和寒氣從身體裡逼出來。被淨化的人通常會吐。'),
    'soothing_rest': ('安神術', 'Soothing rest', '十分鐘的引導冥想，讓身體以為自己睡了一覺。不能一直用，身體會發現。'),
    'veil': ('隱形帷幕', 'Veil', '讓光線繞過你。不是真的消失，只是別人會覺得那裡沒什麼好看的。'),
    'phantasm': ('恐懼幻象', 'Phantasm', '讓對方看見他最怕的東西。幻術學院的期末必考題，也是倫理課的必考題。'),
    'ward_glyph': ('防護符文', 'Ward glyph', '在地上或身上畫一道防護符文，八小時內擋住小傷害。宿舍門口常有人畫。'),
    'binding_rune': ('束縛符文', 'Binding rune', '一道會發光的符文鎖鏈，把目標定在原地。需要專注維持。'),
    'keen_edge': ('鋒刃附魔', 'Keen edge', '讓武器的刃口變得異常鋒利。附魔結束後記得重新磨，不然會鈍得更快。'),
    'steady_hands': ('穩定之手', 'Steady hands', '讓手不抖。外科手術、拆除陷阱、修懷錶，各行各業都愛用。'),
    'call_familiar': ('召喚使魔', 'Call familiar', '用一塊以太碎晶當報酬，召喚一隻以太使魔來幫你打架。牠很忠心，在契約有效期間。'),
    'grave_drain': ('靈魂汲取', 'Soul drain', '從目標身上抽走生命力，補到自己身上。合法用途只有一種，你應該不是那一種。'),
}
for sp in SPELLS:
    k = sp['id'].split('.')[1]
    zh, en, desc = SPELL_TEXT[k]
    P.add('spell', {**sp, 'name_key': s(f'{sp["id"]}.name', zh, en), 'description_key': s(f'{sp["id"]}.desc', desc)})

# The familiar summoned by call_familiar.
P.add('enemy', {'id': 'enemy.aether_familiar', 'name_key': s('enemy.aether_familiar.name', '以太使魔', 'aether familiar'),
                'description_key': s('enemy.aether_familiar.desc', '一隻由以太凝成的小狐狸，尾巴拖著光。牠會在契約結束後對你點個頭，然後消失。'),
                'creature_type': 'spirit', 'level': 2, 'hp': 9, 'ac': 13, 'initiative': 3,
                'attacks': [{'id': 'attack.aether_familiar.spark_bite', 'name_key': s('attack.aether_familiar.spark_bite', '火花咬', 'spark bite'), 'to_hit': 4, 'damage': '1d6+1', 'damage_type': 'arcane'}],
                'resistances': {}, 'temperament': 'relentless', 'experience': 0})

# Books that teach spells.
for iid, zh, en, value, spell, desc in [
    ('veil_handbook', '《隱形與視線：入門》', 'Veils & Sightlines: A Primer', 1200, 'veil', '幻術學院的補充讀本，封面被翻得褪了色。書裡夾著一張前主人的筆記：「第三章是騙人的。」'),
    ('enchanting_notes', '附魔筆記（二手）', 'Enchanting notes (used)', 1400, 'keen_edge', '學長姐留下的手寫筆記，重點用三種顏色的墨水標了出來，其中一種顏色是錯的。'),
    ('everyday_charms', '《日常附魔一百招》', '100 Everyday Charms', 900, 'steady_hands', '書店櫥窗裡的那種實用手冊，扉頁上的作者照片笑得很燦爛。'),
    ('rest_guide', '《安神與冥想》', 'Rest & Meditation', 1100, 'soothing_rest', '醫務室推薦的自學手冊。第一頁寫著：「本書無法取代睡眠。」'),
    ('familiar_contracts', '《使魔契約實務》', 'Familiar Contracts in Practice', 2200, 'call_familiar', '契約召喚的進階讀本，附錄有一百多種常見使魔的「好惡表」。'),
    ('advanced_aether', '《進階以太塑能》', 'Advanced Aether Shaping', 3600, 'arcane_volley', '三年級的教科書，比磚頭還重。內頁有人用鉛筆寫：「不要在室內試。」'),
]:
    P.add('item', {'id': f'item.{iid}', 'name_key': s(f'item.{iid}.name', zh, en), 'description_key': s(f'item.{iid}.desc', desc),
                   'category': 'misc', 'weight': 0.5, 'value': int(value * 2.5), 'teaches_spell': f'spell.{spell}'})
P.add('item', {'id': 'item.grey_codex', 'name_key': s('item.grey_codex.name', '灰色手抄本', 'the grey codex'),
               'description_key': s('item.grey_codex.desc', '一本沒有書名的手抄本，紙是灰色的，墨水在燈下會微微發亮。你不記得自己是什麼時候拿到它的。'),
               'category': 'misc', 'weight': 0.9, 'value': 0, 'bound': True, 'teaches_spell': 'spell.grave_drain'})

P.add('shop', {'id': 'shop.secondhand_books', 'name_key': s('shop.secondhand_books.name', '托比亞斯舊書店', 'Tobias\'s Secondhand Books'), 'location': 'location.uni.mistlamp_street', 'keeper': 'npc.bookseller_tobias',
               'markup': 1.0, 'buys_at': 0.35, 'buys_categories': ['misc'], 'funds': 20000,
               'stock': [{'item': f'item.{i}', 'quantity': q, 'restock_per_day': 1} for i, q in
                         [('veil_handbook', 2), ('enchanting_notes', 2), ('everyday_charms', 3), ('rest_guide', 2), ('familiar_contracts', 1), ('advanced_aether', 1), ('folklore_book', 2)]]})
P.add('shop', {'id': 'shop.coop_magic', 'name_key': s('shop.coop_magic.name', '學院法術用品部', 'College Arcane Supplies'), 'location': 'location.campus.student_center', 'keeper': 'npc.coop_fish',
               'markup': 1.1, 'buys_at': 0.4, 'buys_categories': ['weapon', 'armor', 'material', 'tool'], 'funds': 37500,
               'stock': [{'item': f'item.{i}', 'quantity': q, 'restock_per_day': 1} for i, q in
                         [('focus_wand', 3), ('conductor_staff', 1), ('aether_scarf', 1), ('practice_sword', 2), ('riot_shield', 1), ('engine_part', 3)]]})

# Classes teach spells: attending once teaches the basics, passing the exam the next.
for course, first, passed in [('aether_basics', ['mage_light', 'arcane_bolt'], ['arcane_ward']), ('evocation_intro', ['flame_lance'], ['frost_bind']),
                              ('rune_circuits', ['ward_glyph'], ['binding_rune']), ('pharmacology', ['mend_wounds'], ['purge']),
                              ('illusion_intro', ['veil'], ['phantasm']), ('summoning', [], ['call_familiar'])]:
    if first:
        P.add('hook', {'id': f'hook.core.learn_{course}', 'on': 'academy.attended', 'match': {'course': f'course.{course}', 'counted': True}, 'once': True,
                       'effects': [{'learn': f'spell:spell.{x}'} for x in first] + [{'chronicle': {'text_key': s(f'hook.core.learn_{course}', '第一堂課結束時，你已經會了一個新的法術。手指還有點麻。', 'By the end of the first class you know a new spell. Your fingers still tingle.'), 'importance': 3}}]})
    P.add('hook', {'id': f'hook.core.passed_{course}', 'on': 'academy.exam_taken', 'match': {'course': f'course.{course}', 'passed': True}, 'once': True,
                   'effects': [{'learn': f'spell:spell.{x}'} for x in passed]})

P.emit()
