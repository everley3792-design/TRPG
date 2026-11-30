"""Seamist City and St. Laurent University: calendar, money, climate, regions, places,
transit and the starting preset (docs/WORLD_BIBLE.md §2–4)."""
from common import Pack

P = Pack('world', 'city')
s = P.s

# ── calendar: the Confluence Era. A game term is one season of 30 days. ──
WEEK = [('mon', '週一', 'Monday'), ('tue', '週二', 'Tuesday'), ('wed', '週三', 'Wednesday'), ('thu', '週四', 'Thursday'),
        ('fri', '週五', 'Friday'), ('sat', '週六', 'Saturday'), ('sun', '週日', 'Sunday')]
SEASONS = [('autumn', '秋', 'Autumn'), ('winter', '冬', 'Winter'), ('spring', '春', 'Spring'), ('summer', '夏', 'Summer')]
P.add('calendar', {
    'id': 'calendar.confluence', 'name_key': s('calendar.confluence.name', '交匯曆', 'Confluence calendar'),
    'minutes_per_hour': 60, 'hours_per_day': 24,
    'weekdays': [{'id': f'weekday.{i}', 'name_key': s(f'calendar.weekday.{i}', zh, en)} for i, zh, en in WEEK],
    'seasons': [{'id': f'season.{i}', 'name_key': s(f'calendar.season.{i}', zh, en), 'days': 30} for i, zh, en in SEASONS],
    'epoch_year': 503, 'era_key': s('calendar.confluence.era', '交匯紀元', 'Confluence Era'),
})
s('calendar.date_format', '{year}年 {season}・第{day}天 {weekday}', '{weekday}, {season} {day}, {year}')

# ── money: Seamist dollars, one denomination ──
P.add('currency', {'id': 'currency.seamist_dollar', 'name_key': s('currency.seamist_dollar.name', '海霧元', 'Seamist dollar'),
                   'symbol_key': s('currency.seamist_dollar.symbol', '元', 'S$'), 'value': 1})

# ── weather ──
W = [
    ('clear', 'none', 1, {}, '晴', 'Clear', '天很藍，海風把霧吹到外海去了。這種日子在海霧市少得要拍照留念。'),
    ('overcast', 'none', -1, {}, '陰', 'Overcast', '整片天壓著一層灰，像沒洗乾淨的抹布。不冷不熱，就是悶。'),
    ('sea_fog', 'none', -1, {'max_temp': 26, 'travel_multiplier': 1.25}, '海霧', 'Sea fog', '霧從港口一路爬上來，十公尺外的路燈只剩一團黃光。全城的人都在抱怨，也都習慣了。'),
    ('rain', 'rain', -2, {'min_temp': 1, 'travel_multiplier': 1.3, 'exposure_rates': {'need.energy': -2}}, '下雨', 'Rain', '雨不大，但沒完沒了。騎樓下擠滿等雨停的人，外送員披著雨衣在車陣裡鑽。'),
    ('storm', 'rain', -3, {'min_temp': 3, 'travel_multiplier': 1.8, 'exposure_rates': {'need.energy': -6}}, '暴雨', 'Storm', '雨橫著打，招牌被吹得哐哐響。手機跳出災防告警：請勿前往海邊與界隙禁區。'),
    ('snow', 'snow', -1, {'max_temp': 2, 'travel_multiplier': 1.5, 'exposure_rates': {'need.energy': -3}}, '飄雪', 'Snow', '海霧市難得下雪。雪落進霧裡，整座城安靜得像被按了靜音。'),
    ('aether_glimmer', 'none', 0, {}, '以太霧光', 'Aether glimmer', '霧裡浮著細細的光點，是裂隙漏出來的以太。手機訊號變差，施法的人卻覺得手感特別好。'),
]
for i, precip, tm, extra, zh, en, desc in W:
    P.add('weather', {'id': f'weather.{i}', 'name_key': s(f'weather.{i}.name', zh, en), 'description_key': s(f'weather.{i}.desc', desc),
                      'precipitation': precip, 'temp_modifier': tm, **extra, **({'magical': True} if i == 'aether_glimmer' else {})})
for i, zh, en, frm, to, rates in [
    ('freezing', '凍', 'freezing', None, 2, {'need.energy': -5}), ('cold', '冷', 'cold', 2, 12, {'need.energy': -2}),
    ('mild', '舒服', 'mild', 12, 24, {}), ('warm', '熱', 'warm', 24, 30, {'need.hydration': -1.5}),
    ('hot', '悶熱', 'sweltering', 30, None, {'need.hydration': -4, 'need.energy': -1.5})]:
    d = {'id': f'temperature_band.{i}', 'name_key': s(f'temperature_band.{i}.name', zh, en), 'exposure_rates': rates}
    if frm is not None: d['from'] = frm
    if to is not None: d['to'] = to
    P.add('temperature_band', d)


def climate(cid, zh, en, fog_bonus):
    seasons = {
        'season.autumn': (22, 3, 5, {'clear': 28, 'overcast': 28, 'sea_fog': 18, 'rain': 20, 'storm': 4, 'aether_glimmer': 2}),
        'season.winter': (11, 3, 4, {'clear': 18, 'overcast': 34, 'sea_fog': 26, 'rain': 17, 'storm': 1, 'snow': 2, 'aether_glimmer': 2}),
        'season.spring': (18, 3, 5, {'clear': 22, 'overcast': 28, 'sea_fog': 24, 'rain': 23, 'storm': 1, 'aether_glimmer': 2}),
        'season.summer': (29, 2, 5, {'clear': 40, 'overcast': 20, 'sea_fog': 6, 'rain': 18, 'storm': 14, 'aether_glimmer': 2}),
    }
    P.add('climate', {'id': cid, 'name_key': s(f'{cid}.name', zh, en), 'persistence': 0.6, 'seasons': {
        k: {'temp_mean': m - (2 if fog_bonus else 0), 'temp_range': r, 'diurnal': d,
            'weather': {f'weather.{w}': (v + (12 if fog_bonus and w == 'sea_fog' else 0) + (2 if fog_bonus and w == 'aether_glimmer' else 0)) for w, v in ws.items()}}
        for k, (m, r, d, ws) in seasons.items()}})


climate('climate.seamist_coast', '海霧沿岸', 'Seamist coast', False)
climate('climate.mist_belt', '迷霧林帶', 'Mist Belt', True)

# ── regions ──
REGIONS = [
    ('campus', '聖羅蘭魔大', 'St. Laurent University', 50, 46, 'climate.seamist_coast',
     '兩百八十年的校園：粗獷主義的混凝土實驗大樓、爬滿常春藤的舊圖書館、玻璃溫室，還有永遠在施工的圍籬。鐘塔每整點響一次，沒人知道它為什麼永遠快兩分鐘。'),
    ('uni_district', '學府區', 'University District', 56, 52, 'climate.seamist_coast',
     '大學城的另一半：霧燈街的手搖飲、影印店、二十四小時超商、一間比一間便宜的自助餐，以及一棟比一棟老的出租公寓。'),
    ('old_port', '舊港區', 'Old Port', 74, 62, 'climate.seamist_coast',
     '以前的貨運港，現在是文青、樂團和夜貓子的地盤。倉庫改成 Livehouse 和酒吧，漁市場凌晨三點就開始吵。'),
    ('central', '中央區', 'Central', 62, 36, 'climate.seamist_coast',
     '玻璃大樓、市政廳、商場和公會。上班族在這裡排隊買咖啡，界隙管理局的公務車在這裡違規停車。'),
    ('rust_tooth', '鏽齒巷', 'Rust Tooth', 80, 30, 'climate.seamist_coast',
     '舊鐵道調車場的地下。官方地圖上這裡是「廢棄設施」；實際上，這裡是全城最熱鬧的黑市。'),
    ('starlight', '星輝區', 'Starlight', 40, 28, 'climate.seamist_coast',
     '教廷的地盤。白牆、鐘聲、修剪整齊的樹；牆後面是下坡，海霧市沒人想拍照的那一面。'),
    ('mirror_lake', '霧鏡湖畔', 'Mirror Lake', 22, 62, 'climate.seamist_coast',
     '城西的湖，綠線地鐵的終點。農場、度假小屋、釣客，還有一座聽說鬧鬼、所以很便宜的湖畔莊園。'),
    ('mist_belt', '迷霧林帶', 'Mist Belt', 30, 12, 'climate.mist_belt',
     '城北半封鎖的森林。裂隙殘霧終年不散，巡林員說走進霧裡迷路的人，有一半會在另一頭被找到——另一半沒有。'),
    ('deep_ruins', '地下古遺跡', 'The Deep Ruins', 52, 80, None,
     '交匯潮汐之前就存在的地下城。牆上刻的文字沒有人讀得懂，鐘的形狀卻到處都是。'),
    ('rift_sea', '秘境海域', 'The Rift Sea', 92, 82, 'climate.seamist_coast',
     '外海的裂隙礁群。海水顏色不對，魚的長相也不對，價錢倒是很對。'),
]
for rid, zh, en, x, y, cl, desc in REGIONS:
    d = {'id': f'region.{rid}', 'name_key': s(f'region.{rid}.name', zh, en), 'description_key': s(f'region.{rid}.desc', desc), 'map': {'x': x, 'y': y}}
    if cl: d['climate'] = cl
    P.add('region', d)

LOC = {}


def L(lid, region, kind, env, x, y, zh, en, desc, tags=(), parent=None, hidden=False, links=()):
    d = {'id': lid, 'region': f'region.{region}', 'name_key': s(f'{lid}.name', zh, en), 'description_key': s(f'{lid}.desc', desc),
         'kind': kind, 'environment': env, 'map': {'x': x, 'y': y}, 'tags': list(tags)}
    if parent: d['parent'] = parent
    if hidden: d['known_by_default'] = False
    d['connections'] = []
    for link in links:
        to, minutes, *rest = link
        c = {'to': to, 'minutes': minutes}
        if rest:
            mode, fare, *svc = rest
            c['mode'] = mode
            if fare: c['fare'] = fare
            if svc: c['service'] = svc[0]
        d['connections'].append(c)
    LOC[lid] = P.add('location', d)
    return lid


# Hours of service: metro 05:30–23:30 (green line 06:00–23:10), owl bus 23:00–05:30.
METRO, GREEN, OWL = [5.5, 23.5], [6, 23.17], [23, 5.5]

# ── campus ──
L('location.campus.main_gate', 'campus', 'landmark', 'outdoor', 50, 92, '正門', 'Main Gate',
  '鑄鐵大門上的校徽被鴿子當成了公寓。警衛室的老吳在看手機直播，頭也不抬地揮手讓你過。', ['campus', 'gate'],
  links=[('location.uni.station', 4), ('location.campus.bell_square', 4)])
L('location.campus.bell_square', 'campus', 'outdoor', 'outdoor', 50, 70, '鐘塔廣場', 'Bell Tower Square',
  '校園正中央的石板廣場。鐘塔永遠快兩分鐘，社團攤位永遠在發傳單，廣場邊的長椅永遠有人在補眠。', ['campus', 'gathering', 'ceremony', 'seating'],
  links=[('location.campus.admin', 2), ('location.campus.library', 3), ('location.campus.student_center', 3), ('location.campus.lecture_hall', 3),
         ('location.campus.cafeteria', 4), ('location.campus.lakeside_walk', 5)])
L('location.campus.admin', 'campus', 'building', 'indoor', 38, 66, '行政大樓', 'Administration Building',
  '註冊組、獎學金辦公室和一台永遠故障的飲水機。窗口的精靈職員據說從交匯百年就在這裡午休。', ['campus', 'office', 'water_source'])
L('location.campus.library', 'campus', 'building', 'indoor', 34, 56, '聖羅蘭總圖', 'St. Laurent Library',
  '爬滿常春藤的老建築，裡面卻是全校冷氣最強的地方。一樓是二十四小時自習區，泡麵味和咖啡味打了兩百年的仗。', ['campus', 'study', 'archive', 'seating'],
  links=[('location.campus.forbidden_stacks', 3)])
L('location.campus.forbidden_stacks', 'campus', 'room', 'indoor', 28, 52, '禁書區', 'The Restricted Stacks',
  '總圖地下二樓，鐵柵門後面。燈只開一半，書架之間的溫度比外面低好幾度。管理員的桌上永遠有一杯冷掉的黑咖啡。', ['campus', 'study', 'archive', 'aether'],
  parent='location.campus.library')
L('location.campus.student_center', 'campus', 'building', 'indoor', 60, 62, '學生活動中心', 'Student Activity Centre',
  '社團辦公室、學生會辦公室、桌球桌，還有一台會吃硬幣的販賣機。走廊上貼滿社團招生海報，一層蓋一層。', ['campus', 'social', 'gathering', 'seating'])
L('location.campus.lecture_hall', 'campus', 'building', 'indoor', 56, 76, '綜合教學大樓', 'General Lecture Building',
  '十二層的混凝土方塊，電梯永遠在八樓。通識課都在這裡上，大教室最後一排的插座是全校最搶手的地產。', ['campus', 'classes', 'study'])
L('location.campus.cafeteria', 'campus', 'building', 'indoor', 66, 72, '第一學生餐廳', 'First Student Cafeteria',
  '學餐。炸雞腿飯九十五元，上學期還是九十。打菜的牛頭人大叔會多給你一勺菜，如果你記得說謝謝。', ['campus', 'food', 'meal_hall', 'seating', 'water_source', 'gathering'])
L('location.campus.forge', 'campus', 'building', 'indoor', 72, 56, '魔導工坊大樓', 'Arcane Engineering Workshops',
  '機油、焊錫和燒焦的以太電路。凌晨兩點還有人在改機車，鄧肯教授的吼聲隔三層樓都聽得到。', ['campus', 'workbench', 'classes', 'training'],
  links=[('location.campus.student_center', 3), ('location.campus.duel_arena', 3)])
L('location.campus.alchemy_hall', 'campus', 'building', 'indoor', 76, 66, '煉金實驗大樓', 'Alchemy Laboratories',
  '整棟樓聞起來像中藥行混烘焙坊。三樓的抽風機壞了一個學期，所以三樓的人都很有個性。', ['campus', 'alchemy', 'kitchen', 'classes'],
  links=[('location.campus.cafeteria', 2), ('location.campus.forge', 3)])
L('location.campus.soul_forensics', 'campus', 'building', 'indoor', 24, 70, '靈魂法醫學院', 'School of Soul Forensics',
  '大樓外表很普通，地下室的解剖室很不普通。走廊上的告示寫著：「請勿與標本交談。標本也請勿與學生交談。」', ['campus', 'classes', 'study'],
  links=[('location.campus.admin', 3)])
L('location.campus.observatory', 'campus', 'building', 'covered', 20, 42, '占星台', 'Observatory',
  '校園最高的地方。圓頂可以打開，伺服器機房在樓下嗡嗡作響——占星系現在一半用星星，一半用數據。', ['campus', 'classes', 'study', 'stargaze'],
  links=[('location.campus.library', 4)])
L('location.campus.beast_park', 'campus', 'outdoor', 'outdoor', 84, 40, '奇獸保育園區', 'Beast Conservation Park',
  '圍欄、樹屋、水池和一塊寫著「請勿餵食（包括學長）」的牌子。空氣裡有乾草和濕羽毛的味道。', ['campus', 'garden', 'classes', 'forest'],
  links=[('location.campus.glasshouses', 3), ('location.campus.alchemy_hall', 5)])
L('location.campus.glasshouses', 'campus', 'building', 'covered', 82, 26, '溫室群', 'The Glasshouses',
  '七棟玻璃溫室連成一串。最裡面那棟種的東西會跟著人轉頭，園藝社說那是向光性。', ['campus', 'garden', 'allotment', 'herbs', 'plants'],
  links=[('location.campus.lakeside_walk', 6)])
L('location.campus.duel_arena', 'campus', 'building', 'covered', 74, 44, '決鬥場', 'Duelling Arena',
  '半露天的圓形場地，地板上的防護陣每年重畫一次。看台上永遠坐著幾個假裝在讀書、其實在看決鬥社練習的人。', ['campus', 'training', 'practice'],
  links=[('location.campus.track', 3), ('location.campus.beast_park', 4)])
L('location.campus.track', 'campus', 'outdoor', 'outdoor', 66, 40, '操場', 'Athletics Track',
  'PU 跑道、生鏽的單槓。晚上十點以後是夜跑社和情侶的時間，兩邊互相假裝沒看到對方。', ['campus', 'training', 'gathering'],
  links=[('location.campus.student_center', 4)])
L('location.campus.north_dorm', 'campus', 'building', 'indoor', 40, 84, '北棟宿舍', 'North Hall',
  '四人房，熱水限時，門禁形同虛設。走廊上永遠有人在講電話、煮泡麵、或者兩件事一起做。', ['campus', 'housing', 'dormitory', 'bed', 'washroom', 'kitchen', 'social'],
  links=[('location.campus.bell_square', 5), ('location.campus.main_gate', 4)])
L('location.campus.south_dorm', 'campus', 'building', 'indoor', 62, 86, '南棟宿舍', 'South Hall',
  '雙人房，比北棟貴、比北棟安靜。舍監黃阿姨的眼睛比監視器還準。', ['campus', 'housing', 'dormitory', 'bed', 'washroom'],
  links=[('location.campus.main_gate', 4), ('location.campus.cafeteria', 5)])
L('location.campus.grad_apartments', 'campus', 'building', 'indoor', 88, 74, '研究生公寓', 'Graduate Apartments',
  '研究生和助教住的地方。走廊很安靜，安靜到你聽得見每一間房裡的鍵盤聲和嘆氣聲。', ['campus', 'housing', 'bed', 'washroom', 'kitchen'],
  links=[('location.campus.alchemy_hall', 4)])
L('location.campus.lakeside_walk', 'campus', 'outdoor', 'outdoor', 78, 86, '湖濱步道', 'Lakeside Walk',
  '校內小湖邊的步道，路燈每隔一盞壞一盞。黃昏的時候很美，半夜的時候很適合告白或者被搶劫。', ['campus', 'water_source', 'fishing', 'seating', 'reeds'],
  links=[('location.campus.south_dorm', 4), ('location.campus.grad_apartments', 4)])
L('location.campus.infirmary', 'campus', 'building', 'indoor', 30, 78, '醫護中心', 'Health Centre',
  '護理師只有兩個，病床只有六張，魔力反噬的學生永遠排在最前面。櫃台上有一碗免費的薄荷糖。', ['campus', 'seating', 'water_source'],
  links=[('location.campus.north_dorm', 3), ('location.campus.admin', 4)])

# ── University District ──
L('location.uni.station', 'uni_district', 'landmark', 'covered', 50, 30, '學府站', 'University Station',
  '紅線和綠線的轉乘站。出口的手扶梯又在維修，大家一邊抱怨一邊爬樓梯，像每天的晨間運動。', ['town', 'station'],
  links=[('location.central.station', 9, 'metro', 30, METRO), ('location.lake.station', 22, 'metro', 45, GREEN),
         ('location.uni.mistlamp_street', 3)])
L('location.uni.mistlamp_street', 'uni_district', 'district', 'outdoor', 60, 50, '霧燈街', 'Mistlamp Street',
  '學生商店街。手搖飲、影印店、二手書店、塔羅占卜攤，路燈是古董瓦斯燈改成的以太燈，起霧時特別漂亮。', ['town', 'shops', 'gathering', 'food'],
  links=[('location.uni.moonlight_mart', 2), ('location.uni.calorie_buffet', 2), ('location.uni.latte', 2), ('location.uni.flats', 4),
         ('location.central.plaza', 80), ('location.starlight.gate', 95)])
L('location.uni.moonlight_mart', 'uni_district', 'building', 'indoor', 70, 40, '月光超商', 'Moonlight Mart',
  '二十四小時。夜班店員是一台很有禮貌的構裝人偶，會提醒你御飯糰已經過期十分鐘、但還是很好吃。門口就是夜間公車「貓頭鷹線」的站牌。', ['town', 'shops', 'water_source'],
  links=[('location.central.station', 30, 'bus', 15, OWL)])
L('location.uni.calorie_buffet', 'uni_district', 'building', 'indoor', 70, 60, '卡路里自助餐', 'Calorie Buffet',
  '秤重計價，老闆娘的手比電子秤還準。白飯免費續，這件事拯救過無數學期末的錢包。', ['town', 'food', 'meal_hall', 'seating', 'gathering'])
L('location.uni.latte', 'uni_district', 'building', 'indoor', 48, 62, '煉金拿鐵 霧燈店', 'Alchemist Latte (Mistlamp)',
  '連鎖咖啡廳的學府分店。煉金烘焙的燕麥拿鐵一杯八十，插座全部被筆電佔滿，店員是全城最會假裝聽不到抱怨的人。', ['town', 'food', 'seating', 'study'])
L('location.uni.flats', 'uni_district', 'building', 'indoor', 36, 70, '霧燈街公寓', 'Mistlamp Flats',
  '五層樓、沒電梯、樓梯間貼著「請勿在陽台施放火系法術」。房東住一樓，房租月初準時漲。', ['town', 'housing', 'bed', 'washroom', 'kitchen'])

# ── Old Port ──
L('location.port.station', 'old_port', 'landmark', 'covered', 30, 30, '舊港站', 'Old Port Station',
  '紅線的終點。月台牆上的磁磚畫著五百年前的港口，有人用麥克筆在帆船上畫了一隻觸手。', ['town', 'station'],
  links=[('location.central.station', 8, 'metro', 30, METRO), ('location.port.warehouse_row', 3)])
L('location.port.warehouse_row', 'old_port', 'district', 'outdoor', 50, 46, '倉庫街', 'Warehouse Row',
  '紅磚倉庫一路排到海邊，一半改成了選物店和咖啡廳，另一半還是倉庫——只是你不知道裡面放什麼。', ['town', 'gathering'],
  links=[('location.port.livehouse', 2), ('location.port.silver_badge', 3), ('location.port.fish_market', 4), ('location.port.lighthouse', 8),
         ('location.port.pier', 5), ('location.central.plaza', 55)])
L('location.port.livehouse', 'old_port', 'building', 'indoor', 40, 60, '「潮聲」Livehouse', 'Tidesound Livehouse',
  '舊冷凍倉庫改的。音響很好，空調很爛，週末樂團一團接一團，地板會跟著低音一起震。', ['town', 'tavern', 'social', 'gathering'])
L('location.port.silver_badge', 'old_port', 'building', 'indoor', 58, 62, '銀牌', 'The Silver Badge',
  '深夜食堂兼精釀酒吧。吧台後面掛著一枚舊的銀牌獵人徽章，菜單寫在黑板上，最下面一行：「失戀打九折，要證明」。', ['town', 'tavern', 'food', 'seating', 'gathering'])
L('location.port.fish_market', 'old_port', 'building', 'covered', 70, 54, '漁市場', 'Fish Market',
  '凌晨三點開市，九點收攤。海妖阿嬤一邊殺魚一邊唱歌，她說這樣魚比較新鮮，沒人敢問為什麼。', ['town', 'market_stalls', 'shops', 'water_source'])
L('location.port.lighthouse', 'old_port', 'landmark', 'outdoor', 86, 30, '舊燈塔', 'The Old Lighthouse',
  '早就不亮了，但每次大霧，海上的漁船都說看見它在閃。守塔人不肯說那是什麼。', ['town', 'stargaze'])
L('location.port.pier', 'old_port', 'outdoor', 'outdoor', 84, 70, '港口碼頭', 'Harbour Pier',
  '漁船和觀光船都停在這裡。船長們在等客人，海鷗在等船長們分心。往外海的船從這裡出發。', ['town', 'fishing', 'water_source'],
  links=[('location.sea.reef', 70, 'boat', 350, [5, 16])])

L('location.port.lofts', 'old_port', 'building', 'indoor', 30, 70, '倉庫閣樓公寓', 'Warehouse Lofts',
  '倉庫二樓隔成的閣樓，天花板很高，暖氣很差，房租在舊港區算便宜。樓梯間永遠有人在搬樂器。', ['town', 'housing', 'bed', 'washroom', 'kitchen'],
  links=[('location.port.warehouse_row', 3)])

# ── Central ──
L('location.central.station', 'central', 'landmark', 'covered', 50, 54, '中央車站', 'Central Station',
  '三條線交會的大站，地下街像迷宮，連鎖店一間接一間。尖峰時段，龍裔上班族的體溫讓整個月台熱得像夏天。', ['town', 'station', 'shops'],
  links=[('location.starlight.station', 7, 'metro', 25, METRO), ('location.rust.yard_station', 11, 'metro', 35, METRO), ('location.central.plaza', 3)])
L('location.central.plaza', 'central', 'district', 'outdoor', 50, 36, '市政廣場', 'Civic Plaza',
  '噴水池、鴿子、抗議的人和看抗議的人。旁邊的大螢幕在播界隙管理局的宣導短片：「看到霧，請後退」。', ['town', 'gathering', 'seating'],
  links=[('location.central.city_hall', 2), ('location.central.rift_authority', 3), ('location.central.guild', 3), ('location.central.latte', 2),
         ('location.central.mall', 3), ('location.starlight.gate', 40)])
L('location.central.city_hall', 'central', 'building', 'indoor', 30, 24, '市政廳', 'City Hall',
  '辦證、改名、繳罰單。抽號碼牌的機器會用三種語言說「請耐心等候」，其中一種是精靈語，聽起來比較有誠意。', ['town', 'office'])
L('location.central.rift_authority', 'central', 'building', 'indoor', 70, 20, '界隙管理局', 'Rift Authority',
  '一棟灰色大樓，窗戶全是單向玻璃。大廳的宣導海報上，管理局專員笑得很親切，這是全大樓唯一笑著的人。', ['town', 'office'])
L('location.central.guild', 'central', 'building', 'indoor', 76, 40, '冒險者公會 海霧分會', 'Adventurers\' Guild, Seamist Branch',
  '委託看板佔滿一整面牆：找貓、護送、清理地下室、調查失蹤。矮人櫃台員會先問你有沒有保險。', ['town', 'office', 'seating', 'gathering'])
L('location.central.latte', 'central', 'building', 'indoor', 34, 46, '煉金拿鐵 中央旗艦店', 'Alchemist Latte (Flagship)',
  '旗艦店有兩層樓和一台會唱歌的咖啡機。上班族排隊的樣子很像在等某種儀式。', ['town', 'food', 'seating', 'study'])
L('location.central.mall', 'central', 'building', 'indoor', 66, 58, '海霧百貨', 'Seamist Department Store',
  '十層樓，地下一樓美食街，頂樓有個沒人去的空中花園。週年慶的時候人多到需要護盾法術。', ['town', 'shops', 'food', 'seating'])

L('location.central.tower_flats', 'central', 'building', 'indoor', 86, 70, '潮線大廈', 'Tideline Tower',
  '二十八層的電梯大樓，大廳有管理員和一盆假的蘭花。住在這裡的人都很忙，忙到不認識鄰居。', ['town', 'housing', 'bed', 'washroom', 'kitchen'],
  links=[('location.central.mall', 4)])

# ── Rust Tooth ──
L('location.rust.yard_station', 'rust_tooth', 'landmark', 'covered', 30, 20, '調車場站', 'Yard Station',
  '藍線上最冷清的一站。月台盡頭有一扇寫著「員工專用」的門，門沒鎖，誰都知道。', ['town', 'station'],
  links=[('location.rust.alley', 4)])
L('location.rust.alley', 'rust_tooth', 'district', 'covered', 50, 46, '鏽齒巷', 'Rust Tooth Alley',
  '舊調車場地下的一條長巷，頭頂是鏽掉的鐵軌，兩邊是攤位、霓虹燈和改裝的魔導零件。這裡什麼都能買，包括你不該買的東西。', ['town', 'shops', 'market_stalls', 'gathering', 'aether'],
  links=[('location.rust.clinic', 2), ('location.rust.track_two', 3), ('location.rust.fight_pit', 4), ('location.rust.auction', 5)])
L('location.rust.clinic', 'rust_tooth', 'building', 'indoor', 30, 64, '鏽齒診所', 'Rust Tooth Clinic',
  '門口掛著一塊手寫招牌：「魔力反噬、刀傷、不想去醫院的。不收現金以外的東西。」裡面意外地乾淨。', ['town', 'seating', 'water_source'])
L('location.rust.track_two', 'rust_tooth', 'building', 'covered', 66, 30, '二號軌', 'Track Two',
  '廢棄的二號月台，現在是賞金獵人公會的非正式窗口。通緝單貼在舊時刻表上，掮客坐在售票亭裡嗑瓜子。', ['town', 'office', 'gathering'])
L('location.rust.fight_pit', 'rust_tooth', 'building', 'indoor', 70, 64, '地下拳場', 'The Pit',
  '鐵絲網圍起來的圓形場地，看台上的人比場上的人還兇。莊家記得每個欠錢的人的臉。', ['town', 'training', 'tavern'])
L('location.rust.auction', 'rust_tooth', 'room', 'indoor', 86, 50, '地下拍賣廳', 'The Back Room',
  '要有人帶才進得來。拍賣的東西沒有標價，也沒有來源。', ['town', 'shops'], hidden=True)

# ── Starlight ──
L('location.starlight.station', 'starlight', 'landmark', 'covered', 60, 20, '星輝站', 'Starlight Station',
  '藍線的站。月台乾淨得發亮，牆上的廣告全是教廷的慈善募款。', ['town', 'station'],
  links=[('location.starlight.gate', 3)])
L('location.starlight.gate', 'starlight', 'district', 'outdoor', 56, 40, '聖堂前庭', 'Cathedral Forecourt',
  '修剪整齊的樹、白色的石階、在台階上餵鴿子的老人。星輝聖堂的影子在下午會蓋住半條街。', ['town', 'gathering', 'seating'],
  links=[('location.starlight.cathedral', 2), ('location.starlight.relief', 5)])
L('location.starlight.cathedral', 'starlight', 'building', 'indoor', 50, 62, '星輝聖堂', 'Starlight Cathedral',
  '彩繪玻璃把陽光切成碎片，管風琴每天中午響一次。告解室外面排隊的人比你以為的多。', ['town', 'shrine', 'seating'])
L('location.starlight.relief', 'starlight', 'building', 'covered', 26, 58, '救濟站', 'Relief Station',
  '教廷的物資發放處，就在下坡的入口。排隊的人很安靜，發物資的見習神官笑得很用力。', ['town', 'food', 'gathering'],
  links=[('location.starlight.downhill', 3)])
L('location.starlight.downhill', 'starlight', 'district', 'outdoor', 16, 80, '下坡', 'Downhill',
  '貧民區。違建疊著違建，晾衣繩橫過巷子，小孩在積水裡踩出以太的光。這裡的人不太相信教廷，也不太相信你。', ['town', 'gathering'])

L('location.starlight.valentine_house', 'starlight', 'building', 'indoor', 84, 70, '瓦倫丁老宅', 'Valentine House',
  '星輝區最老的一棟房子，比聖堂還老。鐵門上的家徽被鏽蝕得看不清楚，花園裡的玫瑰卻開得很好——好得有點不對勁。', ['town', 'housing', 'bed', 'washroom', 'kitchen', 'archive'],
  links=[('location.starlight.gate', 6)])

# ── Mirror Lake ──
L('location.lake.station', 'mirror_lake', 'landmark', 'outdoor', 70, 30, '霧鏡湖站', 'Mirror Lake Station',
  '綠線的終點，一座小小的地面站。末班車是二十三點十分，錯過的人只能看著湖發呆到天亮。', ['town', 'station'],
  links=[('location.lake.road', 4)])
L('location.lake.road', 'mirror_lake', 'district', 'outdoor', 56, 44, '湖畔路', 'Lakeside Road',
  '沿著湖的雙線道，路邊有賣玉米和蜂蜜的小攤。週末會有騎魔導機車的人來這裡兜風，然後被農場主人罵。', ['town', 'gathering'],
  links=[('location.lake.farm', 8), ('location.lake.dock', 6), ('location.lake.manor', 14)])
L('location.lake.farm', 'mirror_lake', 'outdoor', 'outdoor', 30, 34, '蜂巢與苜蓿農場', 'Hive & Clover Farm',
  '一片魔法有機農場：香草田、蜂箱、雞舍和一台會自己熄火的舊皮卡。空氣裡有花粉和堆肥的味道。', ['town', 'garden', 'allotment', 'herbs', 'plants', 'food'])
L('location.lake.dock', 'mirror_lake', 'outdoor', 'outdoor', 60, 70, '釣魚碼頭', 'Fishing Dock',
  '木頭碼頭伸進湖裡二十公尺。釣客們各自佔一個位置，誰都不說話，除了魚上鉤的時候。', ['town', 'fishing', 'water_source', 'reeds', 'seating'],
  links=[('location.lake.island', 25, 'boat', 120, [7, 18])])
L('location.lake.manor', 'mirror_lake', 'building', 'indoor', 20, 74, '湖畔莊園', 'Lakeside Manor',
  '三層樓的老莊園，花園荒了，屋頂漏水，價格便宜得可疑。房仲說「前屋主走得很安詳」，然後就不說話了。', ['town', 'housing', 'bed', 'washroom', 'kitchen', 'allotment'])
L('location.lake.island', 'mirror_lake', 'outdoor', 'outdoor', 46, 90, '湖心小島', 'The Island',
  '湖中央的小島，只有一棵大樹和一座倒塌的石亭。起霧的時候，從岸邊看不見它。', ['fishing', 'forest', 'aether'], hidden=True)

# ── Mist Belt ──
L('location.mist.ranger_station', 'mist_belt', 'building', 'indoor', 70, 80, '巡林站', 'Ranger Station',
  '林帶入口的木屋，牆上掛著地圖、急救包和一張「本月失蹤人數：0」的白板。數字是用磁鐵貼的。', ['seating', 'water_source', 'office'],
  links=[('location.campus.glasshouses', 45), ('location.mist.conservation', 10), ('location.mist.oak_camp', 25)])
L('location.mist.conservation', 'mist_belt', 'building', 'covered', 86, 60, '奇獸保育中心', 'Beast Sanctuary',
  '受傷的奇獸在這裡療養。籠舍很乾淨，告示寫著：「請勿與獅鷲對視超過三秒。」', ['garden', 'forest'])
L('location.mist.oak_camp', 'mist_belt', 'wilderness', 'outdoor', 50, 50, '古橡樹營地', 'Old Oak Camp',
  '一棵大到要五個人才抱得住的橡樹，樹下是露營地。晚上霧進來的時候，營火會變成藍色。', ['forest', 'foraging', 'herbs', 'water_source'],
  links=[('location.mist.fence', 30)])
L('location.mist.fence', 'mist_belt', 'wilderness', 'outdoor', 30, 30, '禁區鐵網', 'The Exclusion Fence',
  '三公尺高的鐵網，上面掛著管理局的警告牌，有好幾處被剪開又補起來。網子另一邊的霧是淡紫色的。', ['forest', 'foraging', 'ore', 'aether'],
  links=[('location.mist.fog_heart', 40)])
L('location.mist.fog_heart', 'mist_belt', 'wilderness', 'outdoor', 16, 12, '霧心', 'The Heart of the Fog',
  '裂隙殘霧最濃的地方。指南針在這裡轉圈，手機顯示的時間會倒退。地上有很多腳印，全部只往裡走。', ['forest', 'aether', 'dungeon'], hidden=True)

# ── Deep Ruins ──
L('location.ruins.stacks_stair', 'deep_ruins', 'room', 'indoor', 30, 20, '書庫下的階梯', 'The Stair Below the Stacks',
  '禁書區最裡面那排書架後面，有一道不在任何平面圖上的石階。牆是濕的，往下的風是暖的。', ['dungeon'], hidden=True,
  links=[('location.campus.forbidden_stacks', 6), ('location.ruins.bell_hall', 15)])
L('location.ruins.drain_gate', 'deep_ruins', 'room', 'indoor', 80, 24, '舊港排水道', 'The Old Port Drains',
  '舊港區的排水系統比城市還老。手電筒照到的磚牆上，每隔一段就刻著一口鐘。', ['dungeon'], hidden=True,
  links=[('location.port.warehouse_row', 10), ('location.ruins.bell_hall', 25)])
L('location.ruins.bell_hall', 'deep_ruins', 'room', 'indoor', 54, 50, '鐘之廳', 'The Hall of Bells',
  '一座挑高的地下大廳，天花板上垂著幾十口生鏽的鐘，沒有一口有鐘舌。你走進來的時候，有一口輕輕晃了一下。', ['dungeon', 'aether'], hidden=True,
  links=[('location.ruins.sunken_nave', 20)])
L('location.ruins.sunken_nave', 'deep_ruins', 'room', 'indoor', 50, 86, '沉堂', 'The Sunken Nave',
  '一座倒過來蓋的教堂：祭壇在天花板上，長椅向下延伸進黑水裡。水面偶爾會冒出一個泡泡，像有人在下面嘆氣。', ['dungeon', 'aether'], hidden=True)

# ── Rift Sea ──
L('location.sea.reef', 'rift_sea', 'wilderness', 'outdoor', 40, 40, '裂隙礁群', 'The Rift Reefs',
  '海面下的礁石會發光，顏色每隔一陣子就換一次。船長說最好的魚都在這裡，最壞的東西也是。', ['fishing', 'water_source', 'aether'],
  links=[('location.sea.wreck', 30, 'boat', 0)])
L('location.sea.wreck', 'rift_sea', 'wilderness', 'outdoor', 70, 70, '沉船灣', 'Wreck Bay',
  '一艘交匯潮汐那年沉下去的貨輪，船頭還露在水面上。海鷗不肯停在上面。', ['fishing', 'dungeon'], hidden=True)

# ── walking routes between districts (long; transit is faster) ──
LOC['location.uni.station']['connections'].append({'to': 'location.port.warehouse_row', 'minutes': 70})
LOC['location.central.station']['connections'].append({'to': 'location.rust.alley', 'minutes': 50})
LOC['location.lake.road']['connections'].append({'to': 'location.uni.mistlamp_street', 'minutes': 150})

# ── travel activities ──
P.add('world_preset', {'id': 'world_preset.seamist_first_term', 'name_key': s('world_preset.seamist_first_term.name', '大一上學期', 'First term, first year'),
                       'calendar': 'calendar.confluence', 'start_minute': 7 * 60 + 40, 'start_location': 'location.uni.station'})

P.emit()
