"""Everyday life in Seamist City: things you can own, eat and sell, the shops, the
university's seven departments, courses, clubs and research, jobs, homes, crops,
recipes, what can be caught or gathered, and what bites back (WORLD_BIBLE §3–5)."""
from common import Pack

P = Pack('life', 'seamist')
s = P.s
C, U, PT, CE, R, ST, LK, MB = ('location.campus.', 'location.uni.', 'location.port.', 'location.central.', 'location.rust.',
                              'location.starlight.', 'location.lake.', 'location.mist.')
WK = ['weekday.mon', 'weekday.tue', 'weekday.wed', 'weekday.thu', 'weekday.fri']


def item(iid, cat, value, weight, zh, en, desc, **extra):
    d = {'id': f'item.{iid}', 'name_key': s(f'item.{iid}.name', zh, en), 'description_key': s(f'item.{iid}.desc', desc),
         'category': cat, 'weight': weight, 'value': value}
    d.update(extra)
    P.add('item', d)


def eat(minutes, **deltas):
    return {'consumable': {'minutes': minutes, 'need_deltas': {f'need.{k}': v for k, v in deltas.items()}}}


# ── food & drink ──
item('rice_ball', 'food', 35, 0.15, '御飯糰', 'rice ball', '超商的鮪魚美乃滋口味。包裝要照一二三的順序撕，撕錯海苔就會卡在塑膠裡。', **eat(5, hunger=22))
item('instant_noodles', 'food', 45, 0.1, '泡麵', 'instant noodles', '加熱水三分鐘，或者等不及兩分半。學期末的主食，健康的敵人。', **eat(10, hunger=30, hydration=5))
item('fried_chicken', 'food', 80, 0.3, '鹹酥雞', 'fried chicken bites', '一袋九層塔炸得發黑、胡椒粉撒過量的鹹酥雞。凌晨一點吃最好吃，隔天早上最後悔。', **eat(10, hunger=35, social=4))
item('bento', 'food', 95, 0.5, '便當', 'bento box', '排骨便當，三樣菜，滷蛋半顆。飯盒的蓋子永遠蓋不太緊。', **eat(15, hunger=55))
item('croissant', 'food', 60, 0.1, '可頌', 'croissant', '層次分明，一咬就掉一地酥皮。最好在烘焙坊門口就吃掉，留到下午會變成悲傷的麵包。', **eat(5, hunger=18, energy=3))
item('garlic_bread', 'food', 40, 0.2, '蒜香麵包', 'garlic bread', '奶油大蒜抹得很厚，香味可以飄過半條霧燈街。吸血鬼裔看到會默默換一桌。', **eat(5, hunger=20))
item('sea_salt_caramel', 'food', 70, 0.1, '海鹽焦糖可頌', 'sea-salt caramel croissant', '烘焙社的招牌，焦糖的苦和海鹽的鹹剛剛好。據說是諾拉在一個失眠的晚上發明的。', **eat(5, hunger=20, social=3))
item('smoked_jerky', 'food', 90, 0.1, '煙燻肉乾', 'smoked jerky', '巡林員愛吃的那種，硬到可以當武器。越嚼越香，嚼到下巴痠為止。', **eat(10, hunger=25))
item('honey_jar', 'food', 220, 0.5, '霧鏡湖蜂蜜', 'Mirror Lake honey', '菲比農場的百花蜜，標籤是手寫的。罐子很重，聞起來像整個夏天。', **eat(5, hunger=12, energy=4))
item('grilled_fish', 'food', 120, 0.3, '鹽烤魚', 'salt-grilled fish', '撒了粗鹽的烤魚，皮焦肉嫩。配一碗白飯就是一整個晚上的幸福。', **eat(15, hunger=45))
item('fish_soup', 'food', 150, 0.6, '鮮魚湯', 'fresh fish soup', '薑絲、米酒、整條魚。喝完全身發熱，感冒好一半。', **eat(15, hunger=50, hydration=20))
item('herb_salad', 'food', 90, 0.2, '香草沙拉', 'herb salad', '農場直送的生菜和香草，淋一點蜂蜜油醋。健康到讓人有點心虛。', **eat(10, hunger=22, hydration=5))
item('veg_stew', 'food', 130, 0.6, '燉菜', 'vegetable stew', '把冰箱裡所有的菜丟進鍋裡燉一個小時，結果出乎意料地好吃。', **eat(15, hunger=55, hydration=10))
item('water_bottle', 'drink', 25, 0.6, '礦泉水', 'bottled water', '六百毫升，超商最便宜的那一牌。', **eat(5, hydration=45))
item('oat_latte', 'drink', 80, 0.4, '煉金燕麥拿鐵', 'alchemist oat latte', '連鎖咖啡廳的招牌，豆子用煉金烘焙法處理過，聽說可以讓人專注一小時。廣告是這樣說的。', **eat(5, hydration=25, energy=10))
item('black_coffee', 'drink', 55, 0.3, '黑咖啡', 'black coffee', '不加糖不加奶。苦得很誠實。', **eat(5, hydration=20, energy=12))
item('energy_drink', 'drink', 50, 0.3, '能量飲料', 'energy drink', '螢光綠的罐子，喝起來像融化的糖果加電池。有效，但代價會在凌晨三點來收。', **eat(5, hydration=15, energy=25, sleep=-10))
item('herb_tea', 'drink', 70, 0.2, '花草茶', 'herbal tea', '洋甘菊、薰衣草和一點檸檬馬鞭草。適合失眠的人，和假裝自己不失眠的人。', **eat(10, hydration=30, energy=4))
item('craft_beer', 'drink', 160, 0.5, '精釀啤酒', 'craft beer', '「銀牌」自釀的琥珀艾爾，瓶身上畫著一隻戴獵人帽的貓。', **eat(10, hydration=20, social=8, energy=-3))
item('cocktail_bitters', 'misc', 240, 0.2, '苦精', 'cocktail bitters', '一小瓶手工苦精，調酒師的秘密武器。單喝的話，會苦到懷疑人生。')

# ── medicine ──
item('bandage', 'medicine', 60, 0.1, '急救繃帶', 'first-aid bandage', '藥局買的彈性繃帶，包裝上印著「止血、固定、安心」。', consumable={'minutes': 10, 'heal': '1d4', 'remove_conditions': ['condition.bleeding'], 'usable_in_combat': True})
item('pain_tonic', 'medicine', 280, 0.1, '止痛魔藥', 'pain tonic', '藥局櫃台後面的那種，要出示學生證才能買。喝起來像薄荷和鐵鏽。', consumable={'minutes': 5, 'heal': '2d4+2', 'remove_conditions': ['condition.battered'], 'usable_in_combat': True})
item('antivenom', 'medicine', 240, 0.1, '解毒劑', 'antivenom', '林帶巡林站的標準配備。打在大腿上很痛，但比中毒好。', consumable={'minutes': 10, 'heal': '1d4', 'remove_conditions': ['condition.poison'], 'usable_in_combat': True})
item('herbal_salve', 'medicine', 150, 0.1, '草藥膏', 'herbal salve', '自己熬的草藥膏，綠綠的，聞起來像雨後的草地。', consumable={'minutes': 5, 'heal': '1d6+1', 'usable_in_combat': True})
item('focus_draught', 'medicine', 200, 0.2, '專注藥水', 'focus draught', '煉金系學生考前的秘密武器。合法，但不太被鼓勵。', consumable={'minutes': 5, 'need_deltas': {'need.energy': 35, 'need.sleep': 10}})

# ── gear ──
def gear(iid, cat, value, weight, zh, en, desc, equip):
    item(iid, cat, value, weight, zh, en, desc, equipment=equip)


W = lambda dmg, typ, attr, skill, reach='melee': {'damage': dmg, 'damage_type': typ, 'attribute': attr, 'skill': f'skill.{skill}', 'reach': reach}
gear('pocket_knife', 'weapon', 350, 0.2, '折疊刀', 'pocket knife', '多功能折疊刀，有開瓶器和小剪刀。合法，只要你不拿出來晃。', {'slot': 'main_hand', 'weapon': W('1d4', 'piercing', 'dex', 'swordsmanship')})
gear('practice_sword', 'weapon', 1800, 1.0, '練習劍', 'practice sword', '決鬥社的制式練習劍，刃是鈍的，但打到還是很痛。', {'slot': 'main_hand', 'weapon': W('1d6', 'slashing', 'dex', 'swordsmanship')})
gear('steel_sabre', 'weapon', 4800, 1.4, '軍刀', 'sabre', '公會倉庫流出來的舊軍刀，刃口重新磨過，握把纏著新的皮繩。', {'slot': 'main_hand', 'weapon': W('1d8', 'slashing', 'str', 'swordsmanship')})
gear('compound_bow', 'weapon', 3200, 1.0, '複合弓', 'compound bow', '狩獵用的複合弓，滑輪轉起來很順。拉起來比看起來重。', {'slot': 'main_hand', 'two_handed': True, 'weapon': W('1d6', 'piercing', 'dex', 'archery', 'ranged')})
gear('crowbar', 'weapon', 600, 1.5, '鐵撬', 'crowbar', '五金行買的鐵撬。用途很多，大部分都不太合法。', {'slot': 'main_hand', 'weapon': W('1d6', 'bludgeoning', 'str', 'unarmed_combat')})
gear('riot_shield', 'armor', 1500, 2.0, '防暴盾', 'riot shield', '透明的聚碳酸酯盾，上面還貼著舊港警局的貼紙。', {'slot': 'off_hand', 'armor': {'ac': 1}})
gear('padded_hoodie', 'armor', 1200, 1.5, '防護連帽衫', 'padded hoodie', '內襯防刺纖維的連帽衫，看起來跟一般的沒兩樣。外送員和夜班族最愛。', {'slot': 'body', 'armor': {'ac': 1}})
gear('leather_jacket', 'armor', 3600, 3.0, '騎士皮衣', 'riding jacket', '有護肘護肩的機車皮衣，穿上之後走路都會變得比較跩。', {'slot': 'body', 'armor': {'ac': 2, 'max_dex': 4}})
gear('kevlar_vest', 'armor', 8800, 6.0, '防彈背心', 'ballistic vest', '公會出租的防彈背心，前一個租的人在胸口留了一個凹痕。', {'slot': 'body', 'armor': {'ac': 4, 'max_dex': 2}})
gear('rain_coat', 'clothing', 900, 0.8, '防水外套', 'rain shell', '海霧市居民的標準配備。比雨傘可靠，比雨傘醜。', {'slot': 'cloak', 'temperature_tolerance': {'cold': 4, 'heat': 0}})
gear('focus_wand', 'tool', 2400, 0.2, '練習魔杖', 'practice wand', '學校合作社賣的入門魔杖，杖身刻著學號欄位。可以讓施法稍微穩一點。', {'slot': 'off_hand', 'focus': {'casting': 1, 'mana': 0}})
gear('conductor_staff', 'weapon', 5200, 1.6, '導能杖', 'conductor staff', '碳纖維杖身，杖頭嵌著以太晶片。可以拿來施法，也可以拿來敲人。', {'slot': 'main_hand', 'two_handed': True, 'focus': {'casting': 2, 'mana': 2},
     'weapon': W('1d6', 'bludgeoning', 'str', 'unarmed_combat')})
gear('aether_scarf', 'clothing', 4200, 0.3, '以太圍巾', 'aether scarf', '織進了導能纖維的圍巾，摸起來微微發熱。戴著它的時候，魔力恢復得快一點。', {'slot': 'cloak', 'temperature_tolerance': {'cold': 3, 'heat': 0}, 'focus': {'casting': 0, 'mana': 3}})

# ── things to give, keep or sell ──
for iid, cat, v, w, zh, en, desc in [
    ('cute_charm', 'misc', 60, 0.02, '扭蛋小物', 'capsule-toy charm', '一顆扭蛋轉出來的迷你吊飾。這一隻是戴著廚師帽的水豚。'),
    ('sleep_mask', 'clothing', 180, 0.05, '蒸氣眼罩', 'steam eye mask', '撕開會自己發熱的眼罩，薰衣草味。失眠的人的小確幸。'),
    ('wildflowers', 'misc', 150, 0.2, '一束野花', 'a bunch of wildflowers', '湖畔農場的野花，用牛皮紙包著。看起來很隨便，其實挑了很久。'),
    ('beeswax_candle', 'misc', 200, 0.3, '蜂蠟蠟燭', 'beeswax candle', '手工蜂蠟蠟燭，點起來有淡淡的蜂蜜味。'),
    ('engine_part', 'material', 480, 0.8, '魔導引擎零件', 'engine part', '一顆改裝用的以太節流閥。對懂的人來說是寶，對不懂的人來說是一塊很重的鐵。'),
    ('folklore_book', 'misc', 380, 0.5, '《海霧市怪談集》', 'Seamist Ghost Stories', '二手書店挖到的絕版書，書頁泛黃，有人用鉛筆在空白處寫了很多註解——有些註解的日期在未來。'),
    ('leather_gloves', 'clothing', 450, 0.2, '皮手套', 'leather gloves', '工作用的厚皮手套，越用越軟。'),
    ('sketchbook', 'misc', 260, 0.4, '速寫本', 'sketchbook', '厚磅數的空白速寫本，第一頁總是最難下筆。'),
    ('vinyl_record', 'misc', 900, 0.3, '黑膠唱片', 'vinyl record', '舊港區唱片行挖到的獨立樂團首版黑膠，封套有點磨損，這樣更有味道。'),
    ('guitar_picks', 'misc', 120, 0.01, '彈片組', 'guitar picks', '一盒十二片，顏色各不相同。樂手永遠在找彈片，彈片永遠在洗衣機裡。'),
    ('herbal_cigarettes', 'misc', 220, 0.05, '草本捲煙', 'herbal cigarettes', '鼠尾草和薄荷捲的煙，沒有菸草。聞起來像燒掉的花園。'),
    ('lip_balm', 'misc', 130, 0.02, '護唇膏', 'lip balm', '蜂蠟做的護唇膏，無香料。海風吹久了嘴唇會裂，這是生存必需品。'),
    ('blood_pack', 'misc', 300, 0.3, '血液配給包', 'blood ration', '吸血鬼裔的合法血液配給，醫療等級，冷藏保存。一包可以撐三天，如果省著點用。'),
    ('lucky_coin', 'misc', 80, 0.01, '許願池硬幣', 'wishing-well coin', '從市政廣場噴水池撈起來的一元硬幣。拿走別人的願望應該不太好吧。'),
    ('aether_shard', 'material', 600, 0.02, '以太碎晶', 'aether shard', '裂隙邊緣撿到的發光碎片，摸起來有點涼。黑市收，管理局也收——後者不付錢。'),
    ('beast_feather', 'material', 350, 0.05, '奇獸羽毛', 'beast feather', '彩虹色的長羽毛，在光下會變色。'),
    ('rust_scrap', 'material', 90, 1.0, '鏽蝕零件', 'rusted scrap', '一堆生鏽的魔導零件。洗一洗，說不定還能用。'),
    ('sea_glass', 'misc', 120, 0.05, '海玻璃', 'sea glass', '被海浪磨圓的玻璃，藍綠色，半透明。'),
    ('fishing_rod', 'tool', 900, 0.8, '釣竿', 'fishing rod', '碳纖維伸縮釣竿，附一盒假餌。'),
    ('trowel', 'tool', 300, 0.4, '小鏟子', 'trowel', '園藝用的小鏟子，握把是橘色的，掉在草裡很好找。'),
    ('flour', 'material', 60, 1.0, '麵粉', 'flour', '一公斤中筋麵粉。'),
    ('butter', 'material', 120, 0.25, '奶油', 'butter', '無鹽奶油，要冷藏。'),
    ('sugar', 'material', 40, 0.5, '砂糖', 'sugar', '一包砂糖。'),
    ('herb_bundle', 'material', 50, 0.05, '香草束', 'herb bundle', '迷迭香、百里香和一小把薄荷。'),
    ('mist_moss', 'material', 180, 0.05, '霧苔', 'mist moss', '只長在裂隙霧裡的淡紫色苔蘚，煉金的好材料。'),
    ('glow_cap', 'material', 140, 0.05, '螢光菇', 'glowcap', '在暗處會發出藍光的小香菇。不能吃，除非你想看到不存在的東西。'),
    ('iron_scrap', 'material', 120, 1.5, '廢鐵', 'scrap iron', '可以回收，也可以熔掉重做。'),
    ('lavender_seeds', 'material', 60, 0.05, '薰衣草種子', 'lavender seeds', '一小包薰衣草種子。'),
    ('tomato_seeds', 'material', 50, 0.05, '番茄種子', 'tomato seeds', '一小包小番茄種子。'),
    ('moonmint_seeds', 'material', 80, 0.05, '月光薄荷種子', 'moonmint seeds', '晚上會發出微光的薄荷，煉金系很愛用。'),
    ('lavender', 'material', 60, 0.05, '薰衣草', 'lavender', '一把新鮮的薰衣草。'),
    ('tomato', 'food', 30, 0.1, '小番茄', 'cherry tomatoes', '剛摘下來的小番茄，酸甜。'),
    ('moonmint', 'material', 90, 0.05, '月光薄荷', 'moonmint', '葉脈裡有微光的薄荷。'),
]:
    extra = eat(5, hunger=6, hydration=4) if iid == 'tomato' else {}
    item(iid, cat, v, w, zh, en, desc, **extra)

# Catches (food or material)
for iid, cat, v, w, zh, en, desc in [
    ('mullet', 'food', 120, 0.5, '烏魚', 'mullet', '港口最常見的魚。新鮮的時候很好吃，放一天就不太好吃。'),
    ('sea_bass', 'food', 260, 0.9, '鱸魚', 'sea bass', '漂亮的銀色鱸魚，魚販會跟你多聊兩句。'),
    ('lake_carp', 'food', 90, 0.8, '湖鯉', 'lake carp', '霧鏡湖的鯉魚，體型很肥，土味有點重。'),
    ('mist_trout', 'food', 220, 0.6, '霧鱒', 'mist trout', '鱗片帶點淡紫色的鱒魚，只在起霧的早上咬餌。'),
    ('glass_eel', 'food', 300, 0.3, '玻璃鰻', 'glass eel', '整條透明的小鰻魚，看得見牠的心臟在跳。'),
    ('rift_angler', 'material', 900, 1.2, '裂隙鮟鱇', 'rift angler', '頭上的燈籠會照出你忘掉的記憶。黑市高價收購。'),
    ('reef_crab', 'food', 180, 0.4, '礁蟹', 'reef crab', '殼上有發光紋路的螃蟹，蒸起來會變成橘色——光紋不會消失。'),
    ('tide_pearl', 'misc', 1500, 0.01, '潮汐珍珠', 'tide pearl', '在月光下會改變顏色的珍珠，據說海妖用它來記住歌。'),
]:
    item(iid, cat, v, w, zh, en, desc)

# Story things (bound): set by stories, cannot be sold or thrown away.
for iid, zh, en, desc in [
    ('acceptance_message', '入學通知（截圖）', 'acceptance notice (screenshot)', '霧聊上收到的入學通知，你截了圖，存了三份，還傳給了你媽。'),
    ('student_card', '學生證', 'student card', '聖羅蘭魔大的學生證，晶片可以刷宿舍門、圖書館和學餐。照片拍得很醜，大家的都是。'),
    ('ceremony_lamp', '典禮的燈', 'the ceremony lamp', '開學典禮上你點亮的那盞小燈。典禮結束後它就熄了，可是摸起來還是溫的。'),
    ('stacks_pass', '禁書區特許證', 'restricted-stacks pass', '一張蓋了三個章的特許證，有效期限：「直到管理員改變主意」。'),
    ('bell_rubbing', '鐘紋拓印', 'bell rubbing', '用鉛筆在紙上拓下來的鐘形花紋。你在不同的地方看過同一個圖案，太多次了。'),
]:
    item(iid, 'misc', 0, 0.02, zh, en, desc, bound=True)

# ── shops ──
def shop(sid, zh, en, loc, keeper, stock, buys=(), buys_at=0.5, funds=None, markup=None, hours=None):
    d = {'id': f'shop.{sid}', 'name_key': s(f'shop.{sid}.name', zh, en), 'location': loc,
         'stock': [{'item': f'item.{i}', 'quantity': q, 'restock_per_day': r} for i, q, r in stock], 'buys_at': buys_at, 'buys_categories': list(buys)}
    if keeper: d['keeper'] = f'npc.{keeper}'
    if funds: d['funds'] = funds
    if markup: d['markup'] = markup
    P.add('shop', d)


shop('moonlight_mart', '月光超商', 'Moonlight Mart', U + 'moonlight_mart', 'mart_unit',
     [('rice_ball', 20, 20), ('instant_noodles', 20, 15), ('water_bottle', 30, 30), ('energy_drink', 12, 10), ('black_coffee', 15, 15), ('bandage', 6, 3), ('cute_charm', 6, 2), ('sleep_mask', 4, 2), ('lip_balm', 5, 2)])
shop('calorie_buffet', '卡路里自助餐', 'Calorie Buffet', U + 'calorie_buffet', 'buffet_boss', [('bento', 30, 30), ('veg_stew', 10, 10), ('herb_tea', 10, 10)])
shop('latte_mistlamp', '煉金拿鐵 霧燈店', 'Alchemist Latte (Mistlamp)', U + 'latte', 'latte_manager', [('oat_latte', 30, 30), ('black_coffee', 30, 30), ('croissant', 15, 12), ('herb_tea', 15, 10)])
shop('latte_central', '煉金拿鐵 旗艦店', 'Alchemist Latte (Flagship)', CE + 'latte', 'barista_kai', [('oat_latte', 40, 40), ('black_coffee', 40, 40), ('croissant', 20, 15), ('sea_salt_caramel', 6, 4)])
shop('silver_badge', '銀牌', 'The Silver Badge', PT + 'silver_badge', 'eve_rossi', [('grilled_fish', 10, 10), ('fish_soup', 8, 8), ('craft_beer', 24, 24), ('smoked_jerky', 10, 6)],
     buys=['food'], funds=3000)
shop('fish_market', '海妖阿嬤的魚攤', 'Granny Siren\'s Stall', PT + 'fish_market', 'fish_granny', [('mullet', 12, 8), ('sea_bass', 6, 4), ('reef_crab', 6, 4), ('sea_glass', 4, 2)],
     buys=['food'], buys_at=0.6, funds=6000)
shop('mall', '海霧百貨', 'Seamist Department Store', CE + 'mall', 'mall_clerk_ming',
     [('rain_coat', 6, 2), ('padded_hoodie', 4, 2), ('leather_jacket', 2, 1), ('leather_gloves', 4, 2), ('sketchbook', 6, 3), ('vinyl_record', 3, 1), ('beeswax_candle', 6, 3), ('fishing_rod', 3, 1), ('trowel', 4, 2)], markup=1.1)
shop('rust_market', '鏽齒巷的攤子', 'Rust Tooth Stalls', R + 'alley', 'old_wrench',
     [('crowbar', 3, 1), ('pocket_knife', 4, 2), ('steel_sabre', 1, 1), ('kevlar_vest', 1, 1), ('engine_part', 4, 2), ('herbal_cigarettes', 10, 5), ('pain_tonic', 4, 2), ('blood_pack', 6, 3)],
     buys=['material', 'misc', 'weapon', 'armor'], buys_at=0.45, funds=20000)
shop('clinic', '鏽齒診所', 'Rust Tooth Clinic', R + 'clinic', 'carmen_reyes', [('pain_tonic', 6, 3), ('antivenom', 4, 2), ('bandage', 10, 5), ('focus_draught', 3, 1)])
shop('farm_stand', '蜂巢與苜蓿的小攤', 'Hive & Clover Stand', LK + 'farm', 'phoebe_green',
     [('honey_jar', 6, 3), ('herb_salad', 8, 6), ('wildflowers', 6, 4), ('beeswax_candle', 4, 2), ('lavender_seeds', 10, 5), ('tomato_seeds', 10, 5), ('moonmint_seeds', 6, 3), ('butter', 6, 4)],
     buys=['food', 'material'], buys_at=0.5, funds=5000)
shop('campus_coop', '學生合作社', 'Student Co-op', C + 'student_center', 'coop_fish',
     [('focus_wand', 3, 1), ('practice_sword', 2, 1), ('water_bottle', 20, 20), ('flour', 10, 5), ('sugar', 10, 5), ('butter', 6, 4), ('herb_bundle', 10, 6), ('cute_charm', 6, 3)])

# ── the university ──
DEPTS = [
    ('evocation', '塑能與能量工程學系', 'Evocation & Energy Engineering', C + 'forge', '元素塑能、以太電路、能量回收。課很硬，畢業的人搶著被電力公司挖走。'),
    ('soul', '死靈與靈魂法醫學系', 'Necromancy & Soul Forensics', C + 'soul_forensics', '死因鑑定、靈魂殘響、合法的亡者問訊。你會學到很多不該在晚餐時說的事。'),
    ('alchemy', '煉金與藥理學系', 'Alchemy & Pharmacology', C + 'alchemy_hall', '魔藥、藥理、煉金料理。實驗室聞起來像烘焙坊，偶爾像火災現場。'),
    ('illusion', '幻術與認知心理學系', 'Illusion & Cognitive Psychology', C + 'lecture_hall', '幻術、記憶、心理治療，還有一門所有人都必修的「魅惑倫理」。'),
    ('divination', '占星與數據預言學系', 'Astrology & Predictive Data', C + 'observatory', '星象、機率魔法、預測模型。一半用望遠鏡，一半用程式。'),
    ('artifice', '魔導機械學系', 'Arcane Engineering', C + 'forge', '魔導引擎、構裝體、改裝與符文工程。修不好的東西，在這裡會被修到更壞再修好。'),
    ('beasts', '奇獸飼育學系', 'Beast Husbandry', C + 'beast_park', '奇獸生態、保育、馴養與獸醫。你的衣服會永遠有毛。'),
    ('general', '共同教育中心', 'General Education', C + 'lecture_hall', '所有一年級都逃不掉的通識課。'),
]
for did, zh, en, loc, desc in DEPTS:
    P.add('department', {'id': f'department.{did}', 'name_key': s(f'department.{did}.name', zh, en), 'description_key': s(f'department.{did}.desc', desc), 'location': loc})


def course(cid, dept, zh, en, prof, skill, loc, sessions, credits, exam_attr, dc, desc, xp=14, requires=None):
    d = {'id': f'course.{cid}', 'department': f'department.{dept}', 'name_key': s(f'course.{cid}.name', zh, en), 'description_key': s(f'course.{cid}.desc', desc),
         'instructor_key': s(f'course.{cid}.instructor', prof), 'skill': f'skill.{skill}', 'location': loc,
         'sessions': [{'weekday': f'weekday.{d}', 'from': a, 'to': b} for d, a, b in sessions], 'credits': credits, 'xp_per_session': xp,
         'exam': {'attribute': exam_attr, 'dc': dc, 'label_key': s(f'course.{cid}.exam', f'{zh}期末考', f'{en} final')}}
    if requires: d['requires'] = {'skill': f'skill.{requires[0]}', 'level': requires[1]}
    P.add('course', d)


course('confluence_history', 'general', '交匯史', 'History of the Confluence', '通識中心・李老師', 'history', C + 'lecture_hall', [('mon', 9, 11)], 2, 'int', 12,
       '五百年前發生了什麼、之後又發生了什麼。期末考的申論題永遠是「交匯潮汐是天災還是人禍」，標準答案每年都不一樣。')
course('aether_basics', 'general', '以太基礎', 'Aether Fundamentals', '通識中心・普萊斯教授', 'arcane_theory', C + 'lecture_hall', [('tue', 9, 11), ('thu', 9, 11)], 2, 'int', 13,
       '以太是什麼、怎麼流動、為什麼施法前要先深呼吸。普萊斯教授的第一句話是：「這門課會當掉三分之一的人。」')
course('uni_writing', 'general', '大學寫作', 'Academic Writing', '通識中心・甘助教', 'linguistics', C + 'library', [('fri', 13, 15)], 2, 'int', 11,
       '怎麼寫報告、怎麼引用、怎麼不被抓到抄襲。最後一項老師沒教，但大家都想學。')
course('evocation_intro', 'evocation', '元素塑能導論', 'Introduction to Evocation', '普萊斯教授', 'elemental_magic', C + 'forge', [('mon', 13, 15), ('wed', 13, 15)], 3, 'int', 13,
       '火、雷、冰、風的基本塑形。第一週學怎麼點火，第二週學怎麼滅火，第三週學怎麼寫事故報告。')
course('soul_intro', 'soul', '靈魂法醫學概論', 'Introduction to Soul Forensics', '霍爾教授', 'necromancy', C + 'soul_forensics', [('tue', 13, 15), ('thu', 13, 15)], 3, 'wis', 13,
       '死亡之後，靈魂會留下什麼痕跡。霍爾教授說：「死人不說謊，但會說錯。」')
course('alchemy_intro', 'alchemy', '基礎煉金與藥理', 'Foundations of Alchemy', '陳教授', 'alchemy', C + 'alchemy_hall', [('mon', 9, 11), ('wed', 9, 11)], 3, 'int', 12,
       '秤量、萃取、蒸餾，還有實驗室安全守則第一條：不要喝你做出來的東西，除非老師喝過。')
course('pharmacology', 'alchemy', '藥理與治療', 'Pharmacology & Healing', '陳教授', 'healing', C + 'alchemy_hall', [('fri', 9, 12)], 2, 'wis', 13,
       '傷口、毒素、魔力反噬的急救處理。期末實作是幫同學包紮——同學是自願的，大部分。', requires=('alchemy', 1))
course('illusion_intro', 'illusion', '幻術與認知', 'Illusion & Cognition', '伊芙琳・哈特副教授', 'illusion', C + 'lecture_hall', [('mon', 15, 17), ('wed', 15, 17)], 3, 'cha', 13,
       '人怎麼看見、怎麼記得、怎麼被騙。哈特老師的考試出了名的難，出了名的公平，出了名的讓人懷疑自己的記憶。')
course('enchantment_ethics', 'illusion', '魅惑倫理', 'Ethics of Enchantment', '伊芙琳・哈特副教授', 'enchantment', C + 'lecture_hall', [('fri', 9, 11)], 2, 'wis', 12,
       '什麼時候可以影響別人的心，什麼時候絕對不行。全系必修，因為每年都有人以為自己是例外。')
course('divination_intro', 'divination', '星象與機率', 'Stars & Probability', '馬丁內斯教授', 'investigation', C + 'observatory', [('tue', 15, 17), ('thu', 15, 17)], 3, 'wis', 13,
       '一半天文，一半統計。馬丁內斯教授說預言跟天氣預報一樣，重點不是準不準，是你有沒有帶傘。')
course('artifice_intro', 'artifice', '魔導機械入門', 'Arcane Engineering I', '鄧肯教授', 'crafting', C + 'forge', [('tue', 9, 11), ('thu', 9, 11)], 3, 'int', 13,
       '以太引擎的拆裝、符文電路、構裝體的基本原理。鄧肯教授會在你裝錯的時候用矮人語罵你，翻譯起來大概是「再來一次」。')
course('rune_circuits', 'artifice', '符文電路', 'Rune Circuits', '鄧肯教授', 'rune_magic', C + 'forge', [('wed', 15, 17)], 2, 'int', 14,
       '把咒語刻進金屬裡，讓它自己運作。期末作業是做一個會自己開關的檯燈——比聽起來難多了。', requires=('crafting', 1))
course('beasts_intro', 'beasts', '奇獸生態與保育', 'Beast Ecology', '蘿絲・恩巴教授', 'animal_care', C + 'beast_park', [('mon', 9, 11), ('fri', 13, 15)], 3, 'wis', 12,
       '從家裡的使魔到林帶的獅鷲。助教蘇菲亞會帶實習，請穿你不在乎的衣服。')
course('summoning', 'beasts', '契約召喚', 'Contract Summoning', '蘿絲・恩巴教授', 'summoning', C + 'beast_park', [('thu', 15, 18)], 2, 'cha', 14,
       '和異界的小生物簽約。契約要公平，簽錯了牠會記你一輩子。', requires=('animal_care', 1))
course('combat_practicum', 'evocation', '實戰演練', 'Combat Practicum', '決鬥場・助教群', 'swordsmanship', C + 'duel_arena', [('wed', 18, 20), ('sat', 10, 12)], 2, 'dex', 12,
       '劍、盾、閃避，還有在法術打過來的時候不要愣住。實戰考核在學期末，地點保密。')

def club(cid, zh, en, loc, meets, skill, members, dues, desc):
    P.add('club', {'id': f'club.{cid}', 'name_key': s(f'club.{cid}.name', zh, en), 'description_key': s(f'club.{cid}.desc', desc), 'location': loc,
                   'meets': [{'weekday': f'weekday.{d}', 'from': a, 'to': b} for d, a, b in meets], 'skill': f'skill.{skill}',
                   'members': [f'npc.{m}' for m in members], 'dues': dues})


club('duelling', '魔法決鬥社', 'Duelling Club', C + 'duel_arena', [('tue', 18, 20), ('thu', 18, 20)], 'swordsmanship', ['kyra_vance', 'roderick_flint', 'jay_huang'], 300,
     '劍與法術的決鬥。社長羅德瑞克很愛說話，王牌凱拉很不愛說話。社費三百，護具自備。')
club('baking', '煉金烘焙社', 'Alchemy Baking Club', C + 'alchemy_hall', [('mon', 16, 19), ('fri', 16, 19)], 'cooking', ['nora_baker', 'margaret_chen', 'duoduo_bramble'], 200,
     '用煉金的方法做甜點。社辦永遠有剛出爐的東西，和一兩個被烤焦的實驗品。')
club('beast_care', '奇獸保育社', 'Beast Care Society', C + 'beast_park', [('wed', 16, 18)], 'animal_care', ['duoduo_bramble'], 100,
     '照顧園區裡的奇獸，週末去林帶做志工。社員的衣服上永遠有毛和抓痕。')
club('indie_band', '獨立樂團研究社', 'Indie Band Society', C + 'student_center', [('wed', 19, 22), ('sat', 15, 18)], 'performance', ['chloe_sterling', 'lian_sylvaine'], 250,
     '社辦的隔音很爛，所以大家都知道誰在練團。每學期末在「潮聲」辦一場聯合演出。')
club('art', '獨立藝術社', 'Independent Art Society', C + 'student_center', [('tue', 17, 20)], 'performance', ['serena_vesper'], 300,
     '油畫、速寫、裝置藝術，還有社長瑟琳娜的雞尾酒時間。模特兒是輪流的。')
club('tabletop', '桌上跑團社', 'Tabletop RPG Club', C + 'student_center', [('fri', 19, 23)], 'insight', ['jay_huang', 'mira_kovac'], 100,
     '每週五晚上開團。現實世界有魔法，你們還是要在桌上扮演魔法師——社長說這叫「後設樂趣」。')
club('urban_legends', '都市怪談研究社', 'Urban Legends Society', C + 'library', [('thu', 19, 21)], 'investigation', ['elena_valentine', 'gossip_eye', 'vivian_hsu'], 150,
     '收集海霧市的怪談，然後去現場確認。指導學姐艾琳娜說：「我們不是去找鬼，是去找鬼故事的作者。」')
club('stargazing', '星象觀測社', 'Stargazing Club', C + 'observatory', [('sat', 20, 23)], 'navigation', ['charlotte_lin'], 100,
     '在占星台頂樓看星星。霧大的晚上就改成在室內喝熱可可、聊天。')
club('moto', '魔導機車改裝社', 'Moto Workshop', C + 'forge', [('mon', 19, 22)], 'repair', ['kyra_vance'], 400,
     '改車、試車、被鄧肯教授罵。社員的手永遠洗不乾淨。')
club('gardening', '園藝社', 'Gardening Club', C + 'glasshouses', [('sat', 9, 12)], 'farming', ['margaret_chen'], 100,
     '照顧溫室、交換種子、跟會轉頭的植物保持距離。')
club('night_run', '夜跑社', 'Night Runners', C + 'track', [('tue', 21, 23), ('thu', 21, 23)], 'survival', ['mira_kovac', 'sofia_crawford'], 0,
     '晚上九點的操場。跑完去超商買冰的，這是社規。')

for rid, zh, en, skill, lvl, hours, tags, attr, dc, desc, done in [
    ('campus_myths', '校園七大不可思議', 'The Seven Campus Mysteries', 'investigation', 0, 8, ['study', 'archive'], 'int', 11,
     '每間大學都有七大不可思議，聖羅蘭有十二個。把它們整理成一份報告。', '你的報告被貼在都市怪談研究社的佈告欄上。有三個不可思議被你證明是假的，有一個你寫不下去。'),
    ('tide_patterns', '霧潮週期分析', 'Fog-Tide Periodicity', 'research', 1, 14, ['study'], 'int', 13,
     '用過去五十年的氣象資料，分析霧潮出現的規律。', '資料裡有一個每七年一次的高峰。下一次，是今年。'),
    ('beast_census', '園區奇獸普查', 'Park Beast Census', 'animal_care', 0, 10, ['garden'], 'wis', 11,
     '幫奇獸保育園區做年度普查，數清楚每一種奇獸。', '普查完成。園區的數字和管理局的登記少了一隻——一隻管理局不知道的。'),
    ('engine_efficiency', '以太引擎效率改良', 'Aether Engine Efficiency', 'crafting', 1, 16, ['workbench'], 'int', 14,
     '想辦法讓一台老舊的以太引擎多跑百分之十。', '你成功了，而且引擎現在會在發動時發出一聲很像貓叫的聲音。'),
]:
    P.add('research', {'id': f'research.{rid}', 'name_key': s(f'research.{rid}.name', zh, en), 'description_key': s(f'research.{rid}.desc', desc),
                       'skill': f'skill.{skill}', 'level': lvl, 'hours': hours, 'location_tags': tags,
                       'check': {'attribute': attr, 'dc': dc, 'label_key': s(f'research.{rid}.check', f'研究：{zh}', f'Research: {en}')},
                       'rewards': [{'experience': 60}, {'reputation': {'faction': 'faction.academy', 'delta': 3}}], 'completion_key': s(f'research.{rid}.done', done)})

for qid, zh, en, credits, req, desc in [
    ('first_year', '大一修業證明', 'First-Year Certificate', 12, ['course.aether_basics', 'course.confluence_history'], '修完大一的必修，拿到十二學分。不是什麼了不起的證書，但你媽會很高興。'),
    ('field_licence', '野外施法執照（初級）', 'Field Casting Licence (Basic)', 8, ['course.combat_practicum'], '通過實戰演練，可以在合法範圍內於公共場所施放第三級以下法術。'),
    ('apothecary_assistant', '藥劑助理資格', 'Apothecary Assistant', 6, ['course.alchemy_intro', 'course.pharmacology'], '可以在藥局打工，也可以理直氣壯地幫室友看感冒。'),
]:
    P.add('qualification', {'id': f'qualification.{qid}', 'name_key': s(f'qualification.{qid}.name', zh, en), 'description_key': s(f'qualification.{qid}.desc', desc),
                            'credits': credits, 'required': req, 'rewards': [{'reputation': {'faction': 'faction.academy', 'delta': 5}}, {'experience': 80}]})

# ── work ──
def job(jid, zh, en, loc, employer, shifts, wage, skill, attr, dc, faction, desc, requires=None):
    d = {'id': f'job.{jid}', 'name_key': s(f'job.{jid}.name', zh, en), 'description_key': s(f'job.{jid}.desc', desc), 'location': loc,
         'shifts': [{'weekdays': [f'weekday.{x}' for x in days] if days else [], 'from': a, 'to': b} for days, a, b in shifts],
         'wage': wage, 'skill': f'skill.{skill}', 'attribute': attr, 'dc': dc, 'faction': f'faction.{faction}'}
    if employer: d['employer'] = f'npc.{employer}'
    if requires: d['requires'] = requires
    P.add('job', d)


job('cafeteria', '學餐打菜', 'Cafeteria Server', C + 'cafeteria', 'bull_lee', [(None, 11, 14), (None, 17, 19)], 190, 'cooking', 'con', 10, 'academy',
    '在老李旁邊打菜、洗餐盤。包一餐，而且你會知道哪一天的雞腿最大隻。')
job('library', '圖書館工讀', 'Library Assistant', C + 'library', None, [(None, 13, 17), (None, 19, 22)], 200, 'research', 'int', 11, 'academy',
    '上架、借還書、叫醒睡著的人。夜班的時候可以順便讀書，前提是沒人來借書。')
job('barista', '咖啡廳店員', 'Café Barista', U + 'latte', 'latte_manager', [(None, 7, 11), (None, 15, 20)], 210, 'performance', 'cha', 11, 'seamist',
    '拉花、結帳、對奧客微笑。店長說笑容是制服的一部分。')
job('courier', '跑跑外送', 'Courier', U + 'mistlamp_street', None, [(None, 11, 14), (None, 17, 22)], 240, 'navigation', 'dex', 12, 'seamist',
    '騎車送餐，時薪看單量。雨天加成，被狗追不加成。')
job('fish_market', '漁市場幫手', 'Fish-Market Hand', PT + 'fish_market', 'fish_granny', [(None, 3, 8)], 230, 'fishing', 'str', 11, 'seamist',
    '凌晨三點到早上八點，搬冰塊、殺魚、聽阿嬤唱歌。很累，但阿嬤會塞魚給你帶回家。')
job('livehouse', 'Livehouse 吧台', 'Livehouse Bar', PT + 'livehouse', None, [(['wed', 'thu', 'fri', 'sat'], 19, 24)], 230, 'performance', 'cha', 12, 'seamist',
    '調酒、收杯子、在音樂最大聲的時候聽懂客人點什麼。')
job('farm', '農場幫工', 'Farmhand', LK + 'farm', 'phoebe_green', [(['sat', 'sun'], 6, 12)], 200, 'farming', 'con', 10, 'seamist',
    '除草、收成、餵雞、搬東西。菲比會付現金，加一罐蜂蜜。')
job('pit_runner', '拳場跑腿', 'Pit Runner', R + 'fight_pit', 'pit_bookie', [(None, 20, 24)], 320, 'deception', 'dex', 13, 'rust_tooth',
    '收注、傳話、在條子來的時候第一個知道。時薪很高，原因很明顯。', requires={'reputation': {'faction': 'faction.rust_tooth', 'min': 0}})
job('clinic', '診所助手', 'Clinic Assistant', R + 'clinic', 'carmen_reyes', [(None, 18, 23)], 280, 'healing', 'wis', 13, 'rust_tooth',
    '幫卡門壓住病人、遞器械、清理那些不能報警的傷口。', requires={'skill': 'skill.healing', 'level': 1})
job('guild_clerk', '公會文書', 'Guild Clerk', CE + 'guild', 'guild_hilde', [(['mon', 'tue', 'wed', 'thu', 'fri'], 9, 13)], 220, 'investigation', 'int', 11, 'guild',
    '整理委託、核對報告、蓋章。你會比任何人都早知道城市裡哪裡出事了。')

# ── homes ──
for rid, zh, en, loc, rent, comfort, store, landlord, price, starting, desc in [
    ('north_dorm', '北棟宿舍（四人房）', 'North Hall (quad)', C + 'north_dorm', 0, 0.9, 15, 'auntie_huang', None, True,
     '四人房，上舖下桌，熱水限時。學期內住宿費含在學費裡。'),
    ('south_dorm', '南棟宿舍（雙人房）', 'South Hall (double)', C + 'south_dorm', 1600, 1.0, 20, 'auntie_huang', None, False,
     '雙人房，有冷氣、有門禁、有黃阿姨。每週一千六。'),
    ('mistlamp_flat', '霧燈街雅房', 'Mistlamp Street Room', U + 'flats', 2200, 1.1, 40, 'landlord_kuo', None, False,
     '一個人一間，衛浴共用，窗外是霧燈街的招牌。每週兩千二，郭房東月初會親自來收。'),
    ('warehouse_loft', '倉庫閣樓', 'Warehouse Loft', PT + 'lofts', 2600, 1.15, 60, None, None, False,
     '挑高的閣樓，冬天很冷，但你可以在裡面打鼓。每週兩千六。'),
    ('tower_studio', '潮線大廈套房', 'Tideline Studio', CE + 'tower_flats', 4200, 1.3, 50, None, 4200000, False,
     '二十二樓的套房，有電梯、有管理員、有城市夜景。每週四千二，或者四百二十萬買下來。'),
    ('lake_manor', '湖畔莊園', 'Lakeside Manor', LK + 'manor', 0, 1.4, 300, 'realtor_dawn', 2800000, False,
     '三層樓、大花園、可以種東西的空地，還有一些不太好解釋的聲音。不出租，只賣，兩百八十萬。'),
]:
    d = {'id': f'residence.{rid}', 'name_key': s(f'residence.{rid}.name', zh, en), 'description_key': s(f'residence.{rid}.desc', desc), 'location': loc,
         'rent_per_week': rent, 'comfort': comfort, 'storage_kg': store, 'starting': starting}
    if landlord: d['landlord'] = f'npc.{landlord}'
    if price: d['price'] = price
    P.add('residence', d)

# ── growing, cooking, catching ──
SEAS = ['season.autumn', 'season.winter', 'season.spring', 'season.summer']
for cid, zh, en, seed, days, seasons, harvest, hmin, hmax in [
    ('lavender', '薰衣草', 'lavender', 'lavender_seeds', 6, ['season.spring', 'season.summer', 'season.autumn'], 'lavender', 3, 5),
    ('tomato', '小番茄', 'cherry tomatoes', 'tomato_seeds', 5, ['season.spring', 'season.summer'], 'tomato', 4, 7),
    ('moonmint', '月光薄荷', 'moonmint', 'moonmint_seeds', 4, SEAS, 'moonmint', 3, 5),
]:
    P.add('crop', {'id': f'crop.{cid}', 'name_key': s(f'crop.{cid}.name', zh, en), 'seed': f'item.{seed}', 'days': days, 'seasons': seasons, 'water_every': 2,
                   'harvest': {'item': f'item.{harvest}', 'min': hmin, 'max': hmax}})

for rid, zh, en, kind, inputs, outputs, skill, attr, dc, minutes, tags, level in [
    ('grilled_fish', '鹽烤魚', 'salt-grilled fish', 'cooking', [('mullet', 1)], [('grilled_fish', 1)], 'cooking', 'wis', 9, 20, ['kitchen'], 0),
    ('fish_soup', '鮮魚湯', 'fish soup', 'cooking', [('sea_bass', 1), ('herb_bundle', 1)], [('fish_soup', 2)], 'cooking', 'wis', 11, 40, ['kitchen'], 0),
    ('veg_stew', '燉菜', 'vegetable stew', 'cooking', [('tomato', 2), ('herb_bundle', 1)], [('veg_stew', 2)], 'cooking', 'wis', 10, 60, ['kitchen'], 0),
    ('croissant', '可頌', 'croissants', 'cooking', [('flour', 1), ('butter', 1)], [('croissant', 4)], 'cooking', 'dex', 12, 90, ['kitchen'], 0),
    ('sea_salt_caramel', '海鹽焦糖可頌', 'sea-salt caramel croissants', 'cooking', [('flour', 1), ('butter', 1), ('sugar', 1)], [('sea_salt_caramel', 3)], 'cooking', 'dex', 14, 120, ['kitchen'], 1),
    ('herb_tea', '花草茶', 'herbal tea', 'cooking', [('lavender', 1)], [('herb_tea', 2)], 'cooking', 'wis', 8, 15, ['kitchen'], 0),
    ('herbal_salve', '草藥膏', 'herbal salve', 'alchemy', [('herb_bundle', 2), ('moonmint', 1)], [('herbal_salve', 2)], 'alchemy', 'int', 11, 45, ['alchemy'], 0),
    ('pain_tonic', '止痛魔藥', 'pain tonic', 'alchemy', [('moonmint', 2), ('glow_cap', 1)], [('pain_tonic', 1)], 'alchemy', 'int', 13, 60, ['alchemy'], 1),
    ('antivenom', '解毒劑', 'antivenom', 'alchemy', [('mist_moss', 1), ('herb_bundle', 1)], [('antivenom', 1)], 'alchemy', 'int', 13, 60, ['alchemy'], 1),
    ('focus_draught', '專注藥水', 'focus draught', 'alchemy', [('moonmint', 1), ('black_coffee', 1)], [('focus_draught', 1)], 'alchemy', 'int', 12, 30, ['alchemy'], 0),
    ('beeswax_candle', '蜂蠟蠟燭', 'beeswax candle', 'crafting', [('honey_jar', 1)], [('beeswax_candle', 2)], 'crafting', 'dex', 10, 45, ['kitchen', 'workbench'], 0),
    ('engine_part', '翻新引擎零件', 'refurbished engine part', 'crafting', [('rust_scrap', 2)], [('engine_part', 1)], 'repair', 'int', 13, 120, ['workbench'], 0),
    ('focus_wand', '手工魔杖', 'hand-made wand', 'crafting', [('aether_shard', 1), ('iron_scrap', 1)], [('focus_wand', 1)], 'crafting', 'int', 14, 180, ['workbench'], 1),
]:
    P.add('recipe', {'id': f'recipe.{rid}', 'name_key': s(f'recipe.{rid}.name', zh, en), 'kind': kind,
                     'inputs': [{'item': f'item.{i}', 'quantity': q} for i, q in inputs], 'outputs': [{'item': f'item.{i}', 'quantity': q} for i, q in outputs],
                     'skill': f'skill.{skill}', 'attribute': attr, 'dc': dc, 'minutes': minutes, 'station_tags': tags, 'level': level})

for pid, zh, en, region, kind, cap, init, growth in [
    ('harbour_fish', '港口魚群', 'harbour fish', 'old_port', 'fish', 600, 0.8, 0.06), ('lake_fish', '霧鏡湖魚群', 'lake fish', 'mirror_lake', 'fish', 500, 0.8, 0.06),
    ('campus_pond', '校內小湖的魚', 'campus pond fish', 'campus', 'fish', 120, 0.7, 0.05), ('reef_life', '裂隙礁群', 'reef life', 'rift_sea', 'fish', 200, 0.7, 0.03),
    ('mist_herbs', '林帶藥草', 'Mist Belt herbs', 'mist_belt', 'plant', 300, 0.7, 0.08), ('mist_wolves', '霧狼', 'mist wolves', 'mist_belt', 'monster', 40, 0.6, 0.03),
]:
    P.add('population', {'id': f'population.{pid}', 'name_key': s(f'population.{pid}.name', zh, en), 'region': f'region.{region}', 'kind': kind,
                         'capacity': cap, 'initial': init, 'growth': growth})


def harvest(hid, zh, en, kind, tags, skill, attr, dc, minutes, entries, tool=None, hours=None):
    d = {'id': f'harvest.{hid}', 'name_key': s(f'harvest.{hid}.name', zh, en), 'kind': kind, 'location_tags': tags, 'skill': f'skill.{skill}',
         'attribute': attr, 'dc': dc, 'minutes': minutes,
         'entries': [{'item': f'item.{i}', 'weight': w, **({'min_level': lv} if lv else {}), **({'population': f'population.{p}'} if p else {})} for i, w, lv, p in entries]}
    if tool: d['tool'] = f'item.{tool}'
    if hours: d['hours'] = hours
    P.add('harvest_table', d)


harvest('harbour', '港口垂釣', 'harbour fishing', 'fishing', ['fishing'], 'fishing', 'wis', 11, 90,
        [('mullet', 5, 0, 'harbour_fish'), ('sea_bass', 2, 1, 'harbour_fish'), ('sea_glass', 1, 0, None)], tool='fishing_rod', hours=[4, 21])
harvest('night_fishing', '夜釣', 'night fishing', 'fishing', ['fishing'], 'fishing', 'wis', 13, 120,
        [('glass_eel', 3, 0, 'lake_fish'), ('lake_carp', 2, 0, 'lake_fish'), ('tide_pearl', 0.2, 2, None)], tool='fishing_rod', hours=[21, 4])
harvest('lake', '湖釣', 'lake fishing', 'fishing', ['reeds'], 'fishing', 'wis', 10, 90,
        [('lake_carp', 5, 0, 'lake_fish'), ('mist_trout', 2, 1, 'lake_fish')], tool='fishing_rod', hours=[5, 20])
harvest('reef', '礁群海釣', 'reef fishing', 'fishing', ['aether'], 'fishing', 'wis', 15, 120,
        [('reef_crab', 4, 0, 'reef_life'), ('rift_angler', 1, 2, 'reef_life'), ('tide_pearl', 0.5, 1, None)], tool='fishing_rod')
harvest('forage', '林帶採集', 'foraging in the Mist Belt', 'foraging', ['foraging'], 'survival', 'wis', 11, 60,
        [('herb_bundle', 5, 0, 'mist_herbs'), ('mist_moss', 2, 0, 'mist_herbs'), ('glow_cap', 2, 0, 'mist_herbs')])
harvest('scavenge', '撿拾以太碎晶', 'scavenging aether shards', 'mining', ['ore'], 'investigation', 'int', 13, 90,
        [('aether_shard', 2, 0, None), ('iron_scrap', 3, 0, None), ('rust_scrap', 3, 0, None)])
harvest('greenhouse', '溫室採集', 'greenhouse picking', 'foraging', ['herbs'], 'farming', 'wis', 9, 45,
        [('herb_bundle', 5, 0, None), ('lavender', 2, 0, None)])

# ── what bites back ──
def enemy(eid, zh, en, desc, ctype, level, hp, ac, init, attacks, xp, temperament='aggressive', resist=None, loot=()):
    P.add('enemy', {'id': f'enemy.{eid}', 'name_key': s(f'enemy.{eid}.name', zh, en), 'description_key': s(f'enemy.{eid}.desc', desc),
                    'creature_type': ctype, 'level': level, 'hp': hp, 'ac': ac, 'initiative': init,
                    'attacks': [{'id': f'attack.{eid}.{a}', 'name_key': s(f'attack.{eid}.{a}', az, ae), 'to_hit': th, 'damage': dmg, 'damage_type': dt,
                                 **({'applies': {'condition': ap[0], 'chance': ap[1]}} if ap else {})} for a, az, ae, th, dmg, dt, ap in attacks],
                    'resistances': resist or {}, 'temperament': temperament, 'experience': xp,
                    **({'loot': [{'item': f'item.{i}', 'chance': c} for i, c in loot]} if loot else {})})


enemy('training_construct', '練習構裝體', 'training construct', '決鬥場的練習用構裝體，黃銅外殼上貼滿了歷屆學生的貼紙。', 'construct', 1, 12, 11, 0,
      [('fist', '黃銅拳', 'brass fist', 2, '1d4', 'bludgeoning', None)], 40, 'relentless')
enemy('alley_thug', '巷子裡的混混', 'alley thug', '連帽衫、手指虎、一臉沒睡飽。他想要你的手機和錢包，順序不重要。', 'humanoid', 1, 11, 12, 1,
      [('knuckles', '手指虎', 'brass knuckles', 3, '1d4+1', 'bludgeoning', None)], 50, 'cowardly', loot=[('rust_scrap', 0.3)])
enemy('mist_wolf', '霧狼', 'mist wolf', '毛色像濕掉的灰燼，眼睛是兩點淡紫色。牠們成群出現，從霧裡，也像是從霧本身。', 'beast', 2, 9, 12, 3,
      [('bite', '撕咬', 'bite', 4, '1d6', 'piercing', ('condition.bleeding', 0.2))], 55, 'aggressive', loot=[('beast_feather', 0.1)])
enemy('rift_leech', '裂隙水蛭', 'rift leech', '一條手臂長的半透明水蛭，身體裡流著以太的光。被牠吸過的地方會麻上好幾天。', 'beast', 2, 14, 11, 1,
      [('latch', '吸附', 'latch', 4, '1d6', 'necrotic', ('condition.weakness', 0.25))], 80, 'aggressive', loot=[('aether_shard', 0.3)])
enemy('drain_lurker', '排水道潛伏者', 'drain lurker', '有太多關節的東西，蜷縮在排水管的陰影裡。牠動起來的時候，你聽見指甲刮過磚牆。', 'beast', 2, 13, 12, 2,
      [('claws', '利爪', 'claws', 4, '1d6+1', 'slashing', ('condition.poison', 0.25)), ('lash', '鞭刺', 'lash', 3, '1d4+1', 'piercing', ('condition.bleeding', 0.3))], 90, 'aggressive', loot=[('rust_scrap', 0.5)])
enemy('bell_wraith', '鐘之亡靈', 'bell wraith', '一團人形的霧，胸口的位置有一口小小的、沒有鐘舌的鐘。它靠近的時候，你耳鳴。', 'spirit', 2, 7, 12, 4,
      [('toll', '無聲之鐘', 'silent toll', 3, '1d4+1', 'psychic', ('condition.fear', 0.15))], 45, 'relentless', resist={'piercing': 0.5}, loot=[('aether_shard', 0.6)])
enemy('cultist', '潮下之眼的信徒', 'Eye Below cultist', '灰色斗篷，平凡的臉，平凡到你在捷運上一定見過。他念的禱詞讓空氣變得很重。', 'humanoid', 3, 20, 12, 1,
      [('dagger', '儀式匕首', 'ritual dagger', 4, '1d4+2', 'piercing', None), ('hex', '沉鐘詛咒', 'drowned-bell hex', 4, '1d6', 'psychic', ('condition.curse', 0.2))], 150, 'relentless')
enemy('rogue_construct', '失控構裝體', 'rogue construct', '一台被黑市改裝過頭的工業構裝體，核心燒得發紅，已經分不清誰是主人。', 'construct', 4, 30, 14, 0,
      [('press', '液壓臂', 'hydraulic arm', 5, '1d10+2', 'bludgeoning', None), ('arc', '電弧', 'arc', 4, '1d8', 'lightning', ('condition.paralysis', 0.15))], 260, 'relentless', resist={'poison': 0}, loot=[('engine_part', 0.8)])
enemy('deep_sentinel', '沉堂守衛', 'Sunken Nave sentinel', '石頭和鐘做成的守衛，比交匯潮汐還老。它守著一扇門，門後面有東西在敲。', 'construct', 4, 26, 13, 1,
      [('halberd', '鐘斧', 'bell-axe', 5, '1d8+1', 'slashing', None), ('peal', '震鳴', 'peal', 4, '1d6', 'thunder', ('condition.fear', 0.25))], 320, 'relentless', resist={'piercing': 0.5}, loot=[('aether_shard', 1.0)])


def encounter(eid, zh, en, intro, foes, lethal, victory, rescue=None, ambush=None):
    d = {'id': f'encounter.{eid}', 'name_key': s(f'encounter.{eid}.name', zh, en), 'intro_key': s(f'encounter.{eid}.intro', intro),
         'enemies': [{'enemy': f'enemy.{e}', 'count': c} for e, c in foes], 'lethal': lethal, 'victory_key': s(f'encounter.{eid}.victory', victory)}
    if rescue:
        d['rescue'] = {'location': rescue[0], 'text_key': s(f'encounter.{eid}.rescue', rescue[1])}
    if ambush:
        loc, a, b, chance = ambush
        d['ambush'] = {'location': loc, 'hours': [{'from': a, 'to': b}] if a < b else [{'from': a, 'to': 24}, {'from': 0, 'to': b}], 'chance': chance}
    P.add('encounter', d)


encounter('yard_construct', '練習構裝體', 'Training construct', '練習構裝體的眼睛亮起綠燈，喇叭用合成音說：「請擺出防禦姿勢。」', [('training_construct', 1)], False,
          '構裝體的燈轉成紅色，喇叭說：「訓練結束，表現：尚可。」你很確定它在嘲笑你。')
encounter('alley_mugging', '暗巷', 'Mugging', '兩個人從巷子另一頭走過來，一個人把手插在口袋裡，另一個人沒有。「同學，借點錢？」', [('alley_thug', 2)], False,
          '他們跑了，一個還掉了一隻拖鞋。你的心跳過了很久才慢下來。', ('location.campus.infirmary', '有人報了警。你在醫護中心醒來，錢包少了一半，護理師在幫你包紮。'),
          ambush=(R + 'alley', 22, 4, 0.08))
encounter('mist_wolves', '霧中的狼', 'A wolf in the mist', '霧裡有一對淡紫色的眼睛。牠不叫，只是慢慢地繞著你走——你很確定，霧的另一邊還有別的。', [('mist_wolf', 1)], True,
          '狼群退回霧裡，像牠們從來沒出現過。只有地上的爪痕證明不是你的幻覺。', ('location.mist.ranger_station', '巡林員把你從霧裡拖回巡林站。蘇菲亞一邊幫你上藥，一邊罵你為什麼一個人進來。'),
          ambush=(MB + 'fence', 0, 24, 0.2))
encounter('rift_leeches', '水裡的東西', 'Something in the water', '水面下有東西在發光，而且在靠近。', [('rift_leech', 2)], True,
          '水蛭沉回水底，光慢慢暗下去。', ('location.port.pier', '船長把你拉上船，說你運氣很好，牠們通常不會放人回來。'),
          ambush=('location.sea.reef', 0, 24, 0.15))
encounter('drain_lurker', '排水道', 'The drains', '手電筒照到的那一瞬間，牠展開了。你數不清牠有幾條腿。', [('drain_lurker', 1)], True,
          '牠縮回管線深處，留下一道長長的刮痕。', ('location.port.warehouse_row', '你不記得自己怎麼爬出排水道的，醒來時躺在倉庫街的垃圾桶旁，天已經亮了。'),
          ambush=('location.ruins.drain_gate', 0, 24, 0.3))
encounter('bell_wraiths', '鐘之亡靈', 'The bell wraiths', '鐘之廳裡的鐘全部同時晃了一下。三團霧從鐘的下面站了起來。', [('bell_wraith', 2)], True,
          '霧散了，鐘停了。安靜得可怕。', ('location.campus.forbidden_stacks', '你在禁書區的地板上醒來，艾格妮絲坐在旁邊看書，頭也不抬：「你欠我一杯咖啡。」'))
encounter('cultists', '潮下之眼', 'The Eye Below', '灰色斗篷的人們停止念誦，同時轉頭看你。他們的表情很平靜，平靜得像早就在等你。', [('cultist', 2)], True,
          '剩下的人逃進黑暗裡，留下一地蠟燭和沒念完的禱詞。', ('location.rust.clinic', '你在鏽齒診所醒來，卡門叼著煙看你：「你運氣很好。下次記得帶腦子。」'))
encounter('rogue_construct', '失控構裝體', 'Rogue construct', '倉庫深處傳來液壓的嘶聲。一台三公尺高的工業構裝體轉過身，核心紅得像要爆炸。', [('rogue_construct', 1)], True,
          '核心熄滅，構裝體跪倒在地，發出一聲很長、很像嘆氣的聲音。', ('location.rust.clinic', '你在鏽齒診所醒來，身上纏滿繃帶。卡門說構裝體被人關掉了，但她不肯告訴你是誰。'))
encounter('deep_sentinel', '沉堂守衛', 'The Sentinel', '石頭守衛的眼睛亮了。它抬起鐘斧，整座沉堂的水面都在震動。', [('deep_sentinel', 1)], True,
          '守衛的身體一塊一塊地崩落，最後只剩下胸口那口鐘，在水面上漂。', ('location.ruins.bell_hall', '你醒在鐘之廳的地上，不記得自己怎麼回來的。耳邊還有一聲很遠的鐘響。'))

P.emit()
