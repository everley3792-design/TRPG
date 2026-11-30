"""Everyday life in Seamist City: things you can own, eat and sell, the shops, the
university's seven departments, courses, clubs and research, jobs, homes, crops,
recipes, what can be caught or gathered, and what bites back (WORLD_BIBLE §3–5)."""
from common import Pack

P = Pack('life', 'seamist')
s = P.s
C, U, PT, CE, R, ST, LK, MB = ('location.campus.', 'location.uni.', 'location.port.', 'location.central.', 'location.rust.',
                              'location.starlight.', 'location.lake.', 'location.mist.')
WK = ['weekday.mon', 'weekday.tue', 'weekday.wed', 'weekday.thu', 'weekday.fri']


PENCE = 2.5  # authored prices (old units) → pence


def money(v):
    return int(round(v * PENCE / 5) * 5) if v else 0


def item(iid, cat, value, weight, zh, en, desc, **extra):
    value = money(value)
    d = {'id': f'item.{iid}', 'name_key': s(f'item.{iid}.name', zh, en), 'description_key': s(f'item.{iid}.desc', desc),
         'category': cat, 'weight': weight, 'value': value}
    d.update(extra)
    P.add('item', d)


def eat(minutes, **deltas):
    return {'consumable': {'minutes': minutes, 'need_deltas': {f'need.{k}': v for k, v in deltas.items()}}}


# ── food & drink ──
item('rice_ball', 'food', 35, 0.15, '肉派', 'pork pie', '雜貨鋪冷藏櫃裡的小肉派，酥皮有點軟了。配一點芥末，可以撐到下一頓。', **eat(5, hunger=22))
item('instant_noodles', 'food', 45, 0.1, '烤豆子罐頭', 'tin of beans', '倒進鍋裡熱三分鐘，或者等不及就直接吃。考試週的主食，營養學的敵人。', **eat(10, hunger=30, hydration=5))
item('fried_chicken', 'food', 80, 0.3, '炸魚薯條', 'fish and chips', '一份用報紙包著的炸魚薯條，醋灑得太多，鹽也是。深夜吃最好吃，隔天早上最後悔。', **eat(10, hunger=35, social=4))
item('bento', 'food', 95, 0.5, '牧羊人派', 'shepherd\'s pie', '一大份牧羊人派，馬鈴薯泥烤得焦黃，底下是燉羊肉。分量足夠讓人原諒這個世界一個下午。', **eat(15, hunger=55))
item('croissant', 'food', 60, 0.1, '可頌', 'croissant', '層次分明，一咬就落一地酥皮。最好在麵包坊門口吃掉；留到下午，它會變成一個悲傷的麵包。', **eat(5, hunger=18, energy=3))
item('garlic_bread', 'food', 40, 0.2, '司康', 'scone', '還溫著的司康，配一小碟凝脂奶油和草莓果醬。先抹奶油還是先抹果醬，是一個可以讓朋友絕交的問題。', **eat(5, hunger=20))
item('sea_salt_caramel', 'food', 70, 0.1, '海鹽焦糖可頌', 'sea-salt caramel croissant', '烘焙會的招牌：焦糖的苦，海鹽的鹹，恰好抵消。據說是諾拉在一個睡不著的夜裡想出來的。', **eat(5, hunger=20, social=3))
item('smoked_jerky', 'food', 90, 0.1, '燻肉乾', 'smoked jerky', '巡林人帶在身上的那種，硬得可以拿來防身。越嚼越香，嚼到下巴痠為止。', **eat(10, hunger=25))
item('honey_jar', 'food', 220, 0.5, '鏡湖蜂蜜', 'Mirror Lake honey', '菲比農場的百花蜜，標籤是手寫的。罐子很沉，打開來聞，像整個夏天。', **eat(5, hunger=12, energy=4))
item('grilled_fish', 'food', 120, 0.3, '烤鯖魚', 'grilled mackerel', '撒了粗鹽的烤鯖魚，皮焦肉嫩，擠一點檸檬。配一片黑麥麵包，就是一整晚的好心情。', **eat(15, hunger=45))
item('fish_soup', 'food', 150, 0.6, '魚湯', 'fish chowder', '奶油、馬鈴薯、燻黑線鱈，裝在一只厚陶碗裡。喝完全身發熱，感冒好了一半。', **eat(15, hunger=50, hydration=20))
item('herb_salad', 'food', 90, 0.2, '香草沙拉', 'herb salad', '農場直送的嫩葉和香草，淋一點蜂蜜油醋。健康得讓人有點心虛。', **eat(10, hunger=22, hydration=5))
item('veg_stew', 'food', 130, 0.6, '燉菜', 'vegetable stew', '把食品櫃裡剩下的東西全丟進鍋裡燉一個鐘頭，結果出乎意料地好吃。', **eat(15, hunger=55, hydration=10))
item('water_bottle', 'drink', 25, 0.6, '一瓶水', 'bottle of water', '一瓶泉水，玻璃瓶，喝完可以退瓶子。', **eat(5, hydration=45))
item('oat_latte', 'drink', 80, 0.4, '一壺伯爵茶', 'pot of Earl Grey', '黃銅壺的招牌：一壺伯爵茶，附牛奶和兩塊方糖。據說可以讓人專注一個鐘頭——菜單上是這樣寫的。', **eat(5, hydration=25, energy=10))
item('black_coffee', 'drink', 55, 0.3, '黑咖啡', 'black coffee', '不加糖，不加奶。苦得很誠實。', **eat(5, hydration=20, energy=12))
item('energy_drink', 'drink', 50, 0.3, '提神藥酒', 'pick-me-up tonic', '藥房賣的小瓶提神藥酒，顏色像融化的麥芽糖，味道像薑和鐵鏽。有效；代價會在凌晨三點來收。', **eat(5, hydration=15, energy=25, sleep=-10))
item('herb_tea', 'drink', 70, 0.2, '花草茶', 'herbal tea', '洋甘菊、薰衣草，加一點檸檬馬鞭草。適合睡不著的人，也適合假裝自己睡得著的人。', **eat(10, hydration=30, energy=4))
item('craft_beer', 'drink', 160, 0.5, '琥珀艾爾', 'amber ale', '銀牌自釀的琥珀艾爾，瓶身上畫著一隻戴獵帽的貓。', **eat(10, hydration=20, social=8, energy=-3))
item('cocktail_bitters', 'misc', 240, 0.2, '苦精', 'cocktail bitters', '一小瓶手工苦精，調酒的秘密武器。單喝的話，會苦到讓你重新思考人生。')

# ── medicine ──
item('bandage', 'medicine', 60, 0.1, '繃帶', 'bandage', '藥房買的亞麻繃帶，一捲。止血、固定、讓人安心。', consumable={'minutes': 10, 'heal': '1d4', 'remove_conditions': ['condition.bleeding'], 'usable_in_combat': True})
item('pain_tonic', 'medicine', 280, 0.1, '止痛藥劑', 'pain tonic', '藥房櫃台後面的那種，要出示學生證才買得到。喝起來像薄荷和鐵鏽。', consumable={'minutes': 5, 'heal': '2d4+2', 'remove_conditions': ['condition.battered'], 'usable_in_combat': True})
item('antivenom', 'medicine', 240, 0.1, '解毒劑', 'antivenom', '巡林小屋的標準配備。扎在大腿上很痛，但總比中毒好。', consumable={'minutes': 10, 'heal': '1d4', 'remove_conditions': ['condition.poison'], 'usable_in_combat': True})
item('herbal_salve', 'medicine', 150, 0.1, '草藥膏', 'herbal salve', '自己熬的草藥膏，綠綠的，聞起來像雨後的草地。', consumable={'minutes': 5, 'heal': '1d6+1', 'usable_in_combat': True})
item('focus_draught', 'medicine', 200, 0.2, '專注藥劑', 'focus draught', '煉金學生考前的秘密武器。合法，但不太被鼓勵。', consumable={'minutes': 5, 'need_deltas': {'need.energy': 35, 'need.sleep': 10}})

# ── gear ──
def gear(iid, cat, value, weight, zh, en, desc, equip):
    item(iid, cat, value, weight, zh, en, desc, equipment=equip)


W = lambda dmg, typ, attr, skill, reach='melee': {'damage': dmg, 'damage_type': typ, 'attribute': attr, 'skill': f'skill.{skill}', 'reach': reach}
gear('pocket_knife', 'weapon', 350, 0.2, '折刀', 'pocket knife', '一把骨柄折刀，附開瓶器。合法，只要你不拿出來晃。', {'slot': 'main_hand', 'weapon': W('1d4', 'piercing', 'dex', 'swordsmanship')})
gear('practice_sword', 'weapon', 1800, 1.0, '練習劍', 'practice sword', '決鬥社的制式練習劍，刃是鈍的；打到身上，還是很痛。', {'slot': 'main_hand', 'weapon': W('1d6', 'slashing', 'dex', 'swordsmanship')})
gear('steel_sabre', 'weapon', 4800, 1.4, '騎兵軍刀', 'cavalry sabre', '公會倉庫流出來的舊軍刀，刃口重新磨過，握柄纏著新的皮繩。', {'slot': 'main_hand', 'weapon': W('1d8', 'slashing', 'str', 'swordsmanship')})
gear('compound_bow', 'weapon', 3200, 1.0, '紫杉長弓', 'yew longbow', '獵人用的紫杉長弓，弓臂打過蠟。拉起來比看起來重得多。', {'slot': 'main_hand', 'two_handed': True, 'weapon': W('1d6', 'piercing', 'dex', 'archery', 'ranged')})
gear('crowbar', 'weapon', 600, 1.5, '鐵撬', 'crowbar', '五金行買的鐵撬。用途很多，其中大部分都不太合法。', {'slot': 'main_hand', 'weapon': W('1d6', 'bludgeoning', 'str', 'unarmed_combat')})
gear('riot_shield', 'armor', 1500, 2.0, '巡警盾', 'constable\'s shield', '橡木包鐵的小圓盾，背面還刻著舊碼頭警署的編號。', {'slot': 'off_hand', 'armor': {'ac': 1}})
gear('padded_hoodie', 'armor', 1200, 1.5, '襯墊大衣', 'padded coat', '內襯防刃纖維的厚大衣，看起來和一般的沒有兩樣。信差和值夜班的人都愛穿。', {'slot': 'body', 'armor': {'ac': 1}})
gear('leather_jacket', 'armor', 3600, 3.0, '騎手皮衣', 'riding leathers', '有護肘護肩的騎手皮衣。穿上之後，走路都會不自覺地神氣起來。', {'slot': 'body', 'armor': {'ac': 2, 'max_dex': 4}})
gear('kevlar_vest', 'armor', 8800, 6.0, '鎖子背心', 'mail vest', '公會出租的細鎖子背心，前一位租用者在胸口留下了一個凹痕。', {'slot': 'body', 'armor': {'ac': 4, 'max_dex': 2}})
gear('rain_coat', 'clothing', 900, 0.8, '油布雨衣', 'oilskin coat', '海霧市居民的標準配備。比雨傘可靠，也比雨傘難看。', {'slot': 'cloak', 'temperature_tolerance': {'cold': 4, 'heat': 0}})
gear('focus_wand', 'tool', 2400, 0.2, '練習魔杖', 'practice wand', '學院合作社賣的入門魔杖，杖身刻著學院的紋章。能讓施法稍微穩一點。', {'slot': 'off_hand', 'focus': {'casting': 1, 'mana': 0}})
gear('conductor_staff', 'weapon', 5200, 1.6, '導能杖', 'conductor staff', '黑檀木杖身，杖頭嵌著一枚以太水晶。可以拿來施法，也可以拿來敲人。', {'slot': 'main_hand', 'two_handed': True, 'focus': {'casting': 2, 'mana': 2},
     'weapon': W('1d6', 'bludgeoning', 'str', 'unarmed_combat')})
gear('aether_scarf', 'clothing', 4200, 0.3, '以太圍巾', 'aether scarf', '織進了導能絲線的羊毛圍巾，摸起來微微發熱。圍著它，魔力恢復得快一點。', {'slot': 'cloak', 'temperature_tolerance': {'cold': 3, 'heat': 0}, 'focus': {'casting': 0, 'mana': 3}})

# ── things to give, keep or sell ──
for iid, cat, v, w, zh, en, desc in [
    ('cute_charm', 'misc', 60, 0.02, '黃銅小吊飾', 'brass trinket', '市集小攤上的黃銅小吊飾。這一隻是戴著廚師帽的刺蝟。'),
    ('sleep_mask', 'clothing', 180, 0.05, '薰衣草眼枕', 'lavender eye pillow', '絲質的小眼枕，裡面填著乾燥薰衣草。失眠者的小小慰藉。'),
    ('wildflowers', 'misc', 150, 0.2, '一束野花', 'a bunch of wildflowers', '湖畔農場的野花，用牛皮紙包著。看起來很隨意，其實挑了很久。'),
    ('beeswax_candle', 'misc', 200, 0.3, '蜂蠟蠟燭', 'beeswax candle', '手工蜂蠟蠟燭，點起來有淡淡的蜂蜜香。'),
    ('engine_part', 'material', 480, 0.8, '引擎零件', 'engine part', '一顆改裝用的以太節流閥。對懂的人是寶貝，對不懂的人是一塊很重的鐵。'),
    ('folklore_book', 'misc', 380, 0.5, '《海霧鬼話》', 'Seamist Ghost Stories', '舊書店裡挖到的絕版書，書頁泛黃。有人用鉛筆在空白處寫了很多眉批——其中幾條的日期，是在未來。'),
    ('leather_gloves', 'clothing', 450, 0.2, '皮手套', 'leather gloves', '小羊皮手套，越戴越軟。'),
    ('sketchbook', 'misc', 260, 0.4, '速寫本', 'sketchbook', '厚紙空白速寫本。第一頁總是最難下筆。'),
    ('vinyl_record', 'misc', 900, 0.3, '留聲機唱片', 'gramophone record', '舊碼頭唱片行淘到的初版唱片，封套有點磨損——這樣更有味道。'),
    ('guitar_picks', 'misc', 120, 0.01, '一盒撥片', 'tin of plectrums', '一小鐵盒玳瑁撥片，十二片，顏色各不相同。樂手永遠在找撥片，撥片永遠在洗衣籃裡。'),
    ('herbal_cigarettes', 'misc', 220, 0.05, '藥草捲菸', 'herbal cigarettes', '鼠尾草和薄荷捲的菸，不含菸草。聞起來像一座燒掉的花園。'),
    ('lip_balm', 'misc', 130, 0.02, '護唇膏', 'lip salve', '一小錫盒蜂蠟護唇膏。海風吹久了嘴唇會裂，這是生活必需品。'),
    ('blood_pack', 'misc', 300, 0.3, '血液配給', 'blood ration', '吸血鬼裔的合法血液配給，醫院等級，須冷藏。省著點用，一份可以撐三天。'),
    ('lucky_coin', 'misc', 80, 0.01, '許願池的硬幣', 'wishing-well penny', '從市政廣場噴泉撈起來的一便士。拿走別人的願望，似乎不太好。'),
    ('aether_shard', 'material', 600, 0.02, '以太碎晶', 'aether shard', '裂隙邊緣撿來的發光碎片，摸起來有點涼。黑市收，裂隙署也收——後者不付錢。'),
    ('beast_feather', 'material', 350, 0.05, '奇獸羽毛', 'beast feather', '一根虹彩色的長羽毛，在光下會變色。'),
    ('rust_scrap', 'material', 90, 1.0, '鏽蝕零件', 'rusted scrap', '一堆生鏽的機械零件。洗一洗，說不定還能用。'),
    ('sea_glass', 'misc', 120, 0.05, '海玻璃', 'sea glass', '被浪磨圓的玻璃，藍綠色，半透明。'),
    ('fishing_rod', 'tool', 900, 0.8, '釣竿', 'fishing rod', '竹製的伸縮釣竿，附一盒毛鉤。'),
    ('trowel', 'tool', 300, 0.4, '小鏟子', 'trowel', '園藝用的小鏟子，握柄漆成紅色，掉在草裡很好找。'),
    ('flour', 'material', 60, 1.0, '麵粉', 'flour', '一袋麵粉。'),
    ('butter', 'material', 120, 0.25, '奶油', 'butter', '一塊鹹奶油，要放在陰涼處。'),
    ('sugar', 'material', 40, 0.5, '砂糖', 'sugar', '一包砂糖。'),
    ('herb_bundle', 'material', 50, 0.05, '香草束', 'herb bundle', '迷迭香、百里香，和一小把薄荷。'),
    ('mist_moss', 'material', 180, 0.05, '霧苔', 'mist moss', '只長在裂隙殘霧裡的淡紫色苔蘚，煉金的好材料。'),
    ('glow_cap', 'material', 140, 0.05, '螢光菇', 'glowcap', '在暗處會發藍光的小蘑菇。不能吃——除非你想看見不存在的東西。'),
    ('iron_scrap', 'material', 120, 1.5, '廢鐵', 'scrap iron', '可以賣給收破爛的，也可以熔掉重打。'),
    ('lavender_seeds', 'material', 60, 0.05, '薰衣草種子', 'lavender seeds', '一小紙包薰衣草種子。'),
    ('tomato_seeds', 'material', 50, 0.05, '番茄種子', 'tomato seeds', '一小紙包櫻桃番茄種子。'),
    ('moonmint_seeds', 'material', 80, 0.05, '月光薄荷種子', 'moonmint seeds', '夜裡會發微光的薄荷，煉金學院的人很愛用。'),
    ('lavender', 'material', 60, 0.05, '薰衣草', 'lavender', '一把新鮮的薰衣草。'),
    ('tomato', 'food', 30, 0.1, '櫻桃番茄', 'cherry tomatoes', '剛摘下來的櫻桃番茄，酸甜。'),
    ('moonmint', 'material', 90, 0.05, '月光薄荷', 'moonmint', '葉脈裡帶著微光的薄荷。'),
]:
    extra = eat(5, hunger=6, hydration=4) if iid == 'tomato' else {}
    item(iid, cat, v, w, zh, en, desc, **extra)

# Catches (food or material)
for iid, cat, v, w, zh, en, desc in [
    ('mullet', 'food', 120, 0.5, '鯖魚', 'mackerel', '港口最常見的魚。新鮮的時候很好吃，放上一天就差多了。'),
    ('sea_bass', 'food', 260, 0.9, '鱸魚', 'sea bass', '漂亮的銀色鱸魚。魚販看到它，會跟你多聊兩句。'),
    ('lake_carp', 'food', 90, 0.8, '湖鯉', 'lake carp', '鏡湖的鯉魚，很肥，帶點泥味。'),
    ('mist_trout', 'food', 220, 0.6, '霧鱒', 'mist trout', '鱗片帶著淡紫色的鱒魚，只在起霧的清晨咬鉤。'),
    ('glass_eel', 'food', 300, 0.3, '玻璃鰻', 'glass eel', '通體透明的小鰻魚，看得見牠的心在跳。'),
    ('rift_angler', 'material', 900, 1.2, '裂隙鮟鱇', 'rift angler', '頭上的燈籠能照出你遺忘的記憶。黑市高價收購。'),
    ('reef_crab', 'food', 180, 0.4, '礁蟹', 'reef crab', '殼上有發光紋路的螃蟹，蒸熟後會變成橘色——光紋卻不會消失。'),
    ('tide_pearl', 'misc', 1500, 0.01, '潮汐珍珠', 'tide pearl', '在月光下會變色的珍珠。據說海妖用它來記住歌。'),
]:
    item(iid, cat, v, w, zh, en, desc)

# Story things (bound): set by stories, cannot be sold or thrown away.
for iid, zh, en, desc in [
    ('acceptance_message', '錄取信', 'letter of admission', '一封蓋著學院火漆的信，信紙厚得像布。你讀了不下四十遍，摺痕已經開始發白。'),
    ('student_card', '學生證', 'college card', '聖羅蘭學院的學生證，一張硬紙卡，蓋著鋼印。可以進出門房、借書、在大廳吃飯。照片拍得很醜——每個人的都是。'),
    ('ceremony_lamp', '典禮的燈', 'the matriculation lamp', '入學典禮上你點亮的那盞黃銅小燈。典禮之後它就熄了，摸起來卻還是溫的。'),
    ('stacks_pass', '禁書庫特許證', 'restricted-stacks pass', '一張蓋了三個章的特許證。有效期限：「直到館員改變主意為止」。'),
    ('bell_rubbing', '鐘紋拓片', 'bell rubbing', '用鉛筆在薄紙上拓下來的鐘形紋樣。同一個圖案，你已經在太多地方見過了。'),
]:
    item(iid, 'misc', 0, 0.02, zh, en, desc, bound=True)

# ── shops ──
def shop(sid, zh, en, loc, keeper, stock, buys=(), buys_at=0.5, funds=None, markup=None, hours=None):
    d = {'id': f'shop.{sid}', 'name_key': s(f'shop.{sid}.name', zh, en), 'location': loc,
         'stock': [{'item': f'item.{i}', 'quantity': q, 'restock_per_day': r} for i, q, r in stock], 'buys_at': buys_at, 'buys_categories': list(buys)}
    if keeper: d['keeper'] = f'npc.{keeper}'
    if funds: d['funds'] = money(funds)
    if markup: d['markup'] = markup
    P.add('shop', d)


shop('moonlight_mart', '通宵雜貨鋪', 'All-Night Grocer', U + 'moonlight_mart', 'mart_unit',
     [('rice_ball', 20, 20), ('instant_noodles', 20, 15), ('water_bottle', 30, 30), ('energy_drink', 12, 10), ('black_coffee', 15, 15), ('bandage', 6, 3), ('cute_charm', 6, 2), ('sleep_mask', 4, 2), ('lip_balm', 5, 2)])
shop('calorie_buffet', '朱太太的炸魚店', 'Mrs Judd\'s Chippy', U + 'calorie_buffet', 'buffet_boss', [('bento', 30, 30), ('veg_stew', 10, 10), ('herb_tea', 10, 10)])
shop('latte_mistlamp', '黃銅壺茶館', 'The Brass Kettle', U + 'latte', 'latte_manager', [('oat_latte', 30, 30), ('black_coffee', 30, 30), ('croissant', 15, 12), ('herb_tea', 15, 10)])
shop('latte_central', '黃銅壺 皇冠街店', 'The Brass Kettle (Crown Street)', CE + 'latte', 'barista_kai', [('oat_latte', 40, 40), ('black_coffee', 40, 40), ('croissant', 20, 15), ('sea_salt_caramel', 6, 4)])
shop('silver_badge', '銀牌', 'The Silver Badge', PT + 'silver_badge', 'eve_rossi', [('grilled_fish', 10, 10), ('fish_soup', 8, 8), ('craft_beer', 24, 24), ('smoked_jerky', 10, 6)],
     buys=['food'], funds=3000)
shop('fish_market', '海妖婆婆的魚攤', 'Mother Merrow\'s Stall', PT + 'fish_market', 'fish_granny', [('mullet', 12, 8), ('sea_bass', 6, 4), ('reef_crab', 6, 4), ('sea_glass', 4, 2)],
     buys=['food'], buys_at=0.6, funds=6000)
shop('mall', '布萊克伍德百貨', 'Blackwood\'s', CE + 'mall', 'mall_clerk_ming',
     [('rain_coat', 6, 2), ('padded_hoodie', 4, 2), ('leather_jacket', 2, 1), ('leather_gloves', 4, 2), ('sketchbook', 6, 3), ('vinyl_record', 3, 1), ('beeswax_candle', 6, 3), ('fishing_rod', 3, 1), ('trowel', 4, 2)], markup=1.1)
shop('rust_market', '拱橋下的攤子', 'The Arches', R + 'alley', 'old_wrench',
     [('crowbar', 3, 1), ('pocket_knife', 4, 2), ('steel_sabre', 1, 1), ('kevlar_vest', 1, 1), ('engine_part', 4, 2), ('herbal_cigarettes', 10, 5), ('pain_tonic', 4, 2), ('blood_pack', 6, 3)],
     buys=['material', 'misc', 'weapon', 'armor'], buys_at=0.45, funds=20000)
shop('clinic', '鏽齒診所', 'Rust Tooth Clinic', R + 'clinic', 'carmen_reyes', [('pain_tonic', 6, 3), ('antivenom', 4, 2), ('bandage', 10, 5), ('focus_draught', 3, 1)])
shop('farm_stand', '蜂巢與苜蓿的小攤', 'Hive & Clover Stand', LK + 'farm', 'phoebe_green',
     [('honey_jar', 6, 3), ('herb_salad', 8, 6), ('wildflowers', 6, 4), ('beeswax_candle', 4, 2), ('lavender_seeds', 10, 5), ('tomato_seeds', 10, 5), ('moonmint_seeds', 6, 3), ('butter', 6, 4)],
     buys=['food', 'material'], buys_at=0.5, funds=5000)
shop('campus_coop', '學院合作社', 'College Shop', C + 'student_center', 'coop_fish',
     [('focus_wand', 3, 1), ('practice_sword', 2, 1), ('water_bottle', 20, 20), ('flour', 10, 5), ('sugar', 10, 5), ('butter', 6, 4), ('herb_bundle', 10, 6), ('cute_charm', 6, 3)])

# ── the university ──
DEPTS = [
    ('evocation', '塑能學院', 'School of Evocation', C + 'forge', '元素塑形、以太電路、能量回收。課很重；畢業生一出門就被電力公司搶走。'),
    ('soul', '靈魂法醫學院', 'School of Soul Forensics', C + 'soul_forensics', '死因鑑定、靈魂殘響、合法的亡者問訊。你會學到很多不適合在晚宴上說的事。'),
    ('alchemy', '煉金與藥學學院', 'School of Alchemy & Pharmacy', C + 'alchemy_hall', '藥劑、藥理、煉金烹飪。實驗室多半聞起來像麵包坊，偶爾像火災現場。'),
    ('illusion', '幻術與心智學院', 'School of Illusion & Mind', C + 'lecture_hall', '幻術、記憶、心靈療癒，以及一門人人必修的「魅惑倫理」。'),
    ('divination', '占星與機率學院', 'School of Astrology & Probability', C + 'observatory', '星象、機率魔法、預測表。一半用望遠鏡，一半用計算尺。'),
    ('artifice', '以太工程學院', 'School of Aether Engineering', C + 'forge', '以太引擎、構裝體、符文工程。修不好的東西，在這裡會先被修得更壞，然後修好。'),
    ('beasts', '奇獸學院', 'School of Beasts', C + 'beast_park', '奇獸的生態、保育、馴養與醫治。你的衣服上會永遠有毛。'),
    ('general', '基礎學部', 'Preliminary Studies', C + 'lecture_hall', '每一位一年級生都逃不掉的基礎課。'),
]
for did, zh, en, loc, desc in DEPTS:
    P.add('department', {'id': f'department.{did}', 'name_key': s(f'department.{did}.name', zh, en), 'description_key': s(f'department.{did}.desc', desc), 'location': loc})


def course(cid, dept, zh, en, prof, skill, loc, sessions, credits, exam_attr, dc, desc, xp=14, requires=None):
    d = {'id': f'course.{cid}', 'department': f'department.{dept}', 'name_key': s(f'course.{cid}.name', zh, en), 'description_key': s(f'course.{cid}.desc', desc),
         'instructor_key': s(f'course.{cid}.instructor', prof), 'skill': f'skill.{skill}', 'location': loc,
         'sessions': [{'weekday': f'weekday.{d}', 'from': a, 'to': b} for d, a, b in sessions], 'credits': credits, 'xp_per_session': xp,
         'exam': {'attribute': exam_attr, 'dc': dc, 'label_key': s(f'course.{cid}.exam', f'{zh}考試', f'{en} examination')}}
    if requires: d['requires'] = {'skill': f'skill.{requires[0]}', 'level': requires[1]}
    P.add('course', d)


course('confluence_history', 'general', '交匯史', 'History of the Confluence', '李講師', 'history', C + 'lecture_hall', [('mon', 9, 11)], 2, 'int', 12,
       '五百年前發生了什麼，之後又發生了什麼。考卷上的論述題永遠是「交匯潮汐是天災還是人禍」，而標準答案每年都不一樣。')
course('aether_basics', 'general', '以太基礎', 'Aether Fundamentals', '普萊斯教授', 'arcane_theory', C + 'lecture_hall', [('tue', 9, 11), ('thu', 9, 11)], 2, 'int', 13,
       '以太是什麼，如何流動，為什麼施法前要先深呼吸。普萊斯教授的開場白是：「這門課會淘汰你們三分之一的人。」')
course('uni_writing', 'general', '大學寫作', 'Scholarly Writing', '甘助教', 'linguistics', C + 'library', [('fri', 13, 15)], 2, 'int', 11,
       '如何寫論文，如何引用，如何在導師課上為自己的論點辯護。最後一項最難。')
course('evocation_intro', 'evocation', '元素塑能導論', 'Introduction to Evocation', '普萊斯教授', 'elemental_magic', C + 'forge', [('mon', 13, 15), ('wed', 13, 15)], 3, 'int', 13,
       '火、雷、冰、風的基本塑形。第一週學點火，第二週學滅火，第三週學寫事故報告。')
course('soul_intro', 'soul', '靈魂法醫學概論', 'Introduction to Soul Forensics', '霍爾教授', 'necromancy', C + 'soul_forensics', [('tue', 13, 15), ('thu', 13, 15)], 3, 'wis', 13,
       '死亡之後，靈魂會留下什麼痕跡。霍爾教授說：「死人不說謊，但會說錯。」')
course('alchemy_intro', 'alchemy', '基礎煉金與藥理', 'Foundations of Alchemy', '陳教授', 'alchemy', C + 'alchemy_hall', [('mon', 9, 11), ('wed', 9, 11)], 3, 'int', 12,
       '秤量、萃取、蒸餾，以及實驗室守則第一條：不要喝你做出來的東西，除非教授先喝過。')
course('pharmacology', 'alchemy', '藥理與治療', 'Pharmacology & Healing', '陳教授', 'healing', C + 'alchemy_hall', [('fri', 9, 12)], 2, 'wis', 13,
       '傷口、毒物、魔力反噬的急救。期末實作是替同學包紮——同學是自願的，大多數是。', requires=('alchemy', 1))
course('illusion_intro', 'illusion', '幻術與認知', 'Illusion & Cognition', '哈特講師', 'illusion', C + 'lecture_hall', [('mon', 15, 17), ('wed', 15, 17)], 3, 'cha', 13,
       '人如何看見，如何記得，如何被騙。哈特講師的考試出了名地難、出了名地公平，也出了名地讓人懷疑自己的記憶。')
course('enchantment_ethics', 'illusion', '魅惑倫理', 'Ethics of Enchantment', '哈特講師', 'enchantment', C + 'lecture_hall', [('fri', 9, 11)], 2, 'wis', 12,
       '什麼時候可以影響別人的心，什麼時候絕對不行。全院必修，因為每年總有人以為自己是例外。')
course('divination_intro', 'divination', '星象與機率', 'Stars & Probability', '馬丁內斯教授', 'investigation', C + 'observatory', [('tue', 15, 17), ('thu', 15, 17)], 3, 'wis', 13,
       '一半天文，一半統計。馬丁內斯教授說，預言和天氣預報一樣，重點不在準不準，而在你有沒有帶傘。')
course('artifice_intro', 'artifice', '以太工程入門', 'Aether Engineering I', '鄧肯教授', 'crafting', C + 'forge', [('tue', 9, 11), ('thu', 9, 11)], 3, 'int', 13,
       '以太引擎的拆裝、符文電路、構裝體的基本原理。你裝錯的時候，鄧肯教授會用矮人語罵你；翻譯過來，大概是「再來一次」。')
course('rune_circuits', 'artifice', '符文電路', 'Rune Circuits', '鄧肯教授', 'rune_magic', C + 'forge', [('wed', 15, 17)], 2, 'int', 14,
       '把咒語刻進金屬裡，讓它自己運作。期末作業是做一盞會自己開關的檯燈——比聽起來難得多。', requires=('crafting', 1))
course('beasts_intro', 'beasts', '奇獸生態與保育', 'Beast Ecology', '蘿絲・恩巴教授', 'animal_care', C + 'beast_park', [('mon', 9, 11), ('fri', 13, 15)], 3, 'wis', 12,
       '從書房裡的使魔到霧林裡的獅鷲。實習由助教蘇菲亞帶領，請穿你不心疼的衣服。')
course('summoning', 'beasts', '契約召喚', 'Contract Summoning', '蘿絲・恩巴教授', 'summoning', C + 'beast_park', [('thu', 15, 18)], 2, 'cha', 14,
       '和異界的小生靈立約。契約必須公平；簽錯了，牠會記你一輩子。', requires=('animal_care', 1))
course('combat_practicum', 'evocation', '實戰演練', 'Combat Practicum', '決鬥場教練團', 'swordsmanship', C + 'duel_arena', [('wed', 18, 20), ('sat', 10, 12)], 2, 'dex', 12,
       '劍、盾、閃避，以及在法術迎面而來時不要愣住。實作考核在學期末，地點保密。')

def club(cid, zh, en, loc, meets, skill, members, dues, desc):
    P.add('club', {'id': f'club.{cid}', 'name_key': s(f'club.{cid}.name', zh, en), 'description_key': s(f'club.{cid}.desc', desc), 'location': loc,
                   'meets': [{'weekday': f'weekday.{d}', 'from': a, 'to': b} for d, a, b in meets], 'skill': f'skill.{skill}',
                   'members': [f'npc.{m}' for m in members], 'dues': money(dues)})


club('duelling', '決鬥社', 'Duelling Society', C + 'duel_arena', [('tue', 18, 20), ('thu', 18, 20)], 'swordsmanship', ['kyra_vance', 'roderick_flint', 'jay_huang'], 300,
     '劍與法術的決鬥。社長羅德瑞克很愛說話，王牌凱拉很不愛說話。護具自備。')
club('baking', '烘焙會', 'Baking Society', C + 'alchemy_hall', [('mon', 16, 19), ('fri', 16, 19)], 'cooking', ['nora_baker', 'margaret_chen', 'duoduo_bramble'], 200,
     '用煉金的方法做點心。活動室裡永遠有剛出爐的東西，和一兩個烤焦的實驗品。')
club('beast_care', '奇獸照護會', 'Beast Care Society', C + 'beast_park', [('wed', 16, 18)], 'animal_care', ['duoduo_bramble'], 100,
     '照顧奇獸園的住客，週末去霧林的保育站幫忙。會員的衣服上永遠有毛和爪痕。')
club('indie_band', '樂團會', 'Band Society', C + 'student_center', [('wed', 19, 22), ('sat', 15, 18)], 'performance', ['chloe_sterling', 'lian_sylvaine'], 250,
     '活動室的隔音很差，所以整棟樓都知道誰在練團。每學期末在潮聲音樂廳辦一場聯合演出。')
club('art', '寫生會', 'Life Drawing Society', C + 'student_center', [('tue', 17, 20)], 'performance', ['serena_vesper'], 300,
     '油畫、速寫，以及會長瑟琳娜的雞尾酒時間。模特兒輪流當。')
club('tabletop', '棋牌社', 'Games Society', C + 'student_center', [('fri', 19, 23)], 'insight', ['jay_huang', 'mira_kovac'], 100,
     '每週五晚上開局：西洋棋、橋牌，以及一種用紙筆扮演冒險者的遊戲。現實裡就有魔法，大家還是愛在桌上當法師——會長說這叫品味。')
club('urban_legends', '民俗學會', 'Folklore Society', C + 'library', [('thu', 19, 21)], 'investigation', ['elena_valentine', 'gossip_eye', 'vivian_hsu'], 150,
     '收集海霧的鬼故事，然後去現場查證。艾琳娜說：「我們不是去找鬼，是去找寫鬼故事的人。」')
club('stargazing', '觀星會', 'Astronomical Society', C + 'observatory', [('sat', 20, 23)], 'navigation', ['charlotte_lin'], 100,
     '在天文台頂樓看星星。霧大的夜晚，就改在室內喝熱可可、聊天。')
club('moto', '摩托會', 'Motor Club', C + 'forge', [('mon', 19, 22)], 'repair', ['kyra_vance'], 400,
     '改車、試車、被鄧肯教授罵。會員的手永遠洗不乾淨。')
club('gardening', '園藝會', 'Gardening Society', C + 'glasshouses', [('sat', 9, 12)], 'farming', ['margaret_chen'], 100,
     '照顧溫室、交換種子、和那些會轉頭的植物保持距離。')
club('night_run', '夜跑會', 'Night Runners', C + 'track', [('tue', 21, 23), ('thu', 21, 23)], 'survival', ['mira_kovac', 'sofia_crawford'], 0,
     '晚上九點的運動場。跑完去酒館喝一杯，這是會規。')

for rid, zh, en, skill, lvl, hours, tags, attr, dc, desc, done in [
    ('campus_myths', '學院七大怪談', 'The Seven College Mysteries', 'investigation', 0, 8, ['study', 'archive'], 'int', 11,
     '每所學院都有七大怪談，聖羅蘭有十二個。把它們整理成一份報告。', '你的報告被釘在民俗學會的布告欄上。其中三則被你證明是假的，有一則你寫不下去。'),
    ('tide_patterns', '霧潮週期分析', 'Fog-Tide Periodicity', 'research', 1, 14, ['study'], 'int', 13,
     '用五十年的氣象紀錄，分析霧潮出現的規律。', '紀錄裡有一個每七年一次的高峰。下一次，就是今年。'),
    ('beast_census', '奇獸園普查', 'Menagerie Census', 'animal_care', 0, 10, ['garden'], 'wis', 11,
     '替奇獸園做年度普查，數清每一種住客。', '普查完成。園裡的數目和裂隙署的登記差了一隻——一隻裂隙署不知道的。'),
    ('engine_efficiency', '以太引擎效率改良', 'Aether Engine Efficiency', 'crafting', 1, 16, ['workbench'], 'int', 14,
     '想辦法讓一台老舊的以太引擎多出一成力氣。', '你成功了。而且這台引擎現在每次發動，都會發出一聲很像貓叫的聲音。'),
]:
    P.add('research', {'id': f'research.{rid}', 'name_key': s(f'research.{rid}.name', zh, en), 'description_key': s(f'research.{rid}.desc', desc),
                       'skill': f'skill.{skill}', 'level': lvl, 'hours': hours, 'location_tags': tags,
                       'check': {'attribute': attr, 'dc': dc, 'label_key': s(f'research.{rid}.check', f'研究：{zh}', f'Research: {en}')},
                       'rewards': [{'experience': 60}, {'reputation': {'faction': 'faction.academy', 'delta': 3}}], 'completion_key': s(f'research.{rid}.done', done)})

for qid, zh, en, credits, req, desc in [
    ('first_year', '一年級結業證明', 'Preliminary Certificate', 12, ['course.aether_basics', 'course.confluence_history'], '修完一年級的必修，拿到十二學分。不是什麼了不起的證書，但你母親會很高興。'),
    ('field_licence', '野外施法執照（初級）', 'Field Casting Licence (Basic)', 8, ['course.combat_practicum'], '通過實戰演練後，可在公共場所合法施放三級以下的法術。'),
    ('apothecary_assistant', '藥房助理資格', 'Apothecary\'s Assistant', 6, ['course.alchemy_intro', 'course.pharmacology'], '可以在藥房工作，也可以理直氣壯地替室友看感冒。'),
]:
    P.add('qualification', {'id': f'qualification.{qid}', 'name_key': s(f'qualification.{qid}.name', zh, en), 'description_key': s(f'qualification.{qid}.desc', desc),
                            'credits': credits, 'required': req, 'rewards': [{'reputation': {'faction': 'faction.academy', 'delta': 5}}, {'experience': 80}]})

# ── work ──
def job(jid, zh, en, loc, employer, shifts, wage, skill, attr, dc, faction, desc, requires=None):
    d = {'id': f'job.{jid}', 'name_key': s(f'job.{jid}.name', zh, en), 'description_key': s(f'job.{jid}.desc', desc), 'location': loc,
         'shifts': [{'weekdays': [f'weekday.{x}' for x in days] if days else [], 'from': a, 'to': b} for days, a, b in shifts],
         'wage': money(wage), 'skill': f'skill.{skill}', 'attribute': attr, 'dc': dc, 'faction': f'faction.{faction}'}
    if employer: d['employer'] = f'npc.{employer}'
    if requires: d['requires'] = requires
    P.add('job', d)


job('cafeteria', '大廳幫廚', 'Hall Kitchen Hand', C + 'cafeteria', 'bull_lee', [(None, 11, 14), (None, 17, 19)], 190, 'cooking', 'con', 10, 'academy',
    '在老布拉姆旁邊盛菜、洗碗。供一餐，而且你會知道哪一天的烤肉最大塊。')
job('library', '圖書館助理', 'Library Assistant', C + 'library', None, [(None, 13, 17), (None, 19, 22)], 200, 'research', 'int', 11, 'academy',
    '上架、借還、叫醒睡著的人。值夜時可以順便讀書——前提是沒有人來借。')
job('barista', '茶館侍應', 'Tea-Room Server', U + 'latte', 'latte_manager', [(None, 7, 11), (None, 15, 20)], 210, 'performance', 'cha', 11, 'seamist',
    '泡茶、端司康、對難纏的客人微笑。安娜說，笑容是制服的一部分。')
job('courier', '信差', 'Courier', U + 'mistlamp_street', None, [(None, 11, 14), (None, 17, 22)], 240, 'navigation', 'dex', 12, 'seamist',
    '騎腳踏車送信送包裹，按件計酬。下雨加錢，被狗追不加。')
job('fish_market', '漁市幫工', 'Fish-Market Hand', PT + 'fish_market', 'fish_granny', [(None, 3, 8)], 230, 'fishing', 'str', 11, 'seamist',
    '凌晨三點到早上八點，搬冰、殺魚、聽婆婆唱歌。很累，但她會塞兩條魚讓你帶回家。')
job('livehouse', '音樂廳吧台', 'Bar at the Tidesound', PT + 'livehouse', None, [(['wed', 'thu', 'fri', 'sat'], 19, 24)], 230, 'performance', 'cha', 12, 'seamist',
    '倒酒、收杯子，在音樂最響的時候聽懂客人點了什麼。')
job('farm', '農場幫工', 'Farmhand', LK + 'farm', 'phoebe_green', [(['sat', 'sun'], 6, 12)], 200, 'farming', 'con', 10, 'seamist',
    '除草、收成、餵雞、搬東西。菲比付現金，外加一罐蜂蜜。')
job('pit_runner', '拳場跑腿', 'Pit Runner', R + 'fight_pit', 'pit_bookie', [(None, 20, 24)], 320, 'deception', 'dex', 13, 'rust_tooth',
    '收注、傳話，巡警來的時候第一個知道。工錢很高，原因很明顯。', requires={'reputation': {'faction': 'faction.rust_tooth', 'min': 0}})
job('clinic', '診所助手', 'Clinic Assistant', R + 'clinic', 'carmen_reyes', [(None, 18, 23)], 280, 'healing', 'wis', 13, 'rust_tooth',
    '幫卡門壓住病人、遞器械、清理那些不能報警的傷口。', requires={'skill': 'skill.healing', 'level': 1})
job('guild_clerk', '公會書記', 'Guild Clerk', CE + 'guild', 'guild_hilde', [(['mon', 'tue', 'wed', 'thu', 'fri'], 9, 13)], 220, 'investigation', 'int', 11, 'guild',
    '整理委託、核對報告、蓋章。城裡哪裡出事，你會比誰都先知道。')

# ── homes ──
for rid, zh, en, loc, rent, comfort, store, landlord, price, starting, desc in [
    ('north_dorm', '北庭宿舍', 'North Quad rooms', C + 'north_dorm', 0, 0.9, 15, 'auntie_huang', None, True,
     '四人一組的套房，一人一張窄床，共用起居室和壁爐。學期內的住宿費含在學費裡。'),
    ('south_dorm', '南庭宿舍（雙人房）', 'South Quad (shared double)', C + 'south_dorm', 1600, 1.0, 20, 'auntie_huang', None, False,
     '雙人房，有暖氣、有門禁、有休斯太太。'),
    ('mistlamp_flat', '霧燈巷單人房', 'Lamplight Lane Room', U + 'flats', 2200, 1.1, 40, 'landlord_kuo', None, False,
     '一個人一間，浴室共用，窗外是學院街的屋頂。房租每週收，郭先生會親自來敲門。'),
    ('warehouse_loft', '倉庫閣樓', 'Warehouse Loft', PT + 'lofts', 2600, 1.15, 60, None, None, False,
     '挑高的閣樓，冬天很冷，但在裡面打鼓沒人管。'),
    ('tower_studio', '潮線大廈公寓', 'Tideline Flat', CE + 'tower_flats', 4200, 1.3, 50, None, 4200000, False,
     '十樓的公寓，有電梯、有管理員、有整座城的夜景。可以租，也可以買下來。'),
    ('lake_manor', '湖畔莊園', 'Lakeside Manor', LK + 'manor', 0, 1.4, 300, 'realtor_dawn', 2800000, False,
     '三層樓、大花園、可以種菜的空地，以及一些不太好解釋的聲音。只賣，不租。'),
]:
    d = {'id': f'residence.{rid}', 'name_key': s(f'residence.{rid}.name', zh, en), 'description_key': s(f'residence.{rid}.desc', desc), 'location': loc,
         'rent_per_week': money(rent), 'comfort': comfort, 'storage_kg': store, 'starting': starting}
    if landlord: d['landlord'] = f'npc.{landlord}'
    if price: d['price'] = money(price)
    P.add('residence', d)

# ── growing, cooking, catching ──
SEAS = ['season.autumn', 'season.winter', 'season.spring', 'season.summer']
for cid, zh, en, seed, days, seasons, harvest, hmin, hmax in [
    ('lavender', '薰衣草', 'lavender', 'lavender_seeds', 6, ['season.spring', 'season.summer', 'season.autumn'], 'lavender', 3, 5),
    ('tomato', '櫻桃番茄', 'cherry tomatoes', 'tomato_seeds', 5, ['season.spring', 'season.summer'], 'tomato', 4, 7),
    ('moonmint', '月光薄荷', 'moonmint', 'moonmint_seeds', 4, SEAS, 'moonmint', 3, 5),
]:
    P.add('crop', {'id': f'crop.{cid}', 'name_key': s(f'crop.{cid}.name', zh, en), 'seed': f'item.{seed}', 'days': days, 'seasons': seasons, 'water_every': 2,
                   'harvest': {'item': f'item.{harvest}', 'min': hmin, 'max': hmax}})

for rid, zh, en, kind, inputs, outputs, skill, attr, dc, minutes, tags, level in [
    ('grilled_fish', '烤鯖魚', 'grilled mackerel', 'cooking', [('mullet', 1)], [('grilled_fish', 1)], 'cooking', 'wis', 9, 20, ['kitchen'], 0),
    ('fish_soup', '魚湯', 'fish chowder', 'cooking', [('sea_bass', 1), ('herb_bundle', 1)], [('fish_soup', 2)], 'cooking', 'wis', 11, 40, ['kitchen'], 0),
    ('veg_stew', '燉菜', 'vegetable stew', 'cooking', [('tomato', 2), ('herb_bundle', 1)], [('veg_stew', 2)], 'cooking', 'wis', 10, 60, ['kitchen'], 0),
    ('croissant', '可頌', 'croissants', 'cooking', [('flour', 1), ('butter', 1)], [('croissant', 4)], 'cooking', 'dex', 12, 90, ['kitchen'], 0),
    ('sea_salt_caramel', '海鹽焦糖可頌', 'sea-salt caramel croissants', 'cooking', [('flour', 1), ('butter', 1), ('sugar', 1)], [('sea_salt_caramel', 3)], 'cooking', 'dex', 14, 120, ['kitchen'], 1),
    ('herb_tea', '花草茶', 'herbal tea', 'cooking', [('lavender', 1)], [('herb_tea', 2)], 'cooking', 'wis', 8, 15, ['kitchen'], 0),
    ('herbal_salve', '草藥膏', 'herbal salve', 'alchemy', [('herb_bundle', 2), ('moonmint', 1)], [('herbal_salve', 2)], 'alchemy', 'int', 11, 45, ['alchemy'], 0),
    ('pain_tonic', '止痛藥劑', 'pain tonic', 'alchemy', [('moonmint', 2), ('glow_cap', 1)], [('pain_tonic', 1)], 'alchemy', 'int', 13, 60, ['alchemy'], 1),
    ('antivenom', '解毒劑', 'antivenom', 'alchemy', [('mist_moss', 1), ('herb_bundle', 1)], [('antivenom', 1)], 'alchemy', 'int', 13, 60, ['alchemy'], 1),
    ('focus_draught', '專注藥劑', 'focus draught', 'alchemy', [('moonmint', 1), ('black_coffee', 1)], [('focus_draught', 1)], 'alchemy', 'int', 12, 30, ['alchemy'], 0),
    ('beeswax_candle', '蜂蠟蠟燭', 'beeswax candle', 'crafting', [('honey_jar', 1)], [('beeswax_candle', 2)], 'crafting', 'dex', 10, 45, ['kitchen', 'workbench'], 0),
    ('engine_part', '翻新引擎零件', 'refurbished engine part', 'crafting', [('rust_scrap', 2)], [('engine_part', 1)], 'repair', 'int', 13, 120, ['workbench'], 0),
    ('focus_wand', '手工魔杖', 'hand-made wand', 'crafting', [('aether_shard', 1), ('iron_scrap', 1)], [('focus_wand', 1)], 'crafting', 'int', 14, 180, ['workbench'], 1),
]:
    P.add('recipe', {'id': f'recipe.{rid}', 'name_key': s(f'recipe.{rid}.name', zh, en), 'kind': kind,
                     'inputs': [{'item': f'item.{i}', 'quantity': q} for i, q in inputs], 'outputs': [{'item': f'item.{i}', 'quantity': q} for i, q in outputs],
                     'skill': f'skill.{skill}', 'attribute': attr, 'dc': dc, 'minutes': minutes, 'station_tags': tags, 'level': level})

for pid, zh, en, region, kind, cap, init, growth in [
    ('harbour_fish', '港口魚群', 'harbour fish', 'old_port', 'fish', 600, 0.8, 0.06), ('lake_fish', '鏡湖魚群', 'lake fish', 'mirror_lake', 'fish', 500, 0.8, 0.06),
    ('campus_pond', '學院河段的魚', 'college river fish', 'campus', 'fish', 120, 0.7, 0.05), ('reef_life', '裂隙礁群', 'reef life', 'rift_sea', 'fish', 200, 0.7, 0.03),
    ('mist_herbs', '霧林藥草', 'Mistwood herbs', 'mist_belt', 'plant', 300, 0.7, 0.08), ('mist_wolves', '霧狼', 'mist wolves', 'mist_belt', 'monster', 40, 0.6, 0.03),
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
harvest('forage', '霧林採集', 'foraging in the Mistwood', 'foraging', ['foraging'], 'survival', 'wis', 11, 60,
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


enemy('training_construct', '練習構裝體', 'training construct', '決鬥場的練習用構裝體，黃銅外殼上刻滿了歷屆學生的名字縮寫。', 'construct', 1, 12, 11, 0,
      [('fist', '黃銅拳', 'brass fist', 2, '1d4', 'bludgeoning', None)], 40, 'relentless')
enemy('alley_thug', '拱橋下的混混', 'footpad', '鴨舌帽、指虎、一張沒睡飽的臉。他想要你的錢包和懷錶，順序不重要。', 'humanoid', 1, 11, 12, 1,
      [('knuckles', '指虎', 'knuckle-duster', 3, '1d4+1', 'bludgeoning', None)], 50, 'cowardly', loot=[('rust_scrap', 0.3)])
enemy('mist_wolf', '霧狼', 'mist wolf', '毛色像淋濕的灰燼，眼睛是兩點淡紫。牠們從霧裡走出來，又像是霧本身長出了腿。', 'beast', 2, 9, 12, 3,
      [('bite', '撕咬', 'bite', 4, '1d6', 'piercing', ('condition.bleeding', 0.2))], 55, 'aggressive', loot=[('beast_feather', 0.1)])
enemy('rift_leech', '裂隙水蛭', 'rift leech', '一條手臂長的半透明水蛭，體內流著以太的光。被牠吸過的地方，會麻上好幾天。', 'beast', 2, 14, 11, 1,
      [('latch', '吸附', 'latch', 4, '1d6', 'necrotic', ('condition.weakness', 0.25))], 80, 'aggressive', loot=[('aether_shard', 0.3)])
enemy('drain_lurker', '排水道裡的東西', 'drain lurker', '一個關節太多的東西，蜷在排水道的陰影裡。牠一動，你就聽見指甲刮過磚牆的聲音。', 'beast', 2, 13, 12, 2,
      [('claws', '利爪', 'claws', 4, '1d6+1', 'slashing', ('condition.poison', 0.25)), ('lash', '鞭刺', 'lash', 3, '1d4+1', 'piercing', ('condition.bleeding', 0.3))], 90, 'aggressive', loot=[('rust_scrap', 0.5)])
enemy('bell_wraith', '鐘之亡靈', 'bell wraith', '一團人形的霧，胸口的位置懸著一口小小的、沒有鐘舌的鐘。它靠近的時候，你的耳朵開始鳴響。', 'spirit', 2, 7, 12, 4,
      [('toll', '無聲之鐘', 'silent toll', 3, '1d4+1', 'psychic', ('condition.fear', 0.15))], 45, 'relentless', resist={'piercing': 0.5}, loot=[('aether_shard', 0.6)])
enemy('cultist', '潮下之眼的信徒', 'Eye Below cultist', '灰色斗篷，一張平凡的臉——平凡得你一定在電車上見過。他唸的禱詞讓空氣變得很沉。', 'humanoid', 3, 20, 12, 1,
      [('dagger', '儀式匕首', 'ritual dagger', 4, '1d4+2', 'piercing', None), ('hex', '沉鐘詛咒', 'drowned-bell hex', 4, '1d6', 'psychic', ('condition.curse', 0.2))], 150, 'relentless')
enemy('rogue_construct', '失控構裝體', 'rogue construct', '一具被黑市改裝過頭的碼頭構裝體，核心燒得發紅，已經認不出誰是主人。', 'construct', 4, 30, 14, 0,
      [('press', '液壓臂', 'hydraulic arm', 5, '1d10+2', 'bludgeoning', None), ('arc', '電弧', 'arc', 4, '1d8', 'lightning', ('condition.paralysis', 0.15))], 260, 'relentless', resist={'poison': 0}, loot=[('engine_part', 0.8)])
enemy('deep_sentinel', '沉堂守衛', 'Sunken Nave sentinel', '石頭與鐘鑄成的守衛，比交匯潮汐還要老。它守著一扇門；門後，有東西在敲。', 'construct', 4, 26, 13, 1,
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


encounter('yard_construct', '練習構裝體', 'Training construct', '構裝體的眼睛亮起綠光，胸腔裡的發聲筒咔噠一響：「請擺出防禦姿勢。」', [('training_construct', 1)], False,
          '構裝體的眼睛轉成紅色：「訓練結束。表現：尚可。」你很確定它在嘲笑你。')
encounter('alley_mugging', '拱橋下', 'Under the Arches', '兩個人從拱洞的另一頭走過來，一個把手插在口袋裡，另一個沒有。「學生？借點錢花花。」', [('alley_thug', 2)], False,
          '他們跑了，其中一個連帽子都掉了。你的心過了很久才慢下來。', ('location.campus.infirmary', '有人叫了巡警。你在醫務室醒來，錢包輕了一半，護士正在替你包紮。'),
          ambush=(R + 'alley', 22, 4, 0.08))
encounter('mist_wolves', '霧中的狼', 'A wolf in the mist', '霧裡有一對淡紫色的眼睛。牠不叫，只是繞著你慢慢地走——你很確定，霧的另一邊還有別的。', [('mist_wolf', 1)], True,
          '牠退回霧裡，像從未出現過。只有地上的爪痕證明那不是幻覺。', ('location.mist.ranger_station', '巡林人把你從霧裡拖回小屋。蘇菲亞一邊替你上藥，一邊問你為什麼一個人進來——問了三遍。'),
          ambush=(MB + 'fence', 0, 24, 0.2))
encounter('rift_leeches', '水裡的東西', 'Something in the water', '水面下有東西在發光，而且在靠近。', [('rift_leech', 2)], True,
          '水蛭沉回水底，光慢慢暗下去。', ('location.port.pier', '船長把你拖上甲板，說你運氣很好：牠們通常不放人回來。'),
          ambush=('location.sea.reef', 0, 24, 0.15))
encounter('drain_lurker', '排水道', 'The drains', '提燈照到牠的那一瞬間，牠展開了。你數不清牠有幾條腿。', [('drain_lurker', 1)], True,
          '牠縮回管線深處，留下一道長長的刮痕。', ('location.port.warehouse_row', '你不記得自己是怎麼爬出排水道的。醒來時躺在倉庫街的一堆木箱旁，天已經亮了。'),
          ambush=('location.ruins.drain_gate', 0, 24, 0.3))
encounter('bell_wraiths', '鐘之亡靈', 'The bell wraiths', '鐘之廳裡所有的鐘同時晃了一下。兩團霧從鐘底下站了起來。', [('bell_wraith', 2)], True,
          '霧散了，鐘停了。安靜得可怕。', ('location.campus.forbidden_stacks', '你在禁書庫的地板上醒來。艾格妮絲坐在一旁看書，頭也沒抬：「你欠我一杯咖啡。」'))
encounter('cultists', '潮下之眼', 'The Eye Below', '灰斗篷的人們停止唸誦，同時轉過頭來。他們的神情很平靜，平靜得像早就在等你。', [('cultist', 2)], True,
          '剩下的人逃進黑暗裡，留下一地蠟燭和沒念完的禱詞。', ('location.rust.clinic', '你在拱橋診所醒來。卡門叼著菸看你：「你運氣很好。下次出門，記得帶上腦子。」'))
encounter('rogue_construct', '失控構裝體', 'Rogue construct', '倉庫深處傳來活塞的嘶聲。一具三公尺高的碼頭構裝體轉過身，核心紅得像要炸開。', [('rogue_construct', 1)], True,
          '核心熄滅，構裝體跪倒在地，發出一聲很長、很像嘆氣的聲音。', ('location.rust.clinic', '你在拱橋診所醒來，身上纏滿繃帶。卡門說那具構裝體被人關掉了，但她不肯告訴你是誰。'))
encounter('deep_sentinel', '沉堂守衛', 'The Sentinel', '石頭守衛的眼睛亮了。它抬起鐘斧，整座沉堂的水面都在震動。', [('deep_sentinel', 1)], True,
          '守衛的身體一塊一塊崩落，最後只剩胸口那口鐘，在水面上漂。', ('location.ruins.bell_hall', '你醒在鐘之廳的地上，不記得自己怎麼回來的。耳邊還有一聲很遠的鐘響。'))

P.emit()
