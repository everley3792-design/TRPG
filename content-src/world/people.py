"""The people of Seamist City (docs/WORLD_BIBLE.md §9–10): sixteen heroines, the
supporting cast, their weeks, who knows whom, what they talk about, and the
institutions they belong to."""
from common import Pack

P = Pack('npcs', 'people')
s = P.s

WK = ['weekday.mon', 'weekday.tue', 'weekday.wed', 'weekday.thu', 'weekday.fri']
WE = ['weekday.sat', 'weekday.sun']
ACT = {'sleep': 'activity.sleep', 'wash': 'activity.npc.wash', 'meal': 'activity.npc.meal', 'study': 'activity.npc.study',
       'work': 'activity.npc.work', 'leisure': 'activity.npc.leisure', 'social': 'activity.npc.socialize', 'rest': 'activity.rest'}
DAYS = {'wk': WK, 'we': WE, 'all': None, 'mwf': ['weekday.mon', 'weekday.wed', 'weekday.fri'], 'tt': ['weekday.tue', 'weekday.thu'],
        'mon': ['weekday.mon'], 'tue': ['weekday.tue'], 'wed': ['weekday.wed'], 'thu': ['weekday.thu'], 'fri': ['weekday.fri'],
        'sat': ['weekday.sat'], 'mw': ['weekday.mon', 'weekday.wed'], 'sun': ['weekday.sun'], 'tf': ['weekday.tue', 'weekday.wed', 'weekday.thu', 'weekday.fri', 'weekday.sat'],
        'fs': ['weekday.fri', 'weekday.sat'], 'wks': WK + ['weekday.sat']}

# ── topics ──
TOPICS = [('magic', '魔法', 'magic', ['aether', 'classes']), ('studies', '課業與考試', 'classes and exams', ['study', 'classes']),
          ('gossip', '校園八卦', 'campus gossip', ['gathering', 'social']), ('food', '吃的', 'food', ['food']),
          ('music', '音樂', 'music', ['tavern']), ('art', '藝術', 'art', ['gathering']), ('machines', '魔導機械', 'machines', ['workbench']),
          ('beasts', '奇獸', 'beasts', ['garden', 'forest']), ('nature', '花草與農事', 'plants and farming', ['garden', 'plants']),
          ('money', '錢', 'money', ['shops']), ('faith', '信仰', 'faith', ['shrine']), ('legends', '都市怪談', 'urban legends', ['archive']),
          ('city', '城市與政治', 'the city and politics', ['office']), ('fighting', '決鬥與戰鬥', 'duelling and fighting', ['training']),
          ('stars', '星象與預言', 'stars and prophecy', ['stargaze']), ('games', '桌遊與跑團', 'tabletop games', ['social']),
          ('rift', '裂隙與禁區', 'the rifts', ['aether']), ('sea', '海與釣魚', 'the sea and fishing', ['fishing'])]
for i, zh, en, tags in TOPICS:
    P.add('topic', {'id': f'topic.{i}', 'name_key': s(f'topic.{i}.name', zh, en), 'place_tags': tags})

NPCS, SCHEDULES = {}, {}


import json as _json, os as _os
_LOC_TAGS = {l['id']: set(l.get('tags', [])) for l in _json.load(open(_os.path.join(_os.path.dirname(__file__), '..', '..', 'content', 'core', 'world', 'city.location.json')))['definitions']}
ALL_DAYS = WK + WE
_ROOT = _os.path.join(_os.path.dirname(__file__), '..', '..', 'content', 'core')
_NEEDS = {n['id']: n['decay_per_hour'] for n in _json.load(open(_os.path.join(_ROOT, 'needs', 'needs.json')))['definitions']}
_RATES = {}
for _f in ('activities.json', 'activities.life.json'):
    for _a in _json.load(open(_os.path.join(_ROOT, 'activities', _f)))['definitions']:
        _RATES[_a['id']] = _a.get('need_rates', {})


def _balance(hours, need):
    return sum(-_NEEDS[need] + _RATES.get(ACT[a], {}).get(need, 0) for _, a in hours)
FLEX = {'leisure', 'rest', 'social'}


def _normalise(nid, hours):
    """Make one day liveable (needs: ~8 h sleep, a wash, three meals, some company) by
    taking free time first, obligations only when there is no free time left."""
    def run_of(act):
        return [h for h in range(24) if hours[h][1] == act]
    # sleep: grow the sleep run (circularly) until 8 hours
    sleep = run_of('sleep')
    if not sleep:
        for h in list(range(23, 24)) + list(range(0, 7)):
            hours[h] = ('home', 'sleep')
        sleep = run_of('sleep')
    for strict in (True, False):
        while len(run_of('sleep')) < 8:
            sl = set(run_of('sleep'))
            cands = sorted({(h - 1) % 24 for h in sl} | {(h + 1) % 24 for h in sl} - sl)
            cands = [h for h in cands if hours[h][1] not in ('sleep', 'meal', 'wash') and (not strict or hours[h][1] in FLEX)]
            if not cands:
                break
            # prefer the evening side (stay up less), then the morning
            h = sorted(cands, key=lambda x: (0 if 20 <= x or x < 2 else 1, x))[0]
            hours[h] = ('home', 'sleep')
    # a wash
    if not run_of('wash'):
        sl = set(run_of('sleep'))
        after = [(max(sl, key=lambda x: (x - 12) % 24) + i) % 24 for i in range(1, 6)] if sl else [7]
        for ok_acts in (FLEX, FLEX | {'work', 'study'}):
            spot = next((h for h in after + list(range(24)) if hours[h][1] in ok_acts), None)
            if spot is not None:
                hours[spot] = ('home', 'wash'); break
    # meals: three, near 8, 13, 19
    def meal_at(h):
        loc = hours[h][0]
        return loc if loc != 'home' and _LOC_TAGS.get(loc, set()) & {'food', 'meal_hall', 'kitchen', 'tavern'} else 'home'
    for target in (8, 13, 19):
        if any(hours[h][1] == 'meal' and abs(h - target) <= 2 for h in range(24)):
            continue
        order = sorted(range(24), key=lambda h: (min(abs(h - target), 24 - abs(h - target)), h))
        for ok_acts in (FLEX, FLEX | {'work', 'study'}):
            spot = next((h for h in order if hours[h][1] in ok_acts), None)
            if spot is not None:
                hours[spot] = (meal_at(spot), 'meal'); break
    # top up: an extra meal while thirst or hunger still loses ground over the day
    for _ in range(3):
        if _balance(hours, 'need.hydration') >= 5 and _balance(hours, 'need.hunger') >= 5:
            break
        for ok_acts in (FLEX, FLEX | {'work', 'study'}):
            spot = next((h for h in sorted(range(24), key=lambda x: (abs(x - 16), x)) if hours[h][1] in ok_acts), None)
            if spot is not None:
                hours[spot] = (meal_at(spot), 'meal'); break
    # company: at least two sociable hours a day (meals count once each)
    social = sum(1 for h in range(24) if hours[h][1] == 'social')
    for h in sorted(range(24), key=lambda x: (0 if 17 <= x <= 22 else 1, x)):
        if social >= 2 and _balance(hours, 'need.social') >= 3:
            break
        if hours[h][1] in ('leisure', 'rest'):
            hours[h] = (hours[h][0], 'social'); social += 1
    return hours


def schedule(nid, blocks, default=('home', 'rest')):
    days = {}
    for d in ALL_DAYS:
        hours = [default] * 24
        for dd, a, b, loc, act in blocks:
            if DAYS[dd] is None or d in DAYS[dd]:
                for h in range(a, b):
                    hours[h % 24] = (loc, act)
        days[d] = _normalise(nid, list(hours))
    # Encode as runs; identical runs on several days become one block.
    runs = {}
    for d, hours in days.items():
        h = 0
        while h < 24:
            e = h
            while e < 24 and hours[e] == hours[h]:
                e += 1
            if hours[h] != default:
                runs.setdefault((h, e, hours[h][0], hours[h][1]), []).append(d)
            h = e
    out = []
    for (a, b, loc, act), ds in sorted(runs.items()):
        blk = {'from': a, 'to': b, 'location': loc, 'activity': ACT[act]}
        if len(ds) < 7:
            blk['days'] = ds
        out.append(blk)
    SCHEDULES[nid] = P.add('schedule', {'id': f'schedule.{nid}', 'blocks': out, 'default': {'location': default[0], 'activity': ACT[default[1]]}})


def npc(nid, zh, en, epi_zh, epi_en, desc, age, home, pers, values, interests, dislikes, likes, gift_dislikes=(),
        romance=None, importance='ordinary', tags=(), combat=None):
    assert age >= 19 or romance is None
    d = {'id': f'npc.{nid}', 'name_key': s(f'npc.{nid}.name', zh, en), 'epithet_key': s(f'npc.{nid}.epithet', epi_zh, epi_en),
         'description_key': s(f'npc.{nid}.desc', desc), 'age': age, 'adult': age >= 18, 'importance': importance,
         'home': home, 'schedule': f'schedule.{nid}', 'tags': list(tags),
         'personality': dict(zip(['sociability', 'warmth', 'curiosity', 'discipline', 'boldness'], pers)),
         'values': list(values), 'interests': [f'topic.{t}' for t in interests], 'dislikes': [f'topic.{t}' for t in dislikes],
         'gift_likes': list(likes), 'gift_dislikes': list(gift_dislikes)}
    if romance: d['romance'] = {'open': True, **romance}
    if combat: d['combat'] = combat
    NPCS[nid] = P.add('npc', d)


def fighter(level, hp, ac, init, *attacks):
    return {'level': level, 'hp': hp, 'ac': ac, 'initiative': init,
            'attacks': [{'id': f'attack.{a}', 'name_key': s(f'attack.{a}.name', zh, en), 'to_hit': th, 'damage': dmg, 'damage_type': dt} for a, zh, en, th, dmg, dt in attacks]}


C = 'location.campus.'
U = 'location.uni.'
PT = 'location.port.'
CE = 'location.central.'
R = 'location.rust.'
ST = 'location.starlight.'
LK = 'location.lake.'
MB = 'location.mist.'

# ════════════════ the sixteen ════════════════

npc('charlotte_lin', '夏洛特・林', 'Charlotte Lin', '戴黑框眼鏡的學生會幹部', 'the student-council officer in black-framed glasses',
    '黑框眼鏡，襯衫扣到最上面一顆，手機行事曆塞滿到看不見空白。走路很快，好像每一分鐘都已經預約給了別人。包包拉鍊上掛著一顆跟她整個人完全不搭的粉紅色扭蛋。',
    21, C + 'south_dorm', (-1, 0, 2, 3, 0), ['order', 'fairness', 'learning'], ['stars', 'studies', 'money'], ['gossip'],
    ['item.cute_charm', 'item.herb_tea', 'item.sleep_mask'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['private', 'slow']}, tags=['heroine', 'student', 'union'])
schedule('charlotte_lin', [
    ('all', 1, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('wk', 8, 9, C + 'cafeteria', 'meal'),
    ('mwf', 9, 12, C + 'observatory', 'study'), ('tt', 9, 12, C + 'lecture_hall', 'study'),
    ('wk', 12, 13, C + 'student_center', 'meal'), ('wk', 13, 18, C + 'student_center', 'work'),
    ('wk', 18, 19, C + 'cafeteria', 'meal'), ('wk', 19, 23, C + 'library', 'study'), ('wk', 23, 24, 'home', 'rest'), ('wk', 0, 1, 'home', 'rest'),
    ('we', 9, 11, U + 'latte', 'study'), ('we', 11, 13, U + 'mistlamp_street', 'leisure'), ('we', 13, 19, C + 'observatory', 'study'),
    ('we', 19, 20, U + 'calorie_buffet', 'meal'), ('we', 20, 24, 'home', 'leisure'), ('we', 0, 1, 'home', 'leisure')])

npc('margaret_chen', '瑪格麗特・陳', 'Margaret Chen', '穿開襟毛衣的煉金系學姐', 'the alchemy senior in the cardigan',
    '米色開襟毛衣，袖口沾著一點薑黃，身上有乾燥洋甘菊和烤餅乾的味道。說話很輕，會在你開口之前就把杯子推到你面前。她看人的時候很專心，專心到有點久。',
    22, U + 'flats', (1, 3, 1, 2, -1), ['care', 'family', 'loyalty'], ['food', 'nature', 'magic'], ['fighting'],
    ['item.herb_tea', 'item.wildflowers', 'item.beeswax_candle'], ['item.energy_drink'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'student', 'alchemy'])
schedule('margaret_chen', [
    ('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('all', 7, 8, 'home', 'meal'),
    ('wk', 8, 12, C + 'alchemy_hall', 'study'), ('wk', 12, 13, C + 'cafeteria', 'meal'), ('wk', 13, 17, C + 'alchemy_hall', 'work'),
    ('mwf', 17, 20, C + 'alchemy_hall', 'social'), ('tt', 17, 20, C + 'glasshouses', 'leisure'),
    ('wk', 20, 21, 'home', 'meal'), ('wk', 21, 24, 'home', 'leisure'),
    ('we', 8, 12, LK + 'farm', 'leisure'), ('we', 12, 13, LK + 'farm', 'meal'), ('we', 13, 18, 'home', 'work'),
    ('we', 18, 19, 'home', 'meal'), ('we', 19, 24, 'home', 'leisure')])

npc('kyra_vance', '凱拉・萬斯', 'Kyra Vance', '手臂沾著機油的龍裔學生', 'the dragonborn student with oil on her arms',
    '短髮，鱗片沿著頸側一路延伸到領口，手臂上有機油和幾道舊燙傷。站著的時候重心永遠在前腳，好像隨時準備衝出去。她身邊的空氣比別處熱一點。',
    20, C + 'north_dorm', (1, 0, 1, -1, 3), ['strength', 'freedom', 'loyalty'], ['machines', 'fighting', 'food'], ['studies', 'gossip'],
    ['item.engine_part', 'item.fried_chicken', 'item.energy_drink'], ['item.wildflowers'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'student', 'duelist'],
    combat=fighter(3, 30, 15, 2, ('kyra_blade', '改裝長劍', 'tuned longsword', 6, '1d8+3', 'slashing'), ('kyra_flame', '龍息', 'dragon breath', 5, '2d6', 'fire')))
schedule('kyra_vance', [
    ('all', 1, 8, 'home', 'sleep'), ('all', 8, 9, 'home', 'wash'), ('wk', 9, 10, C + 'cafeteria', 'meal'),
    ('wk', 10, 13, C + 'forge', 'study'), ('wk', 13, 14, U + 'calorie_buffet', 'meal'), ('wk', 14, 16, C + 'forge', 'work'),
    ('wk', 16, 19, C + 'duel_arena', 'work'), ('wk', 19, 20, C + 'cafeteria', 'meal'), ('mwf', 20, 24, C + 'forge', 'leisure'),
    ('tt', 20, 24, C + 'track', 'leisure'), ('wk', 0, 1, 'home', 'rest'),
    ('we', 10, 12, U + 'mistlamp_street', 'meal'), ('we', 12, 18, LK + 'road', 'leisure'), ('we', 18, 19, PT + 'silver_badge', 'meal'),
    ('we', 19, 24, PT + 'livehouse', 'social'), ('we', 0, 1, PT + 'livehouse', 'social')])

npc('agnes_moreau', '艾格妮絲・莫羅', 'Agnes Moreau', '披毛毯的夜班圖書館員', 'the night librarian in a blanket',
    '灰白皮膚、深紫色的眼睛，黑眼圈重得像化了妝。肩上永遠披著一條格子毛毯，手邊永遠有一杯黑咖啡。她講話很小聲，但每一句都能剛好戳到你最不想被戳的地方。',
    27, U + 'flats', (-2, 0, 3, 1, 0), ['knowledge', 'secrecy', 'solitude'], ['legends', 'rift', 'magic'], ['gossip', 'money'],
    ['item.black_coffee', 'item.folklore_book', 'item.cute_charm'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['not_at_work', 'slow']}, tags=['heroine', 'staff', 'night'])
schedule('agnes_moreau', [
    ('all', 8, 15, 'home', 'sleep'), ('all', 15, 16, 'home', 'wash'), ('all', 16, 17, U + 'latte', 'meal'),
    ('wks', 17, 19, U + 'mistlamp_street', 'leisure'), ('wks', 19, 24, C + 'forbidden_stacks', 'work'), ('wks', 0, 4, C + 'forbidden_stacks', 'work'),
    ('wks', 4, 5, U + 'moonlight_mart', 'meal'), ('wks', 5, 8, 'home', 'leisure'),
    ('sun', 17, 24, 'home', 'leisure'), ('sun', 0, 8, 'home', 'leisure')], default=('home', 'sleep'))

npc('sofia_crawford', '蘇菲亞・克勞福德', 'Sofia Crawford', '雪豹獸人族的助教', 'the snow-leopard teaching assistant',
    '很高，肩膀很寬，灰白斑紋的毛從耳朵一路延伸到後頸，長尾巴的尾端總是在輕輕晃。身上有松針和雨的味道。她看你的時候，鼻子會先動一下。',
    26, C + 'grad_apartments', (0, 2, 1, 2, 2), ['protection', 'nature', 'honesty'], ['beasts', 'nature', 'fighting'], ['city', 'money'],
    ['item.smoked_jerky', 'item.wildflowers', 'item.leather_gloves'], ['item.cute_charm'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': ['not_at_work']}, tags=['heroine', 'staff', 'ranger'],
    combat=fighter(4, 38, 15, 3, ('sofia_claws', '利爪', 'claws', 6, '1d8+3', 'slashing'), ('sofia_spear', '巡林長矛', 'ranger spear', 6, '1d10+2', 'piercing')))
schedule('sofia_crawford', [
    ('all', 0, 5, 'home', 'sleep'), ('all', 5, 6, C + 'track', 'leisure'), ('all', 6, 7, 'home', 'wash'),
    ('mwf', 7, 12, C + 'beast_park', 'work'), ('mwf', 12, 13, C + 'cafeteria', 'meal'), ('mwf', 13, 18, C + 'beast_park', 'work'),
    ('tt', 7, 18, MB + 'ranger_station', 'work'), ('sat', 7, 16, MB + 'conservation', 'work'),
    ('wk', 18, 19, U + 'calorie_buffet', 'meal'), ('wk', 19, 22, 'home', 'leisure'), ('wk', 22, 24, 'home', 'rest'),
    ('sat', 16, 18, PT + 'silver_badge', 'meal'), ('sat', 18, 24, 'home', 'leisure'),
    ('sun', 7, 12, MB + 'oak_camp', 'leisure'), ('sun', 12, 24, 'home', 'leisure')])

npc('serena_vesper', '瑟琳娜・維斯珀', 'Serena Vesper', '指甲沾著油彩的提夫林', 'the tiefling with paint on her nails',
    '酒紅色的皮膚，角上套著兩個銀環，黑色長髮隨便地夾起來。指甲邊緣永遠有一點沒洗掉的油彩。她說話很慢，慢到你會以為她在等你說錯什麼。',
    25, PT + 'lofts', (2, 0, 2, -1, 2), ['beauty', 'freedom', 'truth'], ['art', 'music', 'magic'], ['money', 'faith'],
    ['item.sketchbook', 'item.cocktail_bitters', 'item.vinyl_record'], ['item.instant_noodles'],
    romance={'pace': 'quick', 'exclusive': False, 'boundaries': []}, tags=['heroine', 'student', 'artist'])
schedule('serena_vesper', [
    ('all', 3, 10, 'home', 'sleep'), ('all', 10, 11, 'home', 'wash'), ('all', 11, 12, U + 'latte', 'meal'),
    ('tt', 12, 17, C + 'lecture_hall', 'study'), ('mwf', 12, 17, C + 'student_center', 'work'),
    ('wk', 17, 19, C + 'student_center', 'leisure'), ('wk', 19, 20, PT + 'silver_badge', 'meal'),
    ('fs', 20, 24, PT + 'livehouse', 'social'), ('fs', 0, 3, PT + 'livehouse', 'social'),
    ('wed', 20, 24, 'home', 'work'), ('wed', 0, 3, 'home', 'work'),
    ('mon', 20, 24, PT + 'silver_badge', 'social'), ('tue', 20, 24, 'home', 'leisure'), ('thu', 20, 24, 'home', 'work'),
    ('sun', 12, 19, PT + 'warehouse_row', 'leisure'), ('sun', 19, 24, 'home', 'leisure')], default=('home', 'leisure'))

npc('vivian_hsu', '薇薇安・許', 'Vivian Hsu', '戴降噪耳機的新生', 'the first-year in noise-cancelling headphones',
    '很白，白到在日光燈下有點透明。大號降噪耳機、黑色連帽外套、帽子拉得很低。她總是坐在最後一排靠窗的位置——窗簾拉起來的那一扇。',
    19, C + 'north_dorm', (-3, 1, 2, 1, -2), ['privacy', 'honesty', 'art'], ['music', 'legends', 'studies'], ['gossip', 'fighting'],
    ['item.vinyl_record', 'item.blood_pack', 'item.black_coffee'], ['item.garlic_bread'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['private', 'slow']}, tags=['heroine', 'student', 'freshman', 'night'])
schedule('vivian_hsu', [
    ('all', 6, 13, 'home', 'sleep'), ('all', 13, 14, 'home', 'wash'), ('wk', 14, 15, U + 'moonlight_mart', 'meal'),
    ('wk', 15, 18, C + 'soul_forensics', 'study'), ('wk', 18, 21, C + 'library', 'study'), ('wk', 21, 22, U + 'moonlight_mart', 'meal'),
    ('mw', 22, 24, 'home', 'leisure'), ('tt', 22, 24, C + 'lakeside_walk', 'leisure'), ('wk', 0, 6, 'home', 'leisure'),
    ('fri', 22, 24, PT + 'livehouse', 'leisure'), ('we', 14, 20, 'home', 'leisure'), ('we', 20, 24, U + 'mistlamp_street', 'leisure'), ('we', 0, 6, 'home', 'leisure')])

npc('evelyn_hart', '伊芙琳・哈特', 'Evelyn Hart', '幻術系的年輕副教授', 'the young associate professor of illusion',
    '剪裁俐落的深灰色西裝外套，頭髮盤得一絲不苟，講台上的聲音冷得像冷氣出風口。然後你注意到她的外套口袋裡插著一雙免洗筷，袖口沾著一點咖哩。',
    29, CE + 'tower_flats', (0, 0, 3, 3, 1), ['truth', 'learning', 'ethics'], ['magic', 'studies', 'art'], ['gossip'],
    ['item.bento', 'item.black_coffee', 'item.folklore_book'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['not_at_work', 'private']}, tags=['heroine', 'faculty'])
schedule('evelyn_hart', [
    ('all', 1, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('wk', 8, 9, CE + 'latte', 'meal'),
    ('mwf', 9, 12, C + 'lecture_hall', 'work'), ('tt', 9, 12, C + 'student_center', 'work'), ('wk', 12, 13, C + 'cafeteria', 'meal'),
    ('wk', 13, 19, C + 'student_center', 'work'), ('wk', 19, 20, U + 'moonlight_mart', 'meal'), ('wk', 20, 24, 'home', 'work'), ('wk', 0, 1, 'home', 'work'),
    ('sat', 10, 14, CE + 'mall', 'leisure'), ('sat', 14, 18, CE + 'latte', 'work'), ('sat', 18, 24, 'home', 'leisure'),
    ('sun', 10, 24, 'home', 'rest')])

npc('nora_baker', '諾拉・貝克', 'Nora Baker', '圍裙上有麵粉的烘焙社社長', 'the baking-club president with flour on her apron',
    '圓臉，笑起來有酒窩，耳後有一小片珍珠色的鱗。圍裙上永遠有麵粉，身上有奶油和海鹽的味道。她哼歌的時候，整間教室都會安靜下來聽。',
    21, C + 'south_dorm', (3, 3, 1, 0, 0), ['care', 'joy', 'craft'], ['food', 'sea', 'music'], ['city'],
    ['item.sea_salt_caramel', 'item.honey_jar', 'item.wildflowers'], ['item.instant_noodles'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'student', 'baker'])
schedule('nora_baker', [
    ('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('wk', 7, 9, C + 'alchemy_hall', 'work'),
    ('wk', 9, 12, C + 'lecture_hall', 'study'), ('wk', 12, 13, C + 'cafeteria', 'meal'), ('wk', 13, 16, C + 'alchemy_hall', 'study'),
    ('mwf', 16, 19, C + 'alchemy_hall', 'social'), ('tt', 16, 19, U + 'latte', 'work'), ('wk', 19, 20, C + 'cafeteria', 'meal'),
    ('wk', 20, 22, C + 'student_center', 'leisure'), ('wk', 22, 24, 'home', 'rest'),
    ('sat', 7, 9, PT + 'fish_market', 'leisure'), ('sat', 9, 14, LK + 'farm', 'work'), ('sat', 14, 24, 'home', 'leisure'),
    ('sun', 8, 12, LK + 'dock', 'leisure'), ('sun', 12, 24, 'home', 'leisure')])

npc('chloe_sterling', '克洛伊・斯特林', 'Chloe Sterling', '翅膀貼著 OK 繃的妖精', 'the fae with a plaster on her wing',
    '個子很小，挑染成藍色的短髮，破洞牛仔褲，一對半透明的翅膀，其中一片貼著卡通圖案的 OK 繃。講話很快，眼睛轉得更快——她看你一眼，就像已經把你標好了價。',
    22, PT + 'lofts', (3, 1, 3, -2, 3), ['freedom', 'fun', 'loyalty'], ['music', 'gossip', 'city'], ['faith', 'studies'],
    ['item.guitar_picks', 'item.craft_beer', 'item.fried_chicken'], ['item.folklore_book'],
    romance={'pace': 'quick', 'exclusive': False, 'boundaries': []}, tags=['heroine', 'student', 'musician', 'broker'],
    combat=fighter(3, 22, 14, 4, ('chloe_knife', '彈簧刀', 'flick knife', 6, '1d4+3', 'piercing'), ('chloe_dust', '妖精塵', 'fae dust', 5, '1d6', 'arcane')))
schedule('chloe_sterling', [
    ('all', 4, 11, 'home', 'sleep'), ('all', 11, 12, 'home', 'wash'), ('wk', 12, 13, U + 'calorie_buffet', 'meal'),
    ('tt', 13, 16, C + 'lecture_hall', 'study'), ('mwf', 13, 16, R + 'alley', 'work'), ('wk', 16, 19, R + 'track_two', 'work'),
    ('wk', 19, 20, PT + 'silver_badge', 'meal'), ('tf', 20, 24, PT + 'livehouse', 'work'), ('tf', 0, 4, PT + 'livehouse', 'social'),
    ('mon', 20, 24, R + 'alley', 'social'), ('sun', 13, 18, U + 'mistlamp_street', 'leisure'), ('sun', 18, 24, 'home', 'leisure')], default=('home', 'leisure'))

npc('elena_valentine', '艾琳娜・瓦倫丁', 'Elena Valentine', '研究怪談的優雅學姐', 'the elegant senior who studies folklore',
    '深綠色的長洋裝，珍珠耳環，手上永遠拿著一本筆記本。舉止優雅得像從舊照片裡走出來，說話溫和有禮。她的手腕上有一道很細的疤，她從來不用東西遮。',
    23, ST + 'valentine_house', (0, 1, 3, 2, 1), ['knowledge', 'duty', 'family'], ['legends', 'faith', 'art'], ['money'],
    ['item.folklore_book', 'item.beeswax_candle', 'item.wildflowers'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['private']}, tags=['heroine', 'student', 'noble'])
schedule('elena_valentine', [
    ('all', 0, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('all', 8, 9, 'home', 'meal'),
    ('wk', 9, 12, C + 'library', 'study'), ('wk', 12, 13, U + 'latte', 'meal'), ('mwf', 13, 17, C + 'library', 'study'),
    ('tt', 13, 17, C + 'student_center', 'social'), ('wk', 17, 19, ST + 'cathedral', 'leisure'), ('wk', 19, 24, 'home', 'study'),
    ('sat', 10, 16, C + 'forbidden_stacks', 'study'), ('sat', 16, 24, 'home', 'leisure'), ('sun', 9, 12, ST + 'cathedral', 'leisure'), ('sun', 12, 24, 'home', 'study')])

npc('mira_kovac', '米拉・科瓦奇', 'Mira Kovač', '陶瓷關節的構裝人偶新生', 'the first-year construct with porcelain joints',
    '一張很精緻的臉，關節處是白瓷和黃銅，眼睛的光圈會隨著她的心情縮放。她走路很穩，坐得很直，看到新東西時會歪頭，像在把它存檔。',
    21, C + 'north_dorm', (1, 2, 3, 3, 0), ['curiosity', 'honesty', 'freedom'], ['food', 'machines', 'studies'], [],
    ['item.fried_chicken', 'item.croissant', 'item.cute_charm'], [],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'student', 'freshman', 'construct'])
schedule('mira_kovac', [
    ('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, C + 'track', 'leisure'), ('all', 7, 8, 'home', 'wash'),
    ('wk', 8, 9, C + 'cafeteria', 'meal'), ('wk', 9, 12, C + 'lecture_hall', 'study'), ('wk', 12, 13, C + 'cafeteria', 'meal'),
    ('wk', 13, 17, C + 'forge', 'study'), ('wk', 17, 19, U + 'mistlamp_street', 'leisure'), ('wk', 19, 20, U + 'calorie_buffet', 'meal'),
    ('wk', 20, 24, C + 'library', 'study'), ('we', 9, 12, CE + 'mall', 'leisure'), ('we', 12, 13, CE + 'mall', 'meal'),
    ('we', 13, 18, CE + 'plaza', 'leisure'), ('we', 18, 24, 'home', 'leisure')])

npc('eve_rossi', '夏娃・羅西', 'Eve Rossi', '「銀牌」的老闆娘', 'the owner of the Silver Badge',
    '捲起袖子的白襯衫，手臂上有一道長長的舊疤，頭髮隨便綁在腦後。炒鍋在她手裡像沒有重量。她不太笑，可是你吃完的盤子她都看在眼裡。',
    29, PT + 'silver_badge', (1, 2, 0, 2, 2), ['loyalty', 'care', 'justice'], ['food', 'fighting', 'city'], ['faith'],
    ['item.craft_beer', 'item.smoked_jerky', 'item.honey_jar'], ['item.cute_charm'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': ['not_at_work']}, tags=['heroine', 'townsfolk', 'hunter'],
    combat=fighter(5, 44, 16, 2, ('eve_cleaver', '剁刀', 'cleaver', 7, '1d8+4', 'slashing'), ('eve_crossbow', '舊獵弩', 'old hunting crossbow', 6, '1d10+2', 'piercing')))
schedule('eve_rossi', [
    ('all', 4, 11, 'home', 'sleep'), ('all', 11, 12, 'home', 'wash'), ('all', 12, 14, PT + 'fish_market', 'work'),
    ('tf', 14, 17, 'home', 'work'), ('tf', 17, 24, 'home', 'work'), ('tf', 0, 4, 'home', 'work'),
    ('mon', 14, 20, CE + 'guild', 'social'), ('mon', 20, 24, 'home', 'leisure'), ('sun', 14, 20, LK + 'farm', 'social'), ('sun', 20, 24, 'home', 'leisure')], default=('home', 'rest'))

npc('carmen_reyes', '卡門・雷耶斯', 'Carmen Reyes', '鏽齒巷的密醫', 'the back-alley doctor of Rust Tooth',
    '暗紅色的皮膚，額頭上一對短短的角被磨平了，嘴裡叼著草本捲煙。白袍底下是皮夾克。她罵人的時候手很穩，縫合的時候嘴不停。',
    28, R + 'clinic', (0, 1, 2, 1, 3), ['care', 'freedom', 'honesty'], ['magic', 'city', 'fighting'], ['faith'],
    ['item.herbal_cigarettes', 'item.black_coffee', 'item.craft_beer'], ['item.wildflowers'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': ['not_at_work']}, tags=['heroine', 'townsfolk', 'doctor'])
schedule('carmen_reyes', [
    ('all', 6, 13, 'home', 'sleep'), ('all', 13, 14, 'home', 'wash'), ('all', 14, 15, R + 'alley', 'meal'),
    ('wks', 15, 24, 'home', 'work'), ('wks', 0, 4, 'home', 'work'), ('wks', 4, 6, R + 'alley', 'leisure'),
    ('sun', 15, 20, PT + 'silver_badge', 'social'), ('sun', 20, 24, 'home', 'leisure')], default=('home', 'rest'))

npc('phoebe_green', '菲比・格林', 'Phoebe Green', '開舊皮卡的農場主', 'the farmer with the old pickup',
    '曬成蜂蜜色的皮膚，尖耳朵上別著一支鉛筆，工作褲的口袋裡永遠有種子。笑聲很大，會先拍你的背再跟你打招呼。身上有青草和蜂蠟的味道。',
    26, LK + 'farm', (2, 3, 1, 1, 1), ['nature', 'family', 'honesty'], ['nature', 'beasts', 'food'], ['city'],
    ['item.beeswax_candle', 'item.croissant', 'item.leather_gloves'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'townsfolk', 'farmer'])
schedule('phoebe_green', [
    ('all', 21, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 6, 'home', 'wash'), ('all', 6, 12, 'home', 'work'),
    ('all', 12, 13, 'home', 'meal'), ('mwf', 13, 17, PT + 'fish_market', 'work'), ('tt', 13, 17, U + 'mistlamp_street', 'work'),
    ('wk', 17, 19, 'home', 'work'), ('wk', 19, 21, 'home', 'leisure'),
    ('sat', 13, 18, LK + 'road', 'work'), ('sat', 18, 21, PT + 'silver_badge', 'social'), ('sun', 13, 21, 'home', 'leisure')])

npc('lucia_montero', '露西婭・蒙特羅', 'Lucía Montero', '袖口磨破的見習神官', 'the novice priest with frayed cuffs',
    '白色的見習神官袍，袖口磨得起毛，深褐色的頭髮編成一條辮子。她對每個人都笑，笑得很用力。如果你仔細看，會發現她咬過的指甲。',
    22, ST + 'cathedral', (2, 3, 1, 2, -1), ['faith', 'care', 'justice'], ['faith', 'city', 'food'], ['money'],
    ['item.beeswax_candle', 'item.croissant', 'item.lip_balm'], ['item.craft_beer'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['private', 'not_at_work']}, tags=['heroine', 'townsfolk', 'clergy'])
schedule('lucia_montero', [
    ('all', 22, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 7, 'home', 'work'), ('all', 7, 8, 'home', 'meal'),
    ('wks', 8, 13, ST + 'relief', 'work'), ('wks', 13, 14, ST + 'relief', 'meal'), ('wks', 14, 17, ST + 'downhill', 'work'),
    ('wks', 17, 19, 'home', 'work'), ('wks', 19, 20, 'home', 'meal'), ('wks', 20, 22, 'home', 'leisure'),
    ('sun', 8, 13, 'home', 'work'), ('sun', 13, 17, U + 'mistlamp_street', 'leisure'), ('sun', 17, 22, 'home', 'work')])

# ════════════════ the supporting cast ════════════════

def extra(nid, zh, en, epi_zh, epi_en, desc, age, home, pers, values, interests, likes, sched, tags=(), importance='ordinary', default=('home', 'rest'), combat=None, dislikes=()):
    npc(nid, zh, en, epi_zh, epi_en, desc, age, home, pers, values, interests, list(dislikes), likes, importance=importance, tags=tags, combat=combat)
    schedule(nid, sched, default)


STUDENT_WEEK = lambda study, meal, eve, home_eve='leisure': [
    ('all', 1, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('wk', 8, 9, C + 'cafeteria', 'meal'), ('wk', 9, 12, study, 'study'),
    ('wk', 12, 13, meal, 'meal'), ('wk', 13, 17, study, 'study'), ('wk', 17, 19, eve, 'leisure'), ('wk', 19, 20, meal, 'meal'),
    ('wk', 20, 24, 'home', home_eve), ('we', 10, 13, U + 'mistlamp_street', 'leisure'), ('we', 13, 18, eve, 'leisure'), ('we', 18, 24, 'home', 'leisure')]

extra('jay_huang', '黃家杰', 'Jay Huang', '熱血過頭的新生', 'the over-eager first-year',
      '寸頭，運動外套拉鍊拉到下巴，講話音量永遠比需要的大一級。第一天就加入了三個社團，第二天就忘了是哪三個。', 19, C + 'north_dorm',
      (3, 2, 1, -2, 3), ['friendship', 'strength'], ['fighting', 'food', 'games'], ['item.fried_chicken', 'item.energy_drink'],
      STUDENT_WEEK(C + 'lecture_hall', C + 'cafeteria', C + 'duel_arena'), tags=['student', 'freshman', 'roommate_candidate'])
extra('lian_sylvaine', '莉安・席凡', 'Lian Sylvaine', '半夜練琴的精靈學姐', 'the elf senior who practises at midnight',
      '淺金色長髮綁成低馬尾，手指很長，總是背著一個小提琴盒。說話溫柔，但如果你在她練琴時開門，她會用眼神殺了你。', 23, C + 'north_dorm',
      (-1, 1, 1, 2, 0), ['beauty', 'craft'], ['music', 'art'], ['item.vinyl_record', 'item.herb_tea'],
      STUDENT_WEEK(C + 'student_center', C + 'cafeteria', C + 'lakeside_walk', 'work'), tags=['student', 'roommate_candidate'])
extra('duoduo_bramble', '朵朵', 'Duoduo', '很會吃的熊獸人', 'the bear-kin who loves to eat',
      '圓滾滾的熊耳朵，毛絨絨的手臂，背包裡永遠有零食。笑起來整張臉皺在一起，人緣好到連舍監都會偷偷留宵夜給她。', 19, C + 'north_dorm',
      (2, 3, 0, 0, 0), ['friendship', 'joy'], ['food', 'beasts', 'gossip'], ['item.honey_jar', 'item.fried_chicken', 'item.croissant'],
      STUDENT_WEEK(C + 'beast_park', U + 'calorie_buffet', U + 'mistlamp_street'), tags=['student', 'freshman', 'roommate_candidate'])
extra('simon_clay', '賽門・克萊', 'Simon Clay', '完美主義的學生會長', 'the perfectionist student-council president',
      '西裝外套、髮膠、公關笑容。每句話都像寫過三次草稿。你很難想像他睡覺的樣子。', 22, C + 'south_dorm',
      (2, 0, 0, 3, 1), ['order', 'ambition'], ['city', 'studies'], ['item.black_coffee'],
      STUDENT_WEEK(C + 'student_center', C + 'cafeteria', C + 'admin', 'work'), tags=['student', 'union'])
extra('roderick_flint', '羅德瑞克・弗林特', 'Roderick Flint', '決鬥社社長', 'the duelling-club captain',
      '龍裔，比凱拉高一個頭，金色的鱗片打磨得發亮。很愛笑，很愛拍人肩膀，也很愛提醒大家誰才是社長。', 22, C + 'south_dorm',
      (2, 1, 0, 1, 3), ['strength', 'ambition'], ['fighting', 'machines'], ['item.energy_drink', 'item.fried_chicken'],
      STUDENT_WEEK(C + 'duel_arena', C + 'cafeteria', C + 'duel_arena', 'leisure'), tags=['student', 'duelist'],
      combat=fighter(4, 36, 16, 1, ('roderick_sword', '決鬥劍', 'duelling sword', 6, '1d8+3', 'slashing')))
extra('auntie_huang', '黃阿姨', 'Auntie Huang', '南棟宿舍的舍監', 'the warden of South Hall',
      '捲髮、老花眼鏡掛在胸前、手上一大串鑰匙。她記得每個住宿生的名字、生日和上次晚歸的時間。', 58, C + 'south_dorm',
      (1, 2, 0, 3, 1), ['order', 'care'], ['gossip', 'food'], ['item.herb_tea', 'item.croissant'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('all', 7, 22, 'home', 'work'), ('all', 22, 24, 'home', 'rest')], tags=['staff'])
extra('bull_lee', '老李', 'Old Lee', '學餐打菜的牛頭人', 'the minotaur who serves at the cafeteria',
      '兩支彎角上綁著防燙的布套，圍裙大得像帆。打菜的時候會默默多給一勺，被抓到就說手滑。', 47, U + 'flats',
      (0, 3, 0, 2, 0), ['care', 'craft'], ['food'], ['item.craft_beer'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 6, 'home', 'wash'), ('wks', 6, 20, C + 'cafeteria', 'work'), ('wks', 20, 21, 'home', 'meal'),
       ('sun', 6, 21, 'home', 'rest')], tags=['staff'])
for pid, zh, en, epi, epi_en, desc, age, loc, interests in [
    ('prof_price', '奧斯汀・普萊斯', 'Austin Price', '塑能系的嚴厲教授', 'the strict professor of evocation', '灰色平頭，袖子永遠捲到手肘，講台上從不坐下。他的考卷全校最難，評分全校最公平。', 54, C + 'forge', ['magic', 'fighting']),
    ('prof_hall', '霍爾教授', 'Professor Hall', '愛講冷笑話的老教授', 'the old professor with the terrible jokes', '白鬍子，毛背心，講完冷笑話會自己先笑。教了四十年死靈法醫，說最好的老師是屍體，因為它們不會遲到。', 70, C + 'soul_forensics', ['legends', 'studies']),
    ('prof_martinez', '馬丁內斯教授', 'Professor Martínez', '咖啡成癮的占星教授', 'the caffeine-dependent astrologer', '五十多歲，捲髮裡插著兩支筆，桌上永遠有三杯喝到一半的咖啡。她說預言跟天氣預報一樣，準不準要看你什麼時候問。', 53, C + 'observatory', ['stars', 'studies']),
    ('prof_duncan', '鄧肯教授', 'Professor Duncan', '徒手修機車的矮人教授', 'the dwarf who fixes engines barehanded', '鬍子編成三條辮子，手指粗得像香腸，暴躁得像燒開的水壺。他會罵你一個小時，然後幫你把機車修好。', 112, C + 'forge', ['machines']),
    ('prof_emba', '蘿絲・恩巴教授', 'Professor Rose Emba', '說話很慢的樹精教授', 'the slow-spoken dryad professor', '皮膚像淺色的樹皮，頭髮裡長著小小的葉子。說一句話要很久，但每一句都值得等。', 230, C + 'beast_park', ['beasts', 'nature']),
    ('prof_chen', '陳教授', 'Professor Chen', '煉金系系主任', 'the head of alchemy', '銀灰色短髮，金框眼鏡，笑容很標準。她跟瑪格麗特長得很像，但她看人的方式完全不一樣。', 51, C + 'alchemy_hall', ['magic', 'city'])]:
    extra(pid, zh, en, epi, epi_en, desc, age, CE + 'tower_flats', (0, 0, 2, 3, 1), ['learning'], interests, ['item.black_coffee'],
          [('all', 0, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('wk', 8, 9, CE + 'latte', 'meal'), ('wk', 9, 12, loc, 'work'), ('wk', 12, 13, C + 'cafeteria', 'meal'),
           ('wk', 13, 18, loc, 'work'), ('wk', 18, 24, 'home', 'leisure'), ('we', 9, 24, 'home', 'leisure')], tags=['faculty'])
extra('clerk_ilvan', '伊凡', 'Ilvan', '註冊組的精靈職員', 'the elf at the registry window', '永遠在午休。據說他從交匯百年就坐在這個窗口，看過的學生比圖書館的書還多。', 340, U + 'flats',
      (-2, 0, 0, 1, -1), ['order'], ['city'], ['item.herb_tea'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 8, 17, C + 'admin', 'work'), ('wk', 17, 24, 'home', 'leisure'), ('we', 8, 24, 'home', 'rest')], tags=['staff'])
extra('guard_wu', '老吳', 'Old Wu', '正門的警衛', 'the guard at the main gate', '肚子比警棍有存在感，手機永遠在播棒球。看起來在睡，但校園裡沒有一件事能逃過他。', 61, U + 'flats',
      (1, 1, 0, 0, 0), ['order'], ['gossip', 'city'], ['item.bento'],
      [('all', 22, 24, 'home', 'sleep'), ('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'meal'), ('all', 7, 12, C + 'main_gate', 'work'),
       ('all', 12, 13, C + 'cafeteria', 'meal'), ('all', 13, 19, C + 'main_gate', 'work'), ('all', 19, 22, 'home', 'leisure')], tags=['staff'])
extra('mart_unit', '月光七號', 'Moonlight Seven', '超商的構裝人偶店員', 'the construct clerk at the mart', '制服燙得很平，名牌寫著「七號」。很有禮貌，會跟你推薦今天的促銷，也會在凌晨三點默默遞給你一包衛生紙。', 34, U + 'moonlight_mart',
      (1, 2, 1, 3, 0), ['order', 'care'], ['food', 'machines'], ['item.engine_part'],
      [('all', 0, 24, U + 'moonlight_mart', 'work')], tags=['townsfolk', 'construct'], default=(U + 'moonlight_mart', 'work'))
extra('rider_tash', '塔希', 'Tash', '跑跑外送員', 'the courier', '龍裔，安全帽上貼滿貼紙，機車後座的保溫箱比她還大。她知道全城每條捷徑，也知道每間店的老闆在跟誰吵架。', 24, U + 'flats',
      (2, 1, 1, -1, 3), ['freedom', 'money'], ['machines', 'gossip', 'food'], ['item.energy_drink'],
      [('all', 3, 10, 'home', 'sleep'), ('all', 10, 14, U + 'mistlamp_street', 'work'), ('all', 14, 18, CE + 'plaza', 'work'), ('all', 18, 23, PT + 'warehouse_row', 'work'), ('all', 23, 24, U + 'moonlight_mart', 'meal'), ('all', 0, 3, 'home', 'leisure')], tags=['townsfolk'])
extra('latte_manager', '安娜', 'Anna', '煉金拿鐵的店長', 'the café manager', '圍裙口袋插著溫度計，笑容是公司訓練過的。下班後她會一個人在後門抽菸，那時候的笑容比較真。', 31, CE + 'tower_flats',
      (1, 1, 0, 2, 0), ['order', 'money'], ['food', 'city'], ['item.croissant'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('wks', 7, 16, U + 'latte', 'work'), ('wks', 16, 24, 'home', 'leisure'), ('sun', 7, 24, 'home', 'rest')], tags=['townsfolk'],
      dislikes=['fighting'])
extra('guild_hilde', '希爾妲', 'Hilde', '冒險者公會的矮人櫃台', 'the dwarf at the guild counter', '紅色的辮子，金屬框眼鏡，一枚一枚蓋章的樣子像在打鐵。第一句話永遠是：「保險買了嗎？」', 88, CE + 'tower_flats',
      (0, 1, 0, 3, 1), ['order', 'justice'], ['fighting', 'city', 'money'], ['item.craft_beer'],
      [('all', 0, 7, 'home', 'sleep'), ('wks', 8, 20, CE + 'guild', 'work'), ('wks', 20, 24, PT + 'silver_badge', 'social'), ('sun', 8, 24, 'home', 'rest')], tags=['townsfolk', 'guild'])
extra('broker_moth', '飛蛾', 'Moth', '二號軌的掮客', 'the broker at Track Two', '瘦得像竹竿，戴著不分晝夜的墨鏡，嗑瓜子的速度跟說謊的速度一樣快。沒人知道他的真名。', 40, R + 'track_two',
      (1, -1, 2, -1, 1), ['money', 'secrecy'], ['city', 'money', 'gossip'], ['item.herbal_cigarettes'],
      [('all', 8, 15, 'home', 'sleep'), ('all', 15, 24, 'home', 'work'), ('all', 0, 8, 'home', 'work')], tags=['rust_tooth'], default=('home', 'work'))
extra('old_wrench', '老扳手', 'Old Wrench', '鏽齒的老闆', 'the boss of Rust Tooth', '矮人，一隻眼睛是黃銅義眼，坐在一張用火車座椅改成的王座上。說話很客氣，客氣得讓人發毛。', 160, R + 'track_two',
      (0, -1, 1, 2, 2), ['power', 'loyalty'], ['money', 'machines'], ['item.craft_beer'],
      [('all', 6, 14, 'home', 'sleep'), ('all', 14, 24, R + 'alley', 'work'), ('all', 0, 6, 'home', 'work')], tags=['rust_tooth'])
extra('pit_bookie', '莊家巴茲', 'Baz the Bookie', '地下拳場的莊家', 'the bookie at the Pit', '金牙，花襯衫，計算機按得比誰都快。他記得每一張欠債的臉。', 45, R + 'fight_pit',
      (2, -1, 0, 1, 2), ['money'], ['fighting', 'money'], ['item.craft_beer'],
      [('all', 6, 16, 'home', 'sleep'), ('all', 16, 24, 'home', 'work'), ('all', 0, 6, 'home', 'work')], tags=['rust_tooth'], default=('home', 'work'))
extra('agent_cohen', '柯恩專員', 'Agent Cohen', '界隙管理局的專員', 'the Rift Authority agent', '深色西裝，識別證掛在胸前，表情像一份蓋了章的公文。他對你很客氣，客氣到你覺得自己被列進了某張表。', 38, CE + 'tower_flats',
      (0, -1, 2, 3, 1), ['order', 'secrecy'], ['rift', 'city'], ['item.black_coffee'],
      [('all', 0, 6, 'home', 'sleep'), ('wk', 7, 9, CE + 'latte', 'meal'), ('wk', 9, 13, CE + 'rift_authority', 'work'), ('mwf', 13, 17, C + 'admin', 'work'),
       ('tt', 13, 17, MB + 'ranger_station', 'work'), ('wk', 17, 22, CE + 'rift_authority', 'work'), ('we', 9, 24, 'home', 'leisure')], tags=['authority'])
extra('clerk_names', '市政廳的戶政員', 'the registry clerk', '市政廳戶政窗口', 'the City Hall registry clerk', '笑容很淡，蓋章很重。如果你說你想改名，她會先問你：「確定嗎？上一個改名的人後悔了三次。」', 44, CE + 'tower_flats',
      (0, 0, 0, 3, 0), ['order'], ['city'], ['item.herb_tea'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 8, 17, CE + 'city_hall', 'work'), ('wk', 17, 24, 'home', 'leisure'), ('we', 8, 24, 'home', 'rest')], tags=['townsfolk'])
extra('bishop_vasquez', '瓦斯克斯主教', 'Bishop Vásquez', '星輝聖堂的主教', 'the bishop of Starlight Cathedral', '白髮，金色聖帶，聲音溫和得像熱牛奶。他對每個人都慈祥，對露西婭特別慈祥——慈祥到她不敢看他的眼睛。', 63, ST + 'cathedral',
      (1, 0, 0, 3, 1), ['faith', 'power'], ['faith', 'city'], ['item.beeswax_candle'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 12, 'home', 'work'), ('all', 12, 13, 'home', 'meal'), ('wk', 13, 17, CE + 'city_hall', 'work'), ('we', 13, 17, 'home', 'work'), ('all', 17, 24, 'home', 'leisure')], tags=['clergy'])
extra('fish_granny', '海妖阿嬤', 'Granny Siren', '漁市場殺魚的海妖', 'the siren who guts fish at the market', '銀白色的頭髮盤成一團，手臂上的鱗片像舊硬幣，一邊殺魚一邊唱歌。她說年輕的時候唱一首歌，能讓整條船轉向。', 81, PT + 'lofts',
      (2, 2, 1, 1, 1), ['family', 'craft'], ['sea', 'food', 'music'], ['item.sea_salt_caramel'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 2, 'home', 'sleep'), ('all', 2, 10, PT + 'fish_market', 'work'), ('all', 10, 14, 'home', 'rest'), ('all', 14, 18, PT + 'pier', 'leisure'), ('all', 18, 21, 'home', 'leisure')], tags=['townsfolk'])
extra('keeper_oriel', '歐瑞爾', 'Oriel', '舊燈塔的守塔人', 'the keeper of the old lighthouse', '鬍子像海草，外套上有鹽漬，話很少。他每天晚上爬上已經不亮的燈塔，坐到天亮。', 72, PT + 'lighthouse',
      (-2, 1, 1, 2, 0), ['duty', 'secrecy'], ['sea', 'legends'], ['item.black_coffee'],
      [('all', 8, 16, 'home', 'sleep'), ('all', 16, 20, PT + 'pier', 'leisure'), ('all', 20, 24, 'home', 'work'), ('all', 0, 8, 'home', 'work')], tags=['townsfolk'], default=('home', 'work'))
extra('recruiter_ash', '灰先生', 'Mr. Ash', '溫和的讀書會主持人', 'the gentle reading-group host', '灰色毛衣，溫和的聲音，總是記得每個人喜歡什麼口味的茶。他主持的讀書會每週四晚上在總圖的討論室，主題永遠是「被遺忘的故事」。', 47, CE + 'tower_flats',
      (2, 2, 2, 2, 0), ['knowledge', 'faith'], ['legends', 'faith', 'stars'], ['item.herb_tea', 'item.folklore_book'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 9, 17, CE + 'latte', 'work'), ('thu', 18, 23, C + 'library', 'social'), ('mwf', 18, 23, 'home', 'leisure'), ('tue', 18, 23, ST + 'cathedral', 'leisure'), ('we', 9, 24, 'home', 'leisure')], tags=['cult'])
extra('grey_dove', '灰鴿', 'Grey Dove', '躲在下坡的女人', 'the woman hiding in Downhill', '剃短的頭髮，外套帽子永遠拉著，左手少了兩根手指。她看每個陌生人的方式，像在估算對方離自己有幾步。', 34, ST + 'downhill',
      (-2, 0, 1, 1, 0), ['survival', 'secrecy'], ['legends', 'rift'], ['item.bento', 'item.herbal_cigarettes'],
      [('all', 6, 13, 'home', 'sleep'), ('all', 13, 15, ST + 'relief', 'meal'), ('all', 15, 24, 'home', 'rest'), ('all', 0, 6, 'home', 'leisure')], tags=['cult', 'defector'])
extra('butler_aldous', '阿道斯', 'Aldous', '瓦倫丁家的老管家', 'the old butler of Valentine House', '燕尾服的領口洗得發白，動作慢而準確。他稱呼艾琳娜「小姐」，稱呼你「客人」，語氣裡聽不出歡迎還是警告。', 76, ST + 'valentine_house',
      (-1, 1, 0, 3, 0), ['duty', 'family', 'secrecy'], ['legends', 'faith'], ['item.herb_tea'],
      [('all', 23, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 23, 'home', 'work')], tags=['noble'])
extra('downhill_kid_pip', '小皮', 'Pip', '下坡的孩子王', 'the leader of the Downhill kids', '半獸人，十二歲，耳朵缺了一角，鞋子是兩隻不同的。他知道下坡每一條巷子，也知道每個大人的秘密。', 12, ST + 'downhill',
      (3, 1, 3, -2, 3), ['friendship', 'freedom'], ['gossip', 'food'], ['item.fried_chicken', 'item.croissant'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 7, 'home', 'sleep'), ('all', 7, 12, ST + 'downhill', 'leisure'), ('all', 12, 14, ST + 'relief', 'meal'), ('all', 14, 21, ST + 'downhill', 'leisure')], tags=['child'])
extra('nurse_okafor', '歐卡佛護理師', 'Nurse Okafor', '醫護中心的護理師', 'the nurse at the Health Centre', '短髮，深色皮膚，制服口袋裡插著三支不同顏色的筆。她處理魔力反噬的速度全校第一，罵人的速度也是。', 35, U + 'flats',
      (1, 2, 0, 3, 1), ['care', 'order'], ['magic', 'food'], ['item.herb_tea', 'item.croissant'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('wk', 7, 19, C + 'infirmary', 'work'), ('wk', 19, 24, 'home', 'leisure'), ('we', 9, 24, 'home', 'rest')], tags=['staff'])
extra('gossip_eye', '「霧燈街的眼睛」', 'the Eye of Mistlamp Street', '總是在拍照的學生', 'the student who is always filming', '口罩、漁夫帽、兩支手機。沒人能證明她就是論壇上那個匿名八卦帳號，但每次有大事，她都剛好在場。', 20, C + 'north_dorm',
      (1, 0, 3, -1, 2), ['truth', 'fun'], ['gossip', 'legends', 'city'], ['item.energy_drink'],
      STUDENT_WEEK(C + 'student_center', U + 'calorie_buffet', U + 'mistlamp_street', 'social'), tags=['student'])
extra('ranger_tobin', '托賓', 'Tobin', '老巡林員', 'the old ranger', '人類，六十歲，一條腿是魔導義肢，走起路來會發出輕輕的嗡聲。他在林帶工作了四十年，說霧是活的，只是不太在乎人。', 60, MB + 'ranger_station',
      (-1, 1, 1, 2, 1), ['nature', 'duty'], ['beasts', 'rift', 'nature'], ['item.smoked_jerky'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 12, MB + 'oak_camp', 'work'), ('all', 12, 21, 'home', 'work')], tags=['ranger'],
      combat=fighter(4, 34, 15, 1, ('tobin_rifle', '以太獵槍', 'aether rifle', 6, '1d10+2', 'piercing')))
extra('captain_mara', '瑪拉船長', 'Captain Mara', '跑外海的船長', 'the captain who runs the outer reefs', '半海妖，皮膚有魚鱗的光澤，菸斗從不離口。她的船叫「第二次機會」，她說第一次已經沉了。', 49, PT + 'lofts',
      (1, 0, 1, 1, 3), ['freedom', 'money'], ['sea', 'money'], ['item.craft_beer'],
      [('all', 20, 24, 'home', 'sleep'), ('all', 0, 4, 'home', 'sleep'), ('all', 4, 17, PT + 'pier', 'work'), ('all', 17, 20, PT + 'silver_badge', 'social')], tags=['townsfolk'])
extra('landlord_kuo', '郭房東', 'Landlord Kuo', '霧燈街公寓的房東', 'the landlord of Mistlamp Flats', '花襯衫、拖鞋、一大串鑰匙。他很愛聊天，尤其愛聊房租要漲的事。', 66, U + 'flats',
      (2, 0, 0, 1, 1), ['money', 'family'], ['money', 'gossip'], ['item.craft_beer'],
      [('all', 0, 7, 'home', 'sleep'), ('all', 7, 22, 'home', 'work'), ('all', 22, 24, 'home', 'rest')], tags=['townsfolk', 'landlord'])
extra('realtor_dawn', '黎明', 'Dawn', '房仲', 'the estate agent', '套裝、高跟鞋、名片永遠準備好。她能把漏水說成「自然採光」，把鬧鬼說成「有故事」。', 32, CE + 'tower_flats',
      (3, 0, 0, 1, 2), ['money', 'ambition'], ['money', 'city'], ['item.oat_latte'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 9, 12, CE + 'mall', 'work'), ('wk', 12, 17, LK + 'road', 'work'), ('wk', 17, 24, 'home', 'leisure'), ('we', 9, 24, 'home', 'leisure')], tags=['townsfolk'])

def SHOPKEEP(loc, a, b, days='all'):
    mid = (a + b) // 2  # a meal at the counter mid-shift
    return [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), (days, a, mid, loc, 'work'), (days, mid, mid + 1, loc, 'meal'), (days, mid + 1, b, loc, 'work')]
extra('buffet_boss', '阿珠姐', 'Big Sister Zhu', '自助餐的老闆娘', 'the buffet owner', '圍裙、袖套、計算機。夾菜的手比電子秤還準，看到瘦巴巴的學生會偷偷多給一塊肉。', 52, U + 'flats',
      (2, 2, 0, 2, 1), ['family', 'care'], ['food', 'gossip'], ['item.herb_tea'], SHOPKEEP(U + 'calorie_buffet', 10, 21), tags=['townsfolk', 'shopkeeper'])
extra('bookseller_tobias', '托比亞斯', 'Tobias', '二手書店的老闆', 'the secondhand-book seller', '精靈，戴著半月形的老花眼鏡，在書堆裡像在自己的巢裡。他記得每一本書是誰賣給他的。', 410, U + 'flats',
      (-1, 1, 3, 1, 0), ['knowledge'], ['legends', 'art'], ['item.folklore_book'], SHOPKEEP(U + 'mistlamp_street', 11, 21), tags=['townsfolk', 'shopkeeper'])
extra('coop_fish', '小魚', 'Little Fish', '合作社的工讀生', 'the co-op student worker', '大二，半妖精，頭上夾著三個鯊魚夾。結帳的時候會順便推薦你哪個社團最好混。', 20, C + 'south_dorm',
      (2, 1, 1, 0, 1), ['fun', 'money'], ['gossip', 'games'], ['item.energy_drink'], SHOPKEEP(C + 'student_center', 9, 18, 'wks') + [('all', 18, 24, 'home', 'leisure')], tags=['student', 'shopkeeper'])
extra('barista_kai', '阿凱', 'Kai', '旗艦店的咖啡師', 'the flagship barista', '龍裔，手臂上的鱗片被蒸汽燙成了漂亮的銅色。拉花的時候很專心，專心到聽不見你點了什麼。', 26, CE + 'tower_flats',
      (1, 1, 1, 2, 0), ['craft'], ['food', 'music'], ['item.vinyl_record'], SHOPKEEP(CE + 'latte', 7, 19) + [('all', 19, 24, 'home', 'leisure')], tags=['townsfolk', 'shopkeeper'])
extra('mall_clerk_ming', '明華', 'Ming-hua', '百貨公司的樓管', 'the department-store floor manager', '套裝、耳麥、永遠在用對講機說「收到」。她能在三秒內告訴你任何東西在幾樓。', 37, CE + 'tower_flats',
      (1, 0, 0, 3, 1), ['order'], ['money', 'city'], ['item.oat_latte'], SHOPKEEP(CE + 'mall', 10, 22) + [('all', 22, 24, 'home', 'rest')], tags=['townsfolk', 'shopkeeper'])
extra('dock_gus', '老古', 'Old Gus', '碼頭的船夫', 'the boatman at the dock', '戴斗笠的半獸人，牙齒少了兩顆，船槳磨得發亮。渡你去湖心小島的時候一句話也不說，回來的時候會問你看見了什麼。', 68, LK + 'road',
      (-1, 1, 1, 1, 0), ['duty'], ['sea', 'legends'], ['item.craft_beer'], SHOPKEEP(LK + 'dock', 7, 19), tags=['townsfolk'])

# ── who knows whom ──
TIES = [
    ('charlotte_lin', 'simon_clay', 'colleague', {'respect': 30, 'familiarity': 50, 'affection': 5}),
    ('charlotte_lin', 'chloe_sterling', 'rival', {'familiarity': 30, 'trust': -20, 'affection': -5}),
    ('margaret_chen', 'prof_chen', 'family', {'familiarity': 80, 'trust': -10, 'affection': 20, 'respect': 30}),
    ('margaret_chen', 'nora_baker', 'rival', {'familiarity': 45, 'affection': 15, 'trust': 10}),
    ('kyra_vance', 'roderick_flint', 'rival', {'familiarity': 50, 'respect': 20, 'affection': -10}),
    ('kyra_vance', 'sofia_crawford', 'friend', {'familiarity': 30, 'affection': 15, 'trust': 5}),
    ('kyra_vance', 'prof_duncan', 'mentor', {'familiarity': 50, 'respect': 40, 'affection': 20}),
    ('agnes_moreau', 'elena_valentine', 'colleague', {'familiarity': 45, 'trust': 5, 'respect': 25}),
    ('sofia_crawford', 'ranger_tobin', 'mentor', {'familiarity': 70, 'respect': 50, 'affection': 40, 'trust': 50}, {'familiarity': 70, 'respect': 70, 'affection': 50, 'trust': 60}),
    ('sofia_crawford', 'prof_emba', 'colleague', {'familiarity': 60, 'respect': 40, 'affection': 25}),
    ('serena_vesper', 'evelyn_hart', 'mentor', {'familiarity': 60, 'affection': 20, 'trust': -10, 'attraction': 15}),
    ('serena_vesper', 'chloe_sterling', 'friend', {'familiarity': 55, 'affection': 35, 'trust': 25}),
    ('vivian_hsu', 'prof_hall', 'mentor', {'familiarity': 30, 'respect': 40, 'affection': 20}),
    ('evelyn_hart', 'prof_price', 'colleague', {'familiarity': 50, 'respect': 30}),
    ('nora_baker', 'fish_granny', 'family', {'familiarity': 90, 'affection': 70, 'trust': 70}),
    ('nora_baker', 'phoebe_green', 'friend', {'familiarity': 40, 'affection': 30, 'trust': 25}),
    ('chloe_sterling', 'broker_moth', 'colleague', {'familiarity': 50, 'trust': -15}),
    ('chloe_sterling', 'old_wrench', 'colleague', {'familiarity': 40, 'trust': -30, 'respect': 20}),
    ('elena_valentine', 'butler_aldous', 'family', {'familiarity': 95, 'affection': 50, 'trust': 40}),
    ('elena_valentine', 'recruiter_ash', 'colleague', {'familiarity': 35, 'trust': -20}),
    ('mira_kovac', 'mart_unit', 'friend', {'familiarity': 40, 'affection': 30, 'trust': 30}),
    ('eve_rossi', 'phoebe_green', 'friend', {'familiarity': 85, 'affection': 60, 'trust': 55}),
    ('eve_rossi', 'guild_hilde', 'friend', {'familiarity': 70, 'affection': 30, 'trust': 40}),
    ('eve_rossi', 'carmen_reyes', 'friend', {'familiarity': 55, 'affection': 30, 'trust': 35}),
    ('carmen_reyes', 'grey_dove', 'friend', {'familiarity': 40, 'trust': 30, 'affection': 15}),
    ('carmen_reyes', 'lucia_montero', 'rival', {'familiarity': 25, 'trust': -10, 'attraction': 10}),
    ('lucia_montero', 'bishop_vasquez', 'mentor', {'familiarity': 80, 'respect': 20, 'trust': -25, 'affection': 5}),
    ('lucia_montero', 'downhill_kid_pip', 'friend', {'familiarity': 70, 'affection': 60, 'trust': 50}),
    ('phoebe_green', 'agent_cohen', 'rival', {'familiarity': 30, 'trust': -40, 'affection': -30}),
    ('jay_huang', 'duoduo_bramble', 'friend', {'familiarity': 20, 'affection': 15}),
    ('captain_mara', 'fish_granny', 'friend', {'familiarity': 70, 'affection': 40, 'trust': 50}),
]
for a, b, typ, vals, *back in TIES:
    P.add('social_tie', {'id': f'tie.{a}.{b}', 'a': f'npc.{a}', 'b': f'npc.{b}', 'type': typ, 'values': vals, **({'b_to_a': back[0]} if back else {})})

# ── institutions ──
def faction(fid, zh, en, desc, members, ranks):
    P.add('faction', {'id': f'faction.{fid}', 'name_key': s(f'faction.{fid}.name', zh, en), 'description_key': s(f'faction.{fid}.desc', desc),
                      'members': [f'npc.{m}' for m in members], 'initial': 0,
                      'ranks': [{'min': mn, 'name_key': s(f'faction.{fid}.rank.{rid}', rz, re)} for mn, rid, rz, re in ranks]})


faction('academy', '聖羅蘭魔大', 'St. Laurent University', '你的學校：學業、獎學金、校譽，還有它不想讓外人知道的地下室。',
        ['charlotte_lin', 'margaret_chen', 'kyra_vance', 'agnes_moreau', 'sofia_crawford', 'serena_vesper', 'vivian_hsu', 'evelyn_hart', 'nora_baker', 'elena_valentine', 'mira_kovac',
         'simon_clay', 'auntie_huang', 'bull_lee', 'prof_price', 'prof_hall', 'prof_martinez', 'prof_duncan', 'prof_emba', 'prof_chen', 'clerk_ilvan', 'guard_wu', 'nurse_okafor'],
        [(-50, 'expelled', '留校察看', 'on final warning'), (-15, 'probation', '被記點', 'on probation'), (0, 'student', '學生', 'student'),
         (20, 'promising', '有前途', 'promising'), (45, 'distinguished', '風雲人物', 'distinguished'), (75, 'fellow', '傳奇', 'a legend')])
faction('seamist', '海霧市', 'Seamist City', '這座城對你的印象：鄰居、店家、街坊和網路上的評價。',
        ['eve_rossi', 'phoebe_green', 'rider_tash', 'latte_manager', 'fish_granny', 'keeper_oriel', 'captain_mara', 'landlord_kuo', 'realtor_dawn', 'mart_unit', 'clerk_names',
         'buffet_boss', 'bookseller_tobias', 'barista_kai', 'mall_clerk_ming', 'dock_gus'],
        [(-50, 'notorious', '惡名昭彰', 'notorious'), (-15, 'suspect', '風評不佳', 'talked about'), (0, 'stranger', '陌生人', 'a stranger'),
         (20, 'regular', '熟面孔', 'a regular'), (45, 'local', '在地人', 'a local'), (75, 'beloved', '大家的寶', 'beloved')])
faction('guild', '冒險者公會', 'Adventurers\' Guild', '合法委託：找貓、護送、討伐、調查。信用是一點一點累積的。', ['guild_hilde', 'eve_rossi'],
        [(-50, 'banned', '拒絕往來', 'banned'), (0, 'unranked', '無等級', 'unranked'), (15, 'bronze', '銅牌', 'bronze'), (40, 'silver', '銀牌', 'silver'), (75, 'gold', '金牌', 'gold')])
faction('rust_tooth', '鏽齒', 'Rust Tooth', '黑市聯合。這裡的名聲不寫在紙上，寫在別人看你的眼神裡。', ['old_wrench', 'broker_moth', 'pit_bookie', 'carmen_reyes', 'chloe_sterling'],
        [(-50, 'marked', '被盯上', 'marked'), (-15, 'unwelcome', '不受歡迎', 'unwelcome'), (0, 'outsider', '外人', 'an outsider'), (20, 'known', '有門路', 'connected'), (50, 'trusted', '自己人', 'one of us')])
faction('starlight', '星輝教廷', 'Starlight Church', '主流宗教。行善、權力和沉默。', ['bishop_vasquez', 'lucia_montero'],
        [(-50, 'heretic', '異端', 'heretic'), (-15, 'doubted', '被懷疑', 'doubted'), (0, 'layperson', '平信徒', 'layperson'), (25, 'faithful', '虔誠', 'faithful'), (60, 'blessed', '蒙福', 'blessed')])
faction('authority', '界隙管理局', 'Rift Authority', '管裂隙、發執照、寫報告。對你的檔案越厚，你越應該擔心。', ['agent_cohen'],
        [(-50, 'wanted', '通緝', 'wanted'), (-15, 'flagged', '被列管', 'flagged'), (0, 'citizen', '一般市民', 'a citizen'), (25, 'cooperative', '配合', 'cooperative'), (60, 'trusted', '信任', 'trusted')])

P.emit()
