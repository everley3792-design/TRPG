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
          ('gossip', '學院閒話', 'college gossip', ['gathering', 'social']), ('food', '吃食', 'food', ['food']),
          ('music', '音樂', 'music', ['tavern']), ('art', '藝術', 'art', ['gathering']), ('machines', '以太機械', 'machines', ['workbench']),
          ('beasts', '奇獸', 'beasts', ['garden', 'forest']), ('nature', '花草與農事', 'plants and farming', ['garden', 'plants']),
          ('money', '錢', 'money', ['shops']), ('faith', '信仰', 'faith', ['shrine']), ('legends', '傳說與怪談', 'legends and ghost stories', ['archive']),
          ('city', '城市與政治', 'the city and politics', ['office']), ('fighting', '決鬥與戰鬥', 'duelling and fighting', ['training']),
          ('stars', '星象與預言', 'stars and prophecy', ['stargaze']), ('games', '棋牌與桌上遊戲', 'board games', ['social']),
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

npc('charlotte_lin', '夏洛特・林', 'Charlotte Lin', '戴黑框眼鏡的學生會財務', 'the Union treasurer in black-rimmed glasses',
    '黑框眼鏡，襯衫釦到最上面一顆，袍子底下夾著一本帳簿。她走路很快，像每一分鐘都已經答應了別人。帆布包的釦環上掛著一隻舊布兔，和她整個人格格不入。',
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

npc('margaret_chen', '瑪格麗特・陳', 'Margaret Chen', '穿開襟毛衣的煉金系學姐', 'the alchemy finalist in the cardigan',
    '燕麥色的開襟毛衣，袖口染了一點薑黃，身上有乾燥洋甘菊和剛出爐的餅乾味。她說話很輕，常在你開口之前就把茶杯推到你面前。她看人的時候很專注——專注得久了一點。',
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

npc('kyra_vance', '凱拉・萬斯', 'Kyra Vance', '手臂沾著機油的龍裔學生', 'the dragonborn student with oil on her forearms',
    '短髮，鱗片從頸側一路延伸到領口，前臂上有機油和幾道舊燙傷。她站著的時候重心總在前腳，彷彿隨時要衝出去。她身邊的空氣比別處暖一點。',
    20, C + 'north_dorm', (1, 0, 1, -1, 3), ['strength', 'freedom', 'loyalty'], ['machines', 'fighting', 'food'], ['studies', 'gossip'],
    ['item.engine_part', 'item.fried_chicken', 'item.energy_drink'], ['item.wildflowers'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'student', 'duelist'],
    combat=fighter(3, 30, 15, 2, ('kyra_blade', '改造長劍', 'reworked longsword', 6, '1d8+3', 'slashing'), ('kyra_flame', '龍息', 'dragon breath', 5, '2d6', 'fire')))
schedule('kyra_vance', [
    ('all', 1, 8, 'home', 'sleep'), ('all', 8, 9, 'home', 'wash'), ('wk', 9, 10, C + 'cafeteria', 'meal'),
    ('wk', 10, 13, C + 'forge', 'study'), ('wk', 13, 14, U + 'calorie_buffet', 'meal'), ('wk', 14, 16, C + 'forge', 'work'),
    ('wk', 16, 19, C + 'duel_arena', 'work'), ('wk', 19, 20, C + 'cafeteria', 'meal'), ('mwf', 20, 24, C + 'forge', 'leisure'),
    ('tt', 20, 24, C + 'track', 'leisure'), ('wk', 0, 1, 'home', 'rest'),
    ('we', 10, 12, U + 'mistlamp_street', 'meal'), ('we', 12, 18, LK + 'road', 'leisure'), ('we', 18, 19, PT + 'silver_badge', 'meal'),
    ('we', 19, 24, PT + 'livehouse', 'social'), ('we', 0, 1, PT + 'livehouse', 'social')])

npc('agnes_moreau', '艾格妮絲・莫羅', 'Agnes Moreau', '披著毛毯的值夜館員', 'the night librarian in a blanket',
    '灰白的皮膚，深紫色的眼睛，眼下的陰影重得像描過。肩上永遠披著一條格紋毛毯，手邊永遠有一杯黑咖啡。她說話很輕，每一句卻都落在你最不想被碰到的地方。',
    27, U + 'flats', (-2, 0, 3, 1, 0), ['knowledge', 'secrecy', 'solitude'], ['legends', 'rift', 'magic'], ['gossip', 'money'],
    ['item.black_coffee', 'item.folklore_book', 'item.cute_charm'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['not_at_work', 'slow']}, tags=['heroine', 'staff', 'night'])
schedule('agnes_moreau', [
    ('all', 8, 15, 'home', 'sleep'), ('all', 15, 16, 'home', 'wash'), ('all', 16, 17, U + 'latte', 'meal'),
    ('wks', 17, 19, U + 'mistlamp_street', 'leisure'), ('wks', 19, 24, C + 'forbidden_stacks', 'work'), ('wks', 0, 4, C + 'forbidden_stacks', 'work'),
    ('wks', 4, 5, U + 'moonlight_mart', 'meal'), ('wks', 5, 8, 'home', 'leisure'),
    ('sun', 17, 24, 'home', 'leisure'), ('sun', 0, 8, 'home', 'leisure')], default=('home', 'sleep'))

npc('sofia_crawford', '蘇菲亞・克勞福德', 'Sofia Crawford', '雪豹族的助教', 'the snow-leopard demonstrator',
    '很高，肩膀寬，灰白的斑紋從耳後一路延伸到頸背，長尾的末端總是輕輕擺動。她身上有松針和雨的味道。看你的時候，她的鼻翼會先動一下。',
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

npc('serena_vesper', '瑟琳娜・維斯珀', 'Serena Vesper', '指甲上沾著油彩的提夫林', 'the tiefling with paint under her nails',
    '酒紅色的皮膚，角上套著兩枚銀環，黑髮隨手綰起。指甲邊緣總留著一點洗不掉的油彩。她說話很慢，慢得讓你以為她在等你說錯一句話。',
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

npc('vivian_hsu', '薇薇安・許', 'Vivian Hsu', '圍著厚圍巾的新生', 'the fresher in the heavy scarf',
    '很白，白到在檯燈下近乎透明。厚圍巾繞了三圈，黑色長大衣的領子立著。她總坐在最後一排靠窗的位子——窗簾拉上的那一扇。',
    19, C + 'north_dorm', (-3, 1, 2, 1, -2), ['privacy', 'honesty', 'art'], ['music', 'legends', 'studies'], ['gossip', 'fighting'],
    ['item.vinyl_record', 'item.blood_pack', 'item.black_coffee'], ['item.garlic_bread'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['private', 'slow']}, tags=['heroine', 'student', 'freshman', 'night'])
schedule('vivian_hsu', [
    ('all', 6, 13, 'home', 'sleep'), ('all', 13, 14, 'home', 'wash'), ('wk', 14, 15, U + 'moonlight_mart', 'meal'),
    ('wk', 15, 18, C + 'soul_forensics', 'study'), ('wk', 18, 21, C + 'library', 'study'), ('wk', 21, 22, U + 'moonlight_mart', 'meal'),
    ('mw', 22, 24, 'home', 'leisure'), ('tt', 22, 24, C + 'lakeside_walk', 'leisure'), ('wk', 0, 6, 'home', 'leisure'),
    ('fri', 22, 24, PT + 'livehouse', 'leisure'), ('we', 14, 20, 'home', 'leisure'), ('we', 20, 24, U + 'mistlamp_street', 'leisure'), ('we', 0, 6, 'home', 'leisure')])

npc('evelyn_hart', '伊芙琳・哈特', 'Evelyn Hart', '幻術學院的年輕講師', 'the young reader in illusion',
    '剪裁俐落的炭灰色外套，頭髮一絲不苟地挽起，講台上的聲音冷得像石頭地板。然後你注意到她的袖口沾著墨水，外套口袋裡插著一張被揉皺的洗衣單。',
    29, CE + 'tower_flats', (0, 0, 3, 3, 1), ['truth', 'learning', 'ethics'], ['magic', 'studies', 'art'], ['gossip'],
    ['item.bento', 'item.black_coffee', 'item.folklore_book'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['not_at_work', 'private']}, tags=['heroine', 'faculty'])
schedule('evelyn_hart', [
    ('all', 1, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('wk', 8, 9, CE + 'latte', 'meal'),
    ('mwf', 9, 12, C + 'lecture_hall', 'work'), ('tt', 9, 12, C + 'student_center', 'work'), ('wk', 12, 13, C + 'cafeteria', 'meal'),
    ('wk', 13, 19, C + 'student_center', 'work'), ('wk', 19, 20, U + 'moonlight_mart', 'meal'), ('wk', 20, 24, 'home', 'work'), ('wk', 0, 1, 'home', 'work'),
    ('sat', 10, 14, CE + 'mall', 'leisure'), ('sat', 14, 18, CE + 'latte', 'work'), ('sat', 18, 24, 'home', 'leisure'),
    ('sun', 10, 24, 'home', 'rest')])

npc('nora_baker', '諾拉・貝克', 'Nora Baker', '圍裙沾著麵粉的烘焙會會長', 'the Baking Society president with flour on her apron',
    '圓臉，笑起來有酒窩，耳後有一小片珍珠色的鱗。圍裙上永遠有麵粉，身上有奶油和海鹽的味道。她一哼起歌，整間屋子都會安靜下來聽。',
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

npc('chloe_sterling', '克洛伊・斯特林', 'Chloe Sterling', '翅膀纏著繃帶的妖精', 'the fae with a bandaged wing',
    '個子嬌小，短髮挑染成鈷藍色，皮夾克的手肘磨得發白。一對半透明的翅膀，其中一片纏著繃帶。她說話很快，眼睛轉得更快——看你一眼，就像已經替你標好了價。',
    22, PT + 'lofts', (3, 1, 3, -2, 3), ['freedom', 'fun', 'loyalty'], ['music', 'gossip', 'city'], ['faith', 'studies'],
    ['item.guitar_picks', 'item.craft_beer', 'item.fried_chicken'], ['item.folklore_book'],
    romance={'pace': 'quick', 'exclusive': False, 'boundaries': []}, tags=['heroine', 'student', 'musician', 'broker'],
    combat=fighter(3, 22, 14, 4, ('chloe_knife', '折刀', 'clasp knife', 6, '1d4+3', 'piercing'), ('chloe_dust', '妖精塵', 'fae dust', 5, '1d6', 'arcane')))
schedule('chloe_sterling', [
    ('all', 4, 11, 'home', 'sleep'), ('all', 11, 12, 'home', 'wash'), ('wk', 12, 13, U + 'calorie_buffet', 'meal'),
    ('tt', 13, 16, C + 'lecture_hall', 'study'), ('mwf', 13, 16, R + 'alley', 'work'), ('wk', 16, 19, R + 'track_two', 'work'),
    ('wk', 19, 20, PT + 'silver_badge', 'meal'), ('tf', 20, 24, PT + 'livehouse', 'work'), ('tf', 0, 4, PT + 'livehouse', 'social'),
    ('mon', 20, 24, R + 'alley', 'social'), ('sun', 13, 18, U + 'mistlamp_street', 'leisure'), ('sun', 18, 24, 'home', 'leisure')], default=('home', 'leisure'))

npc('elena_valentine', '艾琳娜・瓦倫丁', 'Elena Valentine', '研究民間傳說的優雅學姐', 'the elegant graduate who studies folklore',
    '深綠色的長裙，珍珠耳墜，手裡總是拿著一本皮面筆記本。舉止優雅得像從一張舊照片裡走出來，說話溫和有禮。她的手腕內側有一道很細的疤，她從不遮掩。',
    23, ST + 'valentine_house', (0, 1, 3, 2, 1), ['knowledge', 'duty', 'family'], ['legends', 'faith', 'art'], ['money'],
    ['item.folklore_book', 'item.beeswax_candle', 'item.wildflowers'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': ['private']}, tags=['heroine', 'student', 'noble'])
schedule('elena_valentine', [
    ('all', 0, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('all', 8, 9, 'home', 'meal'),
    ('wk', 9, 12, C + 'library', 'study'), ('wk', 12, 13, U + 'latte', 'meal'), ('mwf', 13, 17, C + 'library', 'study'),
    ('tt', 13, 17, C + 'student_center', 'social'), ('wk', 17, 19, ST + 'cathedral', 'leisure'), ('wk', 19, 24, 'home', 'study'),
    ('sat', 10, 16, C + 'forbidden_stacks', 'study'), ('sat', 16, 24, 'home', 'leisure'), ('sun', 9, 12, ST + 'cathedral', 'leisure'), ('sun', 12, 24, 'home', 'study')])

npc('mira_kovac', '米拉・科瓦奇', 'Mira Kovač', '瓷製關節的構裝新生', 'the construct fresher with porcelain joints',
    '一張精緻得近乎肖像的臉，關節是白瓷與黃銅，瞳孔的光圈隨著心情收放。她走路很穩，坐得很直，看見新事物時會微微偏頭，像在把它歸檔。',
    21, C + 'north_dorm', (1, 2, 3, 3, 0), ['curiosity', 'honesty', 'freedom'], ['food', 'machines', 'studies'], [],
    ['item.fried_chicken', 'item.croissant', 'item.cute_charm'], [],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'student', 'freshman', 'construct'])
schedule('mira_kovac', [
    ('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, C + 'track', 'leisure'), ('all', 7, 8, 'home', 'wash'),
    ('wk', 8, 9, C + 'cafeteria', 'meal'), ('wk', 9, 12, C + 'lecture_hall', 'study'), ('wk', 12, 13, C + 'cafeteria', 'meal'),
    ('wk', 13, 17, C + 'forge', 'study'), ('wk', 17, 19, U + 'mistlamp_street', 'leisure'), ('wk', 19, 20, U + 'calorie_buffet', 'meal'),
    ('wk', 20, 24, C + 'library', 'study'), ('we', 9, 12, CE + 'mall', 'leisure'), ('we', 12, 13, CE + 'mall', 'meal'),
    ('we', 13, 18, CE + 'plaza', 'leisure'), ('we', 18, 24, 'home', 'leisure')])

npc('eve_rossi', '夏娃・羅西', 'Eve Rossi', '銀牌酒館的老闆', 'the landlady of the Silver Badge',
    '捲起袖子的白襯衫，前臂上有一道長長的舊疤，頭髮隨手束在腦後。平底鍋在她手裡像沒有重量。她很少笑，但誰的盤子吃得乾淨，她都記得。',
    29, PT + 'silver_badge', (1, 2, 0, 2, 2), ['loyalty', 'care', 'justice'], ['food', 'fighting', 'city'], ['faith'],
    ['item.craft_beer', 'item.smoked_jerky', 'item.honey_jar'], ['item.cute_charm'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': ['not_at_work']}, tags=['heroine', 'townsfolk', 'hunter'],
    combat=fighter(5, 44, 16, 2, ('eve_cleaver', '剁刀', 'cleaver', 7, '1d8+4', 'slashing'), ('eve_crossbow', '舊獵弩', 'old hunting crossbow', 6, '1d10+2', 'piercing')))
schedule('eve_rossi', [
    ('all', 4, 11, 'home', 'sleep'), ('all', 11, 12, 'home', 'wash'), ('all', 12, 14, PT + 'fish_market', 'work'),
    ('tf', 14, 17, 'home', 'work'), ('tf', 17, 24, 'home', 'work'), ('tf', 0, 4, 'home', 'work'),
    ('mon', 14, 20, CE + 'guild', 'social'), ('mon', 20, 24, 'home', 'leisure'), ('sun', 14, 20, LK + 'farm', 'social'), ('sun', 20, 24, 'home', 'leisure')], default=('home', 'rest'))

npc('carmen_reyes', '卡門・雷耶斯', 'Carmen Reyes', '鏽齒巷的無照醫生', 'the unlicensed doctor of Rust Tooth',
    '暗紅色的皮膚，額上一對短角被磨平了，嘴裡叼著一支藥草捲菸。白袍底下是一件舊皮夾克。她罵人的時候手很穩；縫傷口的時候，嘴停不下來。',
    28, R + 'clinic', (0, 1, 2, 1, 3), ['care', 'freedom', 'honesty'], ['magic', 'city', 'fighting'], ['faith'],
    ['item.herbal_cigarettes', 'item.black_coffee', 'item.craft_beer'], ['item.wildflowers'],
    romance={'pace': 'steady', 'exclusive': True, 'boundaries': ['not_at_work']}, tags=['heroine', 'townsfolk', 'doctor'])
schedule('carmen_reyes', [
    ('all', 6, 13, 'home', 'sleep'), ('all', 13, 14, 'home', 'wash'), ('all', 14, 15, R + 'alley', 'meal'),
    ('wks', 15, 24, 'home', 'work'), ('wks', 0, 4, 'home', 'work'), ('wks', 4, 6, R + 'alley', 'leisure'),
    ('sun', 15, 20, PT + 'silver_badge', 'social'), ('sun', 20, 24, 'home', 'leisure')], default=('home', 'rest'))

npc('phoebe_green', '菲比・格林', 'Phoebe Green', '開舊貨車的農場主', 'the farmer with the old lorry',
    '曬成蜂蜜色的皮膚，尖耳上夾著一支鉛筆，工作褲口袋裡永遠有種子。笑聲很響，總是先拍你的背再打招呼。身上有青草和蜂蠟的味道。',
    26, LK + 'farm', (2, 3, 1, 1, 1), ['nature', 'family', 'honesty'], ['nature', 'beasts', 'food'], ['city'],
    ['item.beeswax_candle', 'item.croissant', 'item.leather_gloves'], ['item.energy_drink'],
    romance={'pace': 'slow', 'exclusive': True, 'boundaries': []}, tags=['heroine', 'townsfolk', 'farmer'])
schedule('phoebe_green', [
    ('all', 21, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 6, 'home', 'wash'), ('all', 6, 12, 'home', 'work'),
    ('all', 12, 13, 'home', 'meal'), ('mwf', 13, 17, PT + 'fish_market', 'work'), ('tt', 13, 17, U + 'mistlamp_street', 'work'),
    ('wk', 17, 19, 'home', 'work'), ('wk', 19, 21, 'home', 'leisure'),
    ('sat', 13, 18, LK + 'road', 'work'), ('sat', 18, 21, PT + 'silver_badge', 'social'), ('sun', 13, 21, 'home', 'leisure')])

npc('lucia_montero', '露西婭・蒙特羅', 'Lucía Montero', '袖口磨破的見習修女', 'the novice with frayed cuffs',
    '白色的見習修女袍，袖口磨得起了毛，深褐色的頭髮編成一條辮子。她對每個人都微笑，笑得很用力。仔細看，會發現她的指甲被咬過。',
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

extra('jay_huang', '傑斯珀・霍爾特', 'Jasper Holt', '熱心過頭的新生', 'the over-eager fresher',
      '一頭剃得很短的頭髮，學院圍巾繞得太緊，說話的音量永遠比需要的大一格。開學第一天就加入了三個社團，第二天就忘了是哪三個。', 19, C + 'north_dorm',
      (3, 2, 1, -2, 3), ['friendship', 'strength'], ['fighting', 'food', 'games'], ['item.fried_chicken', 'item.energy_drink'],
      STUDENT_WEEK(C + 'lecture_hall', C + 'cafeteria', C + 'duel_arena'), tags=['student', 'freshman', 'roommate_candidate'])
extra('lian_sylvaine', '莉安・席凡', 'Lian Sylvaine', '半夜練琴的精靈學姐', 'the elf who practises at midnight',
      '淺金色的長髮束成低馬尾，手指修長，背上總揹著一只小提琴盒。她說話溫柔；但若你在她練琴時推門，她會用一個眼神讓你退出去。', 23, C + 'north_dorm',
      (-1, 1, 1, 2, 0), ['beauty', 'craft'], ['music', 'art'], ['item.vinyl_record', 'item.herb_tea'],
      STUDENT_WEEK(C + 'student_center', C + 'cafeteria', C + 'lakeside_walk', 'work'), tags=['student', 'roommate_candidate'])
extra('duoduo_bramble', '朵拉・布蘭布爾', 'Dora Bramble', '胃口很好的熊族學生', 'the bear-kin with a healthy appetite',
      '圓圓的熊耳，毛茸茸的手臂，書包裡永遠藏著一包消化餅。她笑起來整張臉都皺在一起，人緣好得連舍監都會替她留一份晚餐。', 19, C + 'north_dorm',
      (2, 3, 0, 0, 0), ['friendship', 'joy'], ['food', 'beasts', 'gossip'], ['item.honey_jar', 'item.fried_chicken', 'item.croissant'],
      STUDENT_WEEK(C + 'beast_park', U + 'calorie_buffet', U + 'mistlamp_street'), tags=['student', 'freshman', 'roommate_candidate'])
extra('simon_clay', '賽門・克萊', 'Simon Clay', '一絲不苟的學生會長', 'the meticulous Union president',
      '熨得筆挺的外套、梳得服貼的頭髮、練習過的微笑。他說的每一句話都像打過三次草稿。很難想像他睡覺時是什麼樣子。', 22, C + 'south_dorm',
      (2, 0, 0, 3, 1), ['order', 'ambition'], ['city', 'studies'], ['item.black_coffee'],
      STUDENT_WEEK(C + 'student_center', C + 'cafeteria', C + 'admin', 'work'), tags=['student', 'union'])
extra('roderick_flint', '羅德瑞克・弗林特', 'Roderick Flint', '決鬥社社長', 'the captain of the Duelling Society',
      '龍裔，比凱拉高出一個頭，金色的鱗片磨得發亮。很愛笑，很愛拍人肩膀，也很愛提醒大家誰才是社長。', 22, C + 'south_dorm',
      (2, 1, 0, 1, 3), ['strength', 'ambition'], ['fighting', 'machines'], ['item.energy_drink', 'item.fried_chicken'],
      STUDENT_WEEK(C + 'duel_arena', C + 'cafeteria', C + 'duel_arena', 'leisure'), tags=['student', 'duelist'],
      combat=fighter(4, 36, 16, 1, ('roderick_sword', '決鬥劍', 'duelling sword', 6, '1d8+3', 'slashing')))
extra('auntie_huang', '休斯太太', 'Mrs Hughes', '南庭的舍監', 'the warden of South Quad',
      '灰色捲髮，老花眼鏡用鏈子掛在胸前，腰間一大串鑰匙。她記得每一位住宿生的名字、生日，以及上一次晚歸是幾點幾分。', 58, C + 'south_dorm',
      (1, 2, 0, 3, 1), ['order', 'care'], ['gossip', 'food'], ['item.herb_tea', 'item.croissant'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('all', 7, 22, 'home', 'work'), ('all', 22, 24, 'home', 'rest')], tags=['staff'])
extra('bull_lee', '老布拉姆', 'Old Bram', '大廳廚房的牛頭人', 'the minotaur in the college kitchen',
      '兩隻彎角上套著防燙的布套，圍裙大得像船帆。盛菜的時候會默默多給一勺；被看見了，就說是手滑。', 47, U + 'flats',
      (0, 3, 0, 2, 0), ['care', 'craft'], ['food'], ['item.craft_beer'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 6, 'home', 'wash'), ('wks', 6, 20, C + 'cafeteria', 'work'), ('wks', 20, 21, 'home', 'meal'),
       ('sun', 6, 21, 'home', 'rest')], tags=['staff'])
for pid, zh, en, epi, epi_en, desc, age, loc, interests in [
    ('prof_price', '奧斯汀・普萊斯教授', 'Professor Austin Price', '塑能學院的嚴厲教授', 'the exacting professor of evocation', '灰色的短髮，袖子永遠捲到手肘，上課時從不坐下。他的考卷是全院最難的，評分也是全院最公平的。', 54, C + 'forge', ['magic', 'fighting']),
    ('prof_hall', '霍爾教授', 'Professor Hall', '愛說冷笑話的老教授', 'the old professor with the dreadful jokes', '白鬍子，毛線背心，說完笑話總是自己先笑。他教了四十年靈魂法醫學，常說最好的老師是死者——因為他們從不遲到。', 70, C + 'soul_forensics', ['legends', 'studies']),
    ('prof_martinez', '馬丁內斯教授', 'Professor Martínez', '離不開咖啡的占星學教授', 'the astrologer who lives on coffee', '五十多歲，捲髮裡插著兩支鉛筆，桌上永遠擺著三杯喝了一半的咖啡。她說預言和天氣預報一樣，準不準，要看你什麼時候問。', 53, C + 'observatory', ['stars', 'studies']),
    ('prof_duncan', '鄧肯教授', 'Professor Duncan', '徒手修引擎的矮人教授', 'the dwarf who mends engines with his bare hands', '鬍子編成三條辮子，手指粗得像香腸，脾氣像一壺燒開的水。他會罵你一個鐘頭，然後替你把引擎修好。', 112, C + 'forge', ['machines']),
    ('prof_emba', '蘿絲・恩巴教授', 'Professor Rose Emba', '說話很慢的樹精教授', 'the slow-spoken dryad professor', '皮膚像淺色的樹皮，髮間長著細小的葉子。她說一句話要很久，但每一句都值得等。', 230, C + 'beast_park', ['beasts', 'nature']),
    ('prof_chen', '陳教授', 'Professor Chen', '煉金學院院長', 'the head of alchemy', '銀灰色的短髮，金框眼鏡，笑容像量過尺寸。她和瑪格麗特長得很像，看人的方式卻完全不同。', 51, C + 'alchemy_hall', ['magic', 'city'])]:
    extra(pid, zh, en, epi, epi_en, desc, age, CE + 'tower_flats', (0, 0, 2, 3, 1), ['learning'], interests, ['item.black_coffee'],
          [('all', 0, 7, 'home', 'sleep'), ('all', 7, 8, 'home', 'wash'), ('wk', 8, 9, CE + 'latte', 'meal'), ('wk', 9, 12, loc, 'work'), ('wk', 12, 13, C + 'cafeteria', 'meal'),
           ('wk', 13, 18, loc, 'work'), ('wk', 18, 24, 'home', 'leisure'), ('we', 9, 24, 'home', 'leisure')], tags=['faculty'])
extra('clerk_ilvan', '伊爾凡', 'Ilvan', '註冊處的精靈書記', 'the elf at the registry window', '永遠在午睡。據說他從交匯一百年起就坐在這扇窗後，見過的學生比圖書館的藏書還多。', 340, U + 'flats',
      (-2, 0, 0, 1, -1), ['order'], ['city'], ['item.herb_tea'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 8, 17, C + 'admin', 'work'), ('wk', 17, 24, 'home', 'leisure'), ('we', 8, 24, 'home', 'rest')], tags=['staff'])
extra('guard_wu', '溫恩', 'Wynn', '門房長', 'the head porter', '圓頂禮帽、背心上的懷錶鏈、一張讀了一半的報紙。他看起來像在打瞌睡，但學院裡沒有一件事逃得過他。', 61, U + 'flats',
      (1, 1, 0, 0, 0), ['order'], ['gossip', 'city'], ['item.bento'],
      [('all', 22, 24, 'home', 'sleep'), ('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'meal'), ('all', 7, 12, C + 'main_gate', 'work'),
       ('all', 12, 13, C + 'cafeteria', 'meal'), ('all', 13, 19, C + 'main_gate', 'work'), ('all', 19, 22, 'home', 'leisure')], tags=['staff'])
extra('mart_unit', '七號', 'Number Seven', '雜貨鋪的構裝人偶店員', 'the construct who keeps the all-night shop', '店員背心熨得平平整整，胸前的銅牌刻著「七號」。他很有禮貌，會推薦當天的特價品；凌晨三點，也會不發一語地遞給你一包手帕紙。', 34, U + 'moonlight_mart',
      (1, 2, 1, 3, 0), ['order', 'care'], ['food', 'machines'], ['item.engine_part'],
      [('all', 0, 24, U + 'moonlight_mart', 'work')], tags=['townsfolk', 'construct'], default=(U + 'moonlight_mart', 'work'))
extra('rider_tash', '塔希', 'Tash', '騎摩托的信差', 'the motorcycle courier', '龍裔，皮帽上貼滿了各家酒館的標籤，摩托後座的郵袋比她還大。她知道全城每一條捷徑，也知道每一家店的老闆在跟誰吵架。', 24, U + 'flats',
      (2, 1, 1, -1, 3), ['freedom', 'money'], ['machines', 'gossip', 'food'], ['item.energy_drink'],
      [('all', 3, 10, 'home', 'sleep'), ('all', 10, 14, U + 'mistlamp_street', 'work'), ('all', 14, 18, CE + 'plaza', 'work'), ('all', 18, 23, PT + 'warehouse_row', 'work'), ('all', 23, 24, U + 'moonlight_mart', 'meal'), ('all', 0, 3, 'home', 'leisure')], tags=['townsfolk'])
extra('latte_manager', '安娜', 'Anna', '黃銅壺的老闆', 'the proprietor of the Brass Kettle', '圍裙口袋裡插著一支溫度計，笑容是給客人看的。打烊後，她會一個人坐在後門的台階上抽一支菸——那時候的笑容比較真。', 31, CE + 'tower_flats',
      (1, 1, 0, 2, 0), ['order', 'money'], ['food', 'city'], ['item.croissant'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('wks', 7, 16, U + 'latte', 'work'), ('wks', 16, 24, 'home', 'leisure'), ('sun', 7, 24, 'home', 'rest')], tags=['townsfolk'],
      dislikes=['fighting'])
extra('guild_hilde', '希爾妲', 'Hilde', '冒險者公會的矮人櫃台員', 'the dwarf at the guild counter', '紅色的辮子，鐵框眼鏡，蓋章的樣子像在打鐵。她的第一句話永遠是：「保險辦了嗎？」', 88, CE + 'tower_flats',
      (0, 1, 0, 3, 1), ['order', 'justice'], ['fighting', 'city', 'money'], ['item.craft_beer'],
      [('all', 0, 7, 'home', 'sleep'), ('wks', 8, 20, CE + 'guild', 'work'), ('wks', 20, 24, PT + 'silver_badge', 'social'), ('sun', 8, 24, 'home', 'rest')], tags=['townsfolk', 'guild'])
extra('broker_moth', '飛蛾', 'Moth', '二號軌的掮客', 'the broker at Track Two', '瘦得像一根竹竿，不分晝夜地戴著墨鏡，嗑瓜子的速度和說謊的速度一樣快。沒有人知道他的真名。', 40, R + 'track_two',
      (1, -1, 2, -1, 1), ['money', 'secrecy'], ['city', 'money', 'gossip'], ['item.herbal_cigarettes'],
      [('all', 8, 15, 'home', 'sleep'), ('all', 15, 24, 'home', 'work'), ('all', 0, 8, 'home', 'work')], tags=['rust_tooth'], default=('home', 'work'))
extra('old_wrench', '老扳手', 'Old Wrench', '鏽齒巷的老大', 'the boss of Rust Tooth', '矮人，一隻眼睛是黃銅義眼，坐在一張用火車座椅改成的寶座上。說話很客氣，客氣得讓人背脊發涼。', 160, R + 'track_two',
      (0, -1, 1, 2, 2), ['power', 'loyalty'], ['money', 'machines'], ['item.craft_beer'],
      [('all', 6, 14, 'home', 'sleep'), ('all', 14, 24, R + 'alley', 'work'), ('all', 0, 6, 'home', 'work')], tags=['rust_tooth'])
extra('pit_bookie', '莊家巴茲', 'Baz the Bookie', '地下拳場的莊家', 'the bookie at the Pit', '金牙，格紋背心，算盤打得比誰都快。他記得每一張欠債的臉。', 45, R + 'fight_pit',
      (2, -1, 0, 1, 2), ['money'], ['fighting', 'money'], ['item.craft_beer'],
      [('all', 6, 16, 'home', 'sleep'), ('all', 16, 24, 'home', 'work'), ('all', 0, 6, 'home', 'work')], tags=['rust_tooth'], default=('home', 'work'))
extra('agent_cohen', '柯恩專員', 'Agent Cohen', '裂隙署的專員', 'the Rift Office agent', '深色大衣，證件夾在胸前口袋，表情像一份蓋過章的公文。他對你很客氣——客氣得讓你覺得自己被寫進了某張表格。', 38, CE + 'tower_flats',
      (0, -1, 2, 3, 1), ['order', 'secrecy'], ['rift', 'city'], ['item.black_coffee'],
      [('all', 0, 6, 'home', 'sleep'), ('wk', 7, 9, CE + 'latte', 'meal'), ('wk', 9, 13, CE + 'rift_authority', 'work'), ('mwf', 13, 17, C + 'admin', 'work'),
       ('tt', 13, 17, MB + 'ranger_station', 'work'), ('wk', 17, 22, CE + 'rift_authority', 'work'), ('we', 9, 24, 'home', 'leisure')], tags=['authority'])
extra('clerk_names', '戶籍處書記', 'the registry clerk', '市政廳的戶籍書記', 'the Guildhall registry clerk', '笑容很淡，蓋章很重。你若說想改名，她會先問：「確定嗎？上一位改了三次，最後改回來了。」', 44, CE + 'tower_flats',
      (0, 0, 0, 3, 0), ['order'], ['city'], ['item.herb_tea'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 8, 17, CE + 'city_hall', 'work'), ('wk', 17, 24, 'home', 'leisure'), ('we', 8, 24, 'home', 'rest')], tags=['townsfolk'])
extra('bishop_vasquez', '瓦斯克斯主教', 'Bishop Vásquez', '星輝大教堂的主教', 'the bishop of Starlight Cathedral', '白髮，金色的聖帶，聲音溫和得像溫過的牛奶。他對每個人都慈祥，對露西婭尤其慈祥——慈祥得讓她不敢看他的眼睛。', 63, ST + 'cathedral',
      (1, 0, 0, 3, 1), ['faith', 'power'], ['faith', 'city'], ['item.beeswax_candle'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 12, 'home', 'work'), ('all', 12, 13, 'home', 'meal'), ('wk', 13, 17, CE + 'city_hall', 'work'), ('we', 13, 17, 'home', 'work'), ('all', 17, 24, 'home', 'leisure')], tags=['clergy'])
extra('fish_granny', '海妖婆婆', 'Old Mother Merrow', '漁市殺魚的海妖', 'the siren who guts fish at the market', '銀白色的頭髮盤成一個髻，手臂上的鱗片像磨舊的硬幣。她一邊刮魚鱗一邊唱歌；據說她年輕時唱一首歌，能讓整條船轉向。', 81, PT + 'lofts',
      (2, 2, 1, 1, 1), ['family', 'craft'], ['sea', 'food', 'music'], ['item.sea_salt_caramel'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 2, 'home', 'sleep'), ('all', 2, 10, PT + 'fish_market', 'work'), ('all', 10, 14, 'home', 'rest'), ('all', 14, 18, PT + 'pier', 'leisure'), ('all', 18, 21, 'home', 'leisure')], tags=['townsfolk'])
extra('keeper_oriel', '歐瑞爾', 'Oriel', '舊燈塔的守塔人', 'the keeper of the old lighthouse', '鬍子像一團海草，大衣上結著鹽霜，話很少。他每晚爬上那座早已不亮的燈塔，一直坐到天亮。', 72, PT + 'lighthouse',
      (-2, 1, 1, 2, 0), ['duty', 'secrecy'], ['sea', 'legends'], ['item.black_coffee'],
      [('all', 8, 16, 'home', 'sleep'), ('all', 16, 20, PT + 'pier', 'leisure'), ('all', 20, 24, 'home', 'work'), ('all', 0, 8, 'home', 'work')], tags=['townsfolk'], default=('home', 'work'))
extra('recruiter_ash', '灰先生', 'Mr Ash', '溫和的讀書會主持人', 'the gentle host of a reading circle', '灰色毛衣，溫和的聲音，永遠記得每個人喝茶加不加奶。他的讀書會每週四晚上在圖書館的研討室聚會，題目永遠是「被遺忘的故事」。', 47, CE + 'tower_flats',
      (2, 2, 2, 2, 0), ['knowledge', 'faith'], ['legends', 'faith', 'stars'], ['item.herb_tea', 'item.folklore_book'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 9, 17, CE + 'latte', 'work'), ('thu', 18, 23, C + 'library', 'social'), ('mwf', 18, 23, 'home', 'leisure'), ('tue', 18, 23, ST + 'cathedral', 'leisure'), ('we', 9, 24, 'home', 'leisure')], tags=['cult'])
extra('grey_dove', '灰鴿', 'Grey Dove', '躲在下坡的女人', 'the woman hiding in Downhill', '頭髮剃得很短，大衣的兜帽永遠拉著，左手少了兩根手指。她打量每一個陌生人的方式，像在估算對方離自己還有幾步。', 34, ST + 'downhill',
      (-2, 0, 1, 1, 0), ['survival', 'secrecy'], ['legends', 'rift'], ['item.bento', 'item.herbal_cigarettes'],
      [('all', 6, 13, 'home', 'sleep'), ('all', 13, 15, ST + 'relief', 'meal'), ('all', 15, 24, 'home', 'rest'), ('all', 0, 6, 'home', 'leisure')], tags=['cult', 'defector'])
extra('butler_aldous', '阿道斯', 'Aldous', '瓦倫丁家的老管家', 'the old butler of Valentine House', '燕尾服的領口洗得發白，動作緩慢而精確。他稱艾琳娜「小姐」，稱你「客人」，語氣裡聽不出是歡迎還是警告。', 76, ST + 'valentine_house',
      (-1, 1, 0, 3, 0), ['duty', 'family', 'secrecy'], ['legends', 'faith'], ['item.herb_tea'],
      [('all', 23, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 23, 'home', 'work')], tags=['noble'])
extra('downhill_kid_pip', '小皮', 'Pip', '下坡的孩子頭', 'the leader of the Downhill children', '半獸人，十二歲，一隻耳朵缺了一角，兩隻鞋子不成對。他認得下坡的每一條巷子，也知道每一個大人的秘密。', 12, ST + 'downhill',
      (3, 1, 3, -2, 3), ['friendship', 'freedom'], ['gossip', 'food'], ['item.fried_chicken', 'item.croissant'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 7, 'home', 'sleep'), ('all', 7, 12, ST + 'downhill', 'leisure'), ('all', 12, 14, ST + 'relief', 'meal'), ('all', 14, 21, ST + 'downhill', 'leisure')], tags=['child'])
extra('nurse_okafor', '歐卡佛護士', 'Sister Okafor', '醫務室的護士長', 'the infirmary sister', '短髮，深色皮膚，制服口袋裡插著三支不同顏色的筆。她處理魔力反噬的速度全院第一，訓人的速度也是。', 35, U + 'flats',
      (1, 2, 0, 3, 1), ['care', 'order'], ['magic', 'food'], ['item.herb_tea', 'item.croissant'],
      [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), ('wk', 7, 19, C + 'infirmary', 'work'), ('wk', 19, 24, 'home', 'leisure'), ('we', 9, 24, 'home', 'rest')], tags=['staff'])
extra('gossip_eye', '「學院街之眼」', 'the Eye of College Street', '總帶著相機的學生', 'the student who is always taking photographs', '帽簷壓得很低，脖子上掛著一台老式相機。沒有人能證明她就是《霧報》那個匿名專欄的作者；但每次出大事，她都恰好在場。', 20, C + 'north_dorm',
      (1, 0, 3, -1, 2), ['truth', 'fun'], ['gossip', 'legends', 'city'], ['item.energy_drink'],
      STUDENT_WEEK(C + 'student_center', U + 'calorie_buffet', U + 'mistlamp_street', 'social'), tags=['student'])
extra('ranger_tobin', '托賓', 'Tobin', '老巡林人', 'the old ranger', '人類，六十歲，一條腿是以太義肢，走起來帶著輕微的嗡聲。他在霧林裡待了四十年，說霧是活的，只是不太在乎人。', 60, MB + 'ranger_station',
      (-1, 1, 1, 2, 1), ['nature', 'duty'], ['beasts', 'rift', 'nature'], ['item.smoked_jerky'],
      [('all', 21, 24, 'home', 'sleep'), ('all', 0, 5, 'home', 'sleep'), ('all', 5, 12, MB + 'oak_camp', 'work'), ('all', 12, 21, 'home', 'work')], tags=['ranger'],
      combat=fighter(4, 34, 15, 1, ('tobin_rifle', '以太獵槍', 'aether rifle', 6, '1d10+2', 'piercing')))
extra('captain_mara', '瑪拉船長', 'Captain Mara', '跑外海的船長', 'the captain who sails the outer reefs', '半海妖，皮膚上有魚鱗的光澤，菸斗從不離口。她的船叫「第二次機會」——她說，第一次已經沉了。', 49, PT + 'lofts',
      (1, 0, 1, 1, 3), ['freedom', 'money'], ['sea', 'money'], ['item.craft_beer'],
      [('all', 20, 24, 'home', 'sleep'), ('all', 0, 4, 'home', 'sleep'), ('all', 4, 17, PT + 'pier', 'work'), ('all', 17, 20, PT + 'silver_badge', 'social')], tags=['townsfolk'])
extra('landlord_kuo', '郭先生', 'Mr Quill', '霧燈巷公寓的房東', 'the landlord of Lamplight Lane', '褪色的開襟背心，拖鞋，一大串鑰匙。他很愛聊天，尤其愛聊房租為什麼非漲不可。', 66, U + 'flats',
      (2, 0, 0, 1, 1), ['money', 'family'], ['money', 'gossip'], ['item.craft_beer'],
      [('all', 0, 7, 'home', 'sleep'), ('all', 7, 22, 'home', 'work'), ('all', 22, 24, 'home', 'rest')], tags=['townsfolk', 'landlord'])
extra('realtor_dawn', '黎明小姐', 'Miss Dawn', '房產仲介', 'the estate agent', '合身的套裝，擦亮的皮鞋，名片永遠在手邊。她能把漏水說成「自然採光」，把鬧鬼說成「富有歷史」。', 32, CE + 'tower_flats',
      (3, 0, 0, 1, 2), ['money', 'ambition'], ['money', 'city'], ['item.oat_latte'],
      [('all', 0, 7, 'home', 'sleep'), ('wk', 9, 12, CE + 'mall', 'work'), ('wk', 12, 17, LK + 'road', 'work'), ('wk', 17, 24, 'home', 'leisure'), ('we', 9, 24, 'home', 'leisure')], tags=['townsfolk'])

def SHOPKEEP(loc, a, b, days='all'):
    mid = (a + b) // 2  # a meal at the counter mid-shift
    return [('all', 0, 6, 'home', 'sleep'), ('all', 6, 7, 'home', 'wash'), (days, a, mid, loc, 'work'), (days, mid, mid + 1, loc, 'meal'), (days, mid + 1, b, loc, 'work')]
extra('buffet_boss', '朱太太', 'Mrs Judd', '市集炸魚店的老闆娘', 'the woman who runs the market chip shop', '圍裙、袖套、一雙從不出錯的手。她舀薯條比秤還準；看到瘦巴巴的學生，會不聲不響地多放一塊魚。', 52, U + 'flats',
      (2, 2, 0, 2, 1), ['family', 'care'], ['food', 'gossip'], ['item.herb_tea'], SHOPKEEP(U + 'calorie_buffet', 10, 21), tags=['townsfolk', 'shopkeeper'])
extra('bookseller_tobias', '托比亞斯', 'Tobias', '舊書店老闆', 'the secondhand bookseller', '精靈，戴著半月形的眼鏡，窩在書堆裡像窩在自己的巢裡。他記得每一本書是誰賣給他的。', 410, U + 'flats',
      (-1, 1, 3, 1, 0), ['knowledge'], ['legends', 'art'], ['item.folklore_book'], SHOPKEEP(U + 'mistlamp_street', 11, 21), tags=['townsfolk', 'shopkeeper'])
extra('coop_fish', '費茲', 'Fizz', '學院合作社的工讀生', 'the student who minds the college shop', '二年級，半妖精，頭髮上別著三個彩色髮夾。結帳的時候會順便告訴你，哪個社團的會費最划算。', 20, C + 'south_dorm',
      (2, 1, 1, 0, 1), ['fun', 'money'], ['gossip', 'games'], ['item.energy_drink'], SHOPKEEP(C + 'student_center', 9, 18, 'wks') + [('all', 18, 24, 'home', 'leisure')], tags=['student', 'shopkeeper'])
extra('barista_kai', '凱伊', 'Kai', '黃銅壺皇冠街店的茶師', 'the tea-master at the Crown Street Kettle', '龍裔，前臂的鱗片被蒸氣燻成了漂亮的銅色。泡茶的時候很專心，專心到聽不見你點了什麼。', 26, CE + 'tower_flats',
      (1, 1, 1, 2, 0), ['craft'], ['food', 'music'], ['item.vinyl_record'], SHOPKEEP(CE + 'latte', 7, 19) + [('all', 19, 24, 'home', 'leisure')], tags=['townsfolk', 'shopkeeper'])
extra('mall_clerk_ming', '蜜莉森', 'Millicent', '百貨公司的樓面主管', 'the floorwalker at Blackwood\'s', '深色套裝，別針別得一絲不苟，說話像在念目錄。她能在三秒內告訴你任何東西在幾樓。', 37, CE + 'tower_flats',
      (1, 0, 0, 3, 1), ['order'], ['money', 'city'], ['item.oat_latte'], SHOPKEEP(CE + 'mall', 10, 22) + [('all', 22, 24, 'home', 'rest')], tags=['townsfolk', 'shopkeeper'])
extra('dock_gus', '老古斯', 'Old Gus', '湖邊的船夫', 'the boatman at the lake', '戴寬簷帽的半獸人，缺了兩顆牙，船槳磨得發亮。渡你去湖心島的時候一句話也不說；回來的時候，會問你看見了什麼。', 68, LK + 'road',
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


faction('academy', '聖羅蘭學院', 'St. Laurent College', '你的學院：成績、獎學金、名聲，以及它不希望外人知道的那些地下室。',
        ['charlotte_lin', 'margaret_chen', 'kyra_vance', 'agnes_moreau', 'sofia_crawford', 'serena_vesper', 'vivian_hsu', 'evelyn_hart', 'nora_baker', 'elena_valentine', 'mira_kovac',
         'simon_clay', 'auntie_huang', 'bull_lee', 'prof_price', 'prof_hall', 'prof_martinez', 'prof_duncan', 'prof_emba', 'prof_chen', 'clerk_ilvan', 'guard_wu', 'nurse_okafor'],
        [(-50, 'expelled', '最後警告', 'on final warning'), (-15, 'probation', '留校察看', 'on probation'), (0, 'student', '學生', 'student'),
         (20, 'promising', '有前途', 'promising'), (45, 'distinguished', '出類拔萃', 'distinguished'), (75, 'fellow', '院士之材', 'fellowship material')])
faction('seamist', '海霧市', 'Seamist City', '這座城對你的印象：鄰居、店主、酒館裡的閒談。',
        ['eve_rossi', 'phoebe_green', 'rider_tash', 'latte_manager', 'fish_granny', 'keeper_oriel', 'captain_mara', 'landlord_kuo', 'realtor_dawn', 'mart_unit', 'clerk_names',
         'buffet_boss', 'bookseller_tobias', 'barista_kai', 'mall_clerk_ming', 'dock_gus'],
        [(-50, 'notorious', '惡名昭彰', 'notorious'), (-15, 'suspect', '被人議論', 'talked about'), (0, 'stranger', '陌生人', 'a stranger'),
         (20, 'regular', '熟面孔', 'a regular'), (45, 'local', '自己人', 'a local'), (75, 'beloved', '街坊的寵兒', 'beloved')])
faction('guild', '冒險者公會', 'Adventurers\' Guild', '正當的委託：找貓、護送、清剿、調查。信譽要一點一點攢。', ['guild_hilde', 'eve_rossi'],
        [(-50, 'banned', '拒絕往來', 'banned'), (0, 'unranked', '無等級', 'unranked'), (15, 'bronze', '銅牌', 'bronze'), (40, 'silver', '銀牌', 'silver'), (75, 'gold', '金牌', 'gold')])
faction('rust_tooth', '鏽齒', 'Rust Tooth', '拱橋底下的黑市。這裡的名聲不寫在紙上，寫在別人看你的眼神裡。', ['old_wrench', 'broker_moth', 'pit_bookie', 'carmen_reyes', 'chloe_sterling'],
        [(-50, 'marked', '被盯上', 'marked'), (-15, 'unwelcome', '不受歡迎', 'unwelcome'), (0, 'outsider', '外人', 'an outsider'), (20, 'known', '有門路', 'connected'), (50, 'trusted', '信得過', 'one of us')])
faction('starlight', '星輝教會', 'Church of the Starlight', '國教。慈善、權力，以及沉默。', ['bishop_vasquez', 'lucia_montero'],
        [(-50, 'heretic', '異端', 'heretic'), (-15, 'doubted', '被懷疑', 'doubted'), (0, 'layperson', '平信徒', 'layperson'), (25, 'faithful', '虔誠', 'faithful'), (60, 'blessed', '蒙福', 'blessed')])
faction('authority', '裂隙署', 'Rift Office', '管裂隙、發執照、寫報告。你的檔案越厚，你越該擔心。', ['agent_cohen'],
        [(-50, 'wanted', '通緝', 'wanted'), (-15, 'flagged', '被列管', 'flagged'), (0, 'citizen', '一般市民', 'a citizen'), (25, 'cooperative', '配合', 'cooperative'), (60, 'trusted', '信任', 'trusted')])

P.emit()
