"""Who the player can be (WORLD_BIBLE §7–8): thirteen peoples of a five-hundred-year
mixed society, and nine ways of having grown up in it."""
from common import Pack

P = Pack('character', 'origins')
s = P.s


def species(sid, zh, en, desc, bio, life, mature, max_age, mods, needs=None, temp=(0, 0)):
    P.add('species', {'id': f'species.{sid}', 'name_key': s(f'species.{sid}.name', zh, en), 'description_key': s(f'species.{sid}.desc', desc),
                      'biology_key': s(f'species.{sid}.biology', bio), 'lifespan': life, 'maturity_age': mature, 'min_player_age': max(18, mature),
                      'max_player_age': max_age, 'attribute_modifiers': mods, 'need_multipliers': {f'need.{k}': v for k, v in (needs or {}).items()},
                      'temperature_tolerance': {'cold': temp[0], 'heat': temp[1]}})


species('human', '人類', 'Human', '海霧人口最多的種族。什麼行當都有人做，什麼閒話都有人傳。',
        '沒有尖耳，沒有角，沒有鱗片。五百年來一直被稱讚「適應力強」，聽久了，也分不清那是恭維還是同情。', 85, 18, 70, {})
species('elf', '精靈', 'Elf', '長壽，步調緩慢，在政府部門和學院教席裡的比例高得驚人。',
        '尖耳，夜視比人類好一些，需要的睡眠少一些。活得太久的壞處是，什麼新鮮事都像是從前見過。', 600, 25, 400, {'dex': 1, 'con': -1}, {'sleep': 0.8})
species('half_elf', '半精靈', 'Half-elf', '兩邊都不完全接納，於是格外擅長在人群裡找到自己的同類。',
        '耳朵微尖，壽命比人類長一些。小時候常被問「你到底算哪一邊」，長大後學會了回答：「我算我自己。」', 160, 20, 140, {'cha': 1, 'str': -1})
species('drow', '卓爾', 'Drow', '夜行，目力極好，常被誤會和黑市有關——有時候不是誤會。',
        '灰白或深紫的皮膚，怕強光。白天容易倦，入夜精神反而好；海霧的天氣對他們來說恰到好處。', 400, 25, 300, {'dex': 1, 'wis': 1, 'con': -1}, {'energy': 1.1}, (2, -2))
species('tiefling', '提夫林', 'Tiefling', '角、尾巴，偶爾冒火的脾氣。畫室與夜場裡很常見，也常被人貼上標籤。',
        '紅、紫或深藍色的皮膚，角的形狀因人而異。體溫偏高，不怕熱，也不太怕別人的眼光——至少表面上如此。', 100, 18, 85, {'cha': 2, 'wis': -1}, None, (0, 6))
species('dragonborn', '龍裔', 'Dragonborn', '體溫高，愛速度。碼頭、消防隊和摩托會裡的中堅。',
        '鱗片、尾巴，有些人能吐一點火。食量很大；冬天不怕冷，夏天熱得難受。', 90, 18, 80, {'str': 2, 'dex': -1}, {'hunger': 1.2}, (6, -2))
species('dhampir', '吸血鬼裔', 'Dhampir', '靠合法血液配給過日子，怕日光，大多很怕被人當成怪物。',
        '蒼白，犬齒略長，對日光敏感。一般的食物也吃得下，但需要定期的血液配給；斷了配給，就會一直想著別人的頸子——然後厭惡自己。', 200, 18, 160, {'dex': 1, 'cha': 1, 'con': -1}, {'hunger': 1.1, 'sleep': 0.9}, (4, -4))
species('fae', '妖精裔', 'Fae-blooded', '嬌小，情緒外放，翅膀很脆。音樂廳和舞台上的常客。',
        '個子比人類小一號，背上有半透明的翅膀（大多飛不起來）。對甜食、音樂和一切發亮的東西毫無抵抗力。', 120, 18, 100, {'dex': 2, 'str': -2}, {'social': 1.2})
species('beastfolk', '獸人族', 'Beastfolk', '雪豹、狼、狐、熊……支系很多，嗅覺和直覺都敏銳，常見於巡林與護衛的行當。',
        '耳朵、尾巴，或多或少的毛。鼻子很靈，靈到在擁擠的電車上是一種折磨。冬天不怕冷；夏天掉毛掉得讓人絕望。', 80, 18, 70, {'str': 1, 'wis': 1, 'int': -1}, {'hunger': 1.1}, (6, -3))
species('siren', '海妖裔', 'Siren-blooded', '嗓音、鱗片和潮汐週期。大多住在海邊，離海太久便會不安。',
        '耳後或手臂上有珍珠色的鱗片，嗓音天生動聽。容易口渴；月圓時，情緒和身體都隨潮汐起伏。', 110, 18, 95, {'cha': 2, 'str': -1}, {'hydration': 1.3})
species('construct', '構裝人偶', 'Construct', '有自主意識的構裝體。運作滿二十一年即為法定成年；公民權的爭議，國會至今還沒吵完。',
        '白瓷、黃銅與以太核心。可以進食（有些型號甚至嚐得出味道），需要的睡眠較少，但必須定期「整理記憶」。常有人問你會不會痛——答案通常是「看型號」。', 500, 21, 300,
        {'con': 2, 'cha': -1, 'dex': -1}, {'hunger': 0.5, 'hydration': 0.5, 'sleep': 0.6}, (5, 5))
species('dwarf', '矮人', 'Dwarf', '工坊、礦場、嘮叨。很多人從事以太工程，對品質的要求高得讓同事絕望。',
        '矮、壯、手巧。鬍子（不分男女）是自我表達的一部分。酒量好得不太公平。', 350, 25, 250, {'con': 2, 'cha': -1}, {'energy': 0.9}, (3, 0))
species('dryad', '樹精裔', 'Dryad-blooded', '慢，親近草木，開口前會想很久。花園、農場與保育站裡的寶。',
        '皮膚帶著淡淡的樹皮紋路，髮間偶爾冒出葉子。曬太陽會覺得飽；關在室內太久，會變得很憂鬱。', 300, 20, 250, {'wis': 2, 'dex': -1}, {'hunger': 0.8, 'social': 0.8})


def background(bid, zh, en, desc, skills, money, items):
    P.add('background', {'id': f'background.{bid}', 'name_key': s(f'background.{bid}.name', zh, en), 'description_key': s(f'background.{bid}.desc', desc),
                         'skills': [f'skill.{x}' for x in skills], 'starting_money': int(money * 2.5),
                         'starting_items': [{'item': f'item.{i}', 'quantity': q} for i, q in items]})


background('fallen_noble', '落魄貴族', 'Fallen nobility',
           '你的姓氏比交匯潮汐還老，如今只剩一棟漏水的鄉間宅邸和一疊欠據。親戚們照舊舉辦晚宴，假裝什麼都沒變。你學會了用哪一支叉子，也學會了在月底數零錢。',
           ['history', 'persuasion'], 6000, [('folklore_book', 1), ('water_bottle', 1)])
background('heretic_scholar', '異端學者', 'Heretic scholar',
           '你讀了不該讀的書，問了不該問的問題，然後被上一所學院客客氣氣地請了出去。聖羅蘭是你的第二次機會——或者，第二個可以挖的洞。',
           ['research', 'ancient_civilizations'], 4000, [('folklore_book', 1), ('black_coffee', 1)])
background('street_orphan', '街頭孤兒', 'Street orphan',
           '你在下坡長大，知道哪條巷子能躲雨，哪個大人不能信。收到獎學金通知的那天，你一個人在教堂台階上坐了很久。',
           ['stealth', 'insight'], 1500, [('pocket_knife', 1), ('rice_ball', 2)])
background('cult_runaway', '秘教逃亡者', 'Cult runaway',
           '你從小在一個「讀書會」裡長大，直到某天夜裡，你看見了他們真正在讀的東西。你逃了出來，改了名字，搬到海霧。你希望他們沒有跟來。',
           ['deception', 'survival'], 2500, [('bandage', 1), ('water_bottle', 1)])
background('herbalist_family', '藥草世家', 'Herbalist family',
           '家裡三代經營藥草鋪，你是在曬乾的藥材堆裡寫完功課長大的。所有人都以為你會繼承店面，你自己也這麼以為——直到錄取信寄到。',
           ['alchemy', 'farming'], 5000, [('herbal_salve', 2), ('herb_tea', 2), ('trowel', 1)])
background('bounty_hunter', '賞金獵人', 'Bounty hunter',
           '中學畢業後，你在二號軌接了兩年委託。賺的錢夠付學費；學到的東西，不太能寫進推薦信裡。',
           ['tracking', 'swordsmanship'], 7000, [('pocket_knife', 1), ('padded_hoodie', 1), ('bandage', 2)])
background('temple_castoff', '神殿棄徒', 'Temple castoff',
           '你在星輝大教堂的孤兒院長大，原本要成為修女。後來發生了一些事——你不太想說——你被送了出來。所有的禱詞你都還記得，只是不再相信。',
           ['healing', 'insight'], 3000, [('beeswax_candle', 1), ('bandage', 2)])
background('courier', '信差', 'Courier',
           '為了存學費，你騎著腳踏車送了兩年信。你知道全城每一條捷徑、每一家店的脾氣，以及每一個會給小費的地址。',
           ['navigation', 'repair'], 4500, [('rain_coat', 1), ('energy_drink', 2)])
background('net_diviner', '碼頭算命師', 'Pier fortune-teller',
           '你在舊碼頭的棧橋上擺了三年攤子，用一副磨舊的牌替人算命，還在《海霧晚報》上有一個小小的專欄。準不準不重要，重要的是你很會說話。你來讀占星，是想知道自己到底有沒有真本事。',
           ['performance', 'deception'], 6500, [('cute_charm', 2), ('oat_latte', 1)])

P.emit()
