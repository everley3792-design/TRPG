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


species('human', '人類', 'Human', '海霧市人口最多的種族，什麼工作都有人在做，什麼八卦都有人在傳。',
        '沒有尖耳朵、沒有角、沒有鱗片。五百年來一直被說「適應力很強」，聽久了也分不清是稱讚還是同情。', 85, 18, 70, {})
species('elf', '精靈', 'Elf', '長壽、慢節奏，在公務員體系和大學教職裡的比例高得驚人。',
        '尖耳朵，夜視比人類好一點，睡眠需求少一點。活得太久的缺點是，什麼流行都覺得以前看過。', 600, 25, 400, {'dex': 1, 'con': -1}, {'sleep': 0.8})
species('half_elf', '半精靈', 'Half-elf', '兩邊都不完全接納，所以最會在網路上找到自己人。',
        '耳朵微尖，壽命比人類長一些。小時候常被問「你到底算哪一邊」，長大以後學會回答「我算我自己」。', 160, 20, 140, {'cha': 1, 'str': -1})
species('drow', '卓爾', 'Drow', '夜行性，視力極好，常被誤會跟黑幫有關——有時候不是誤會。',
        '灰白或深紫的皮膚，怕強光。白天會累，晚上精神特別好；海霧市的霧對他們來說剛剛好。', 400, 25, 300, {'dex': 1, 'wis': 1, 'con': -1}, {'energy': 1.1}, (2, -2))
species('tiefling', '提夫林', 'Tiefling', '角、尾巴、偶爾冒火的脾氣。藝術圈和夜生活裡很多，常被貼標籤。',
        '紅、紫或深藍色的皮膚，角的形狀各不相同。體溫偏高，不怕熱，也不太怕別人的眼光——至少表面上。', 100, 18, 85, {'cha': 2, 'wis': -1}, None, (0, 6))
species('dragonborn', '龍裔', 'Dragonborn', '體溫高、愛速度，物流、消防和機車圈的中堅分子。',
        '鱗片、尾巴，有些人能噴一點點火。食量很大，冷天不太會冷，夏天會熱到想死。', 90, 18, 80, {'str': 2, 'dex': -1}, {'hunger': 1.2}, (6, -2))
species('dhampir', '吸血鬼裔', 'Dhampir', '需要合法血液配給的夜班族，日光過敏，大多很怕被當成怪物。',
        '蒼白、犬齒略長、對日光敏感。一般食物也能吃，但需要定期補充血液配給；沒有的時候，會一直想著別人的脖子，然後很討厭自己。', 200, 18, 160, {'dex': 1, 'cha': 1, 'con': -1}, {'hunger': 1.1, 'sleep': 0.9}, (4, -4))
species('fae', '妖精裔', 'Fae-blooded', '小巧、情緒外放、翅膀很脆弱。音樂圈和網紅界的大宗。',
        '個子比人類小一號，背上有半透明的翅膀（大多飛不起來）。對甜食、音樂和一切閃亮的東西毫無抵抗力。', 120, 18, 100, {'dex': 2, 'str': -2}, {'social': 1.2})
species('beastfolk', '獸人族', 'Beastfolk', '雪豹、狼、狐、熊……亞種很多，嗅覺和直覺都強，荒野與保全業常見。',
        '耳朵、尾巴、或多或少的毛。鼻子很靈，靈到在擁擠的地鐵裡是一種折磨。冬天不怕冷，夏天會掉毛掉到懷疑人生。', 80, 18, 70, {'str': 1, 'wis': 1, 'int': -1}, {'hunger': 1.1}, (6, -3))
species('siren', '海妖裔', 'Siren-blooded', '嗓音、鱗片和潮汐週期。大多住在海邊，離海太久會不舒服。',
        '耳後或手臂上有珍珠色的鱗片，嗓音天生好聽。容易口渴，月圓時情緒和身體都會跟著潮汐起伏。', 110, 18, 95, {'cha': 2, 'str': -1}, {'hydration': 1.3})
species('construct', '構裝人偶', 'Construct', '有自主意識的構裝體。運作滿二十一年即為法定成年；公民權爭議到現在都還沒吵完。',
        '陶瓷、黃銅和以太核心。可以吃東西（有些型號甚至能嚐味道），需要的睡眠比較少，但需要定期「整理記憶」。很多人會問你痛不痛——答案通常是「看型號」。', 500, 21, 300,
        {'con': 2, 'cha': -1, 'dex': -1}, {'hunger': 0.5, 'hydration': 0.5, 'sleep': 0.6}, (5, 5))
species('dwarf', '矮人', 'Dwarf', '工坊、礦業、碎碎念。很多人在魔導機械產業工作，對品質的要求高到讓同事崩潰。',
        '矮、壯、手很巧。鬍子（不分性別）是自我表達的一部分。酒量好到不太公平。', 350, 25, 250, {'con': 2, 'cha': -1}, {'energy': 0.9}, (3, 0))
species('dryad', '樹精裔', 'Dryad-blooded', '慢、植物親和，說話前會想很久。園藝、農業和保育界的寶。',
        '皮膚帶一點樹皮的紋路，頭髮裡偶爾會長出葉子。曬太陽會覺得飽，關在室內太久會變得很憂鬱。', 300, 20, 250, {'wis': 2, 'dex': -1}, {'hunger': 0.8, 'social': 0.8})


def background(bid, zh, en, desc, skills, money, items):
    P.add('background', {'id': f'background.{bid}', 'name_key': s(f'background.{bid}.name', zh, en), 'description_key': s(f'background.{bid}.desc', desc),
                         'skills': [f'skill.{x}' for x in skills], 'starting_money': money,
                         'starting_items': [{'item': f'item.{i}', 'quantity': q} for i, q in items]})


background('fallen_noble', '落魄貴族', 'Fallen nobility',
           '你的姓氏在交匯前就存在，現在只剩一棟漏水的老宅和一堆欠款。親戚們還在辦晚宴，假裝什麼都沒變。你學會了用銀器，也學會了在月底算錢。',
           ['history', 'persuasion'], 6000, [('folklore_book', 1), ('water_bottle', 1)])
background('heretic_scholar', '異端學者', 'Heretic scholar',
           '你讀了不該讀的書，問了不該問的問題，然後被前一間學校客氣地請了出去。聖羅蘭是你的第二次機會——或者第二個可以挖的洞。',
           ['research', 'ancient_civilizations'], 4000, [('folklore_book', 1), ('black_coffee', 1)])
background('street_orphan', '街頭孤兒', 'Street orphan',
           '你在下坡長大，知道哪條巷子可以躲雨，哪個大人不能信。拿到獎學金那天，你一個人在超商門口坐了很久。',
           ['stealth', 'insight'], 1500, [('pocket_knife', 1), ('rice_ball', 2)])
background('cult_runaway', '秘教逃亡者', 'Cult runaway',
           '你從小長在一個「讀書會」裡，直到某天晚上你看見了他們真正在讀什麼。你逃了出來，改了名字，搬到海霧市。你希望他們沒有跟來。',
           ['deception', 'survival'], 2500, [('bandage', 1), ('water_bottle', 1)])
background('herbalist_family', '藥草世家', 'Herbalist family',
           '家裡三代開藥草店，你從小在曬乾的藥材堆裡寫作業。大家都以為你會繼承店面，你自己也這麼以為，直到你收到了入學通知。',
           ['alchemy', 'farming'], 5000, [('herbal_salve', 2), ('herb_tea', 2), ('trowel', 1)])
background('bounty_hunter', '賞金獵人', 'Bounty hunter',
           '高中畢業之後，你在二號軌接了兩年的委託。賺的錢夠付學費，學到的東西不太能寫在履歷上。',
           ['tracking', 'swordsmanship'], 7000, [('pocket_knife', 1), ('padded_hoodie', 1), ('bandage', 2)])
background('temple_castoff', '神殿棄徒', 'Temple castoff',
           '你在星輝聖堂的孤兒院長大，原本要成為神官。後來發生了一些事——你不太想說——你被送了出來。你還記得所有的禱詞，只是不再相信它們。',
           ['healing', 'insight'], 3000, [('beeswax_candle', 1), ('bandage', 2)])
background('courier', '外送騎士', 'Courier',
           '為了存學費，你送了兩年外送。你知道全城每一條捷徑，每一間店的出餐速度，和每一個會給小費的地址。',
           ['navigation', 'repair'], 4500, [('rain_coat', 1), ('energy_drink', 2)])
background('net_diviner', '網路占卜師', 'Online diviner',
           '你在「潮汐」上有三萬個追蹤者，每天直播抽牌。準不準不重要，重要的是你很會說話。你來讀占星系，是想知道自己到底是不是真的有天分。',
           ['performance', 'deception'], 6500, [('cute_charm', 2), ('oat_latte', 1)])

P.emit()
