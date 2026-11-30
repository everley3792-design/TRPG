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

# ── money: pounds, kept in pence (the interface writes £1.20) ──
P.add('currency', {'id': 'currency.seamist_dollar', 'name_key': s('currency.seamist_dollar.name', '鎊', 'pound'),
                   'symbol_key': s('currency.seamist_dollar.symbol', '£', '£'), 'value': 1})

# ── weather ──
W = [
    ('clear', 'none', 1, {}, '晴', 'Clear', '難得的晴天。石牆曬出一種淡淡的蜂蜜色，方庭裡的人都把書攤在草地上，假裝在讀。'),
    ('overcast', 'none', -1, {}, '陰', 'Overcast', '天空低而平，像一塊沒熨過的灰呢子。不冷，也說不上暖。'),
    ('sea_fog', 'none', -1, {'max_temp': 26, 'travel_multiplier': 1.25}, '海霧', 'Sea fog', '霧從河口爬上來，吞掉了尖塔的頂端。街燈在十步之外就只剩一團黃暈，腳步聲倒是比平常清楚。'),
    ('rain', 'rain', -2, {'min_temp': 1, 'travel_multiplier': 1.3, 'exposure_rates': {'need.energy': -2}}, '細雨', 'Rain', '雨細得幾乎看不見，卻能在一刻鐘內濕透一件外套。這裡的人大多不撐傘，只把衣領拉高一點。'),
    ('storm', 'rain', -3, {'min_temp': 3, 'travel_multiplier': 1.8, 'exposure_rates': {'need.energy': -6}}, '暴風雨', 'Storm', '風從海上橫著灌進來，招牌在鐵架上咯吱作響。碼頭升起了黑旗：今天沒有船出海。'),
    ('snow', 'snow', -1, {'max_temp': 2, 'travel_multiplier': 1.5, 'exposure_rates': {'need.energy': -3}}, '飄雪', 'Snow', '雪落進霧裡，整座城安靜下來。鐘聲隔著雪聽起來很遠，像從另一個世紀傳來的。'),
    ('aether_glimmer', 'none', 0, {}, '以太微光', 'Aether glimmer', '霧裡浮著細小的光點，是裂隙漏出來的以太。傳聲石的訊號時斷時續；施法的人卻說，今天手感特別好。'),
]
for i, precip, tm, extra, zh, en, desc in W:
    P.add('weather', {'id': f'weather.{i}', 'name_key': s(f'weather.{i}.name', zh, en), 'description_key': s(f'weather.{i}.desc', desc),
                      'precipitation': precip, 'temp_modifier': tm, **extra, **({'magical': True} if i == 'aether_glimmer' else {})})
for i, zh, en, frm, to, rates in [
    ('freezing', '嚴寒', 'freezing', None, 2, {'need.energy': -5}), ('cold', '冷', 'cold', 2, 12, {'need.energy': -2}),
    ('mild', '溫和', 'mild', 12, 24, {}), ('warm', '暖', 'warm', 24, 30, {'need.hydration': -1.5}),
    ('hot', '炎熱', 'hot', 30, None, {'need.hydration': -4, 'need.energy': -1.5})]:
    d = {'id': f'temperature_band.{i}', 'name_key': s(f'temperature_band.{i}.name', zh, en), 'exposure_rates': rates}
    if frm is not None: d['from'] = frm
    if to is not None: d['to'] = to
    P.add('temperature_band', d)


def climate(cid, zh, en, fog_bonus):
    seasons = {
        'season.autumn': (13, 3, 5, {'clear': 28, 'overcast': 28, 'sea_fog': 18, 'rain': 20, 'storm': 4, 'aether_glimmer': 2}),
        'season.winter': (5, 3, 4, {'clear': 14, 'overcast': 32, 'sea_fog': 24, 'rain': 20, 'storm': 4, 'snow': 6, 'aether_glimmer': 2}),
        'season.spring': (11, 3, 5, {'clear': 22, 'overcast': 28, 'sea_fog': 24, 'rain': 23, 'storm': 1, 'aether_glimmer': 2}),
        'season.summer': (19, 2, 5, {'clear': 36, 'overcast': 26, 'sea_fog': 8, 'rain': 24, 'storm': 4, 'aether_glimmer': 2}),
    }
    P.add('climate', {'id': cid, 'name_key': s(f'{cid}.name', zh, en), 'persistence': 0.6, 'seasons': {
        k: {'temp_mean': m - (2 if fog_bonus else 0), 'temp_range': r, 'diurnal': d,
            'weather': {f'weather.{w}': (v + (12 if fog_bonus and w == 'sea_fog' else 0) + (2 if fog_bonus and w == 'aether_glimmer' else 0)) for w, v in ws.items()}}
        for k, (m, r, d, ws) in seasons.items()}})


climate('climate.seamist_coast', '海霧沿岸', 'Seamist coast', False)
climate('climate.mist_belt', '霧林', 'the Mistwood', True)

# ── regions ──
REGIONS = [
    ('campus', '聖羅蘭學院', 'St. Laurent College', 50, 46, 'climate.seamist_coast',
     '四百年的灰石、尖塔與方庭。十一間學院沿著河岸排開，每一間都有自己的門房、自己的大廳和自己的規矩。鐘塔每刻鐘報一次時，永遠快兩分鐘，沒有人記得是從哪一年開始的。'),
    ('uni_district', '學院街', 'College Street', 56, 52, 'climate.seamist_coast',
     '學院圍牆外的那半座城：窄巷、書店、酒館、有頂市集，以及一棟比一棟老的出租公寓。這裡的房東都認得學院的袍子，也都知道學生什麼時候會付不出房租。'),
    ('old_port', '舊碼頭', 'Old Harbour', 74, 62, 'climate.seamist_coast',
     '紅磚倉庫、生鏽的起重機和永遠在吵架的海鷗。貨船少了以後，倉庫改成了音樂廳、工作室和夜裡才開門的酒館；漁市倒是照舊，天沒亮就開始叫賣。'),
    ('central', '皇冠街', 'Crown Street', 62, 36, 'climate.seamist_coast',
     '市中心。市政廳的鐘、拱廊商場的玻璃頂、中央車站的煤煙與以太味。穿大衣的職員在這裡趕電車，裂隙署的黑色公務車在這裡隨意停靠。'),
    ('rust_tooth', '鏽齒巷', 'Rust Tooth', 80, 30, 'climate.seamist_coast',
     '舊鐵道拱橋底下的一整片巷弄。市政府的地圖上，這裡標著「待拆」；實際上，這是全城最熱鬧、也最不問來歷的市場。'),
    ('starlight', '星輝山', 'Starlight Hill', 40, 28, 'climate.seamist_coast',
     '大教堂所在的山丘。座堂區的草坪修得一絲不苟，鐘聲準時；山腳下的「下坡」則是另一回事——那是海霧市不太願意被看見的一面。'),
    ('mirror_lake', '鏡湖', 'Mirror Lake', 22, 62, 'climate.seamist_coast',
     '城西的湖區，支線火車的終點。農場、蘆葦、釣客，還有一座傳說不太安寧、因此價錢公道得可疑的湖畔莊園。'),
    ('mist_belt', '霧林', 'the Mistwood', 30, 12, 'climate.mist_belt',
     '城北的荒林與沼地，裂隙的殘霧終年不散。巡林人說，在霧裡迷路的人有一半會從另一頭走出來；至於另一半，他們不說。'),
    ('deep_ruins', '地下古城', 'The Deep', 52, 80, None,
     '交匯潮汐之前就在那裡的東西。牆上的文字沒有人讀得懂，鐘的形狀卻到處都是。'),
    ('rift_sea', '裂隙海', 'The Rift Sea', 92, 82, 'climate.seamist_coast',
     '外海的礁群。海水的顏色不對，魚的模樣也不對；漁獲的價錢倒是對得很。'),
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


# Hours of service: trams 05:30–23:30 (branch railway 06:00–23:10), night omnibus 23:00–05:30. Fares in pence.
METRO, GREEN, OWL = [5.5, 23.5], [6, 23.17], [23, 5.5]

# ── campus ──
L('location.campus.main_gate', 'campus', 'landmark', 'outdoor', 50, 92, '正門與門房', 'Porters\' Lodge',
  '橡木大門上的學院紋章被一代代的鴿子坐得發亮。門房長溫恩坐在小窗後面，戴著老花眼鏡讀報紙；他不必抬頭，也知道是誰進來了。', ['campus', 'gate'],
  links=[('location.uni.station', 4), ('location.campus.bell_square', 4)])
L('location.campus.bell_square', 'campus', 'outdoor', 'outdoor', 50, 70, '鐘塔方庭', 'Bell Tower Quad',
  '學院正中央的大方庭。草坪修得像有人拿尺量過，四周的迴廊上永遠有人在背書、等人，或者假裝自己不是在等人。鐘塔的影子每天下午準時掃過整片草地。', ['campus', 'gathering', 'ceremony', 'seating'],
  links=[('location.campus.admin', 2), ('location.campus.library', 3), ('location.campus.student_center', 3), ('location.campus.lecture_hall', 3),
         ('location.campus.cafeteria', 4), ('location.campus.lakeside_walk', 5)])
L('location.campus.admin', 'campus', 'building', 'indoor', 38, 66, '行政樓', 'Registry',
  '註冊處、獎學金辦公室，以及一台永遠「暫停服務」的飲水機。櫃台後的精靈書記伊爾凡據說在這裡工作了一百二十年，其中大半時間在午睡。', ['campus', 'office', 'water_source'])
L('location.campus.library', 'campus', 'building', 'indoor', 34, 56, '拉德克里夫圖書館', 'Radcliffe Library',
  '圓頂下的閱覽室有三層迴廊，綠罩檯燈一盞接一盞。這裡安靜得能聽見翻頁聲，也冷得能看見自己的呼吸——圖書館委員會認為暖氣有損紙張。', ['campus', 'study', 'archive', 'seating'],
  links=[('location.campus.forbidden_stacks', 3)])
L('location.campus.forbidden_stacks', 'campus', 'room', 'indoor', 28, 52, '禁書庫', 'The Restricted Stacks',
  '圖書館地下二層，鐵柵門後。燈只開一半，書架之間比外面冷上好幾度。值夜館員的桌上永遠有一杯冷掉的黑咖啡，和一本攤開的、比她的頭還大的書。', ['campus', 'study', 'archive', 'aether'],
  parent='location.campus.library')
L('location.campus.student_center', 'campus', 'building', 'indoor', 60, 62, '學生會大樓', 'Union Building',
  '社團辦公室、學生會、撞球室，和一台會吞硬幣的自動販賣機。走廊上的布告欄貼滿了招生傳單，一層蓋過一層，像地質剖面。', ['campus', 'social', 'gathering', 'seating'])
L('location.campus.lecture_hall', 'campus', 'building', 'indoor', 56, 76, '考試院', 'Examination Schools',
  '維多利亞時代的講堂樓，天花板高得讓人分心。通識課在這裡上，期末考也在這裡考；據說後排靠窗的位子，是整座學院最搶手的地產。', ['campus', 'classes', 'study'])
L('location.campus.cafeteria', 'campus', 'building', 'indoor', 66, 72, '學院大廳', 'College Hall',
  '長桌、長凳、牆上掛滿歷任院長的肖像，每一位看起來都對你的餐桌禮儀有意見。午餐自取，晚宴要穿袍子；廚房的牛頭人老布拉姆會多給你一勺肉汁，只要你記得說謝謝。', ['campus', 'food', 'meal_hall', 'seating', 'water_source', 'gathering'])
L('location.campus.forge', 'campus', 'building', 'indoor', 72, 56, '以太工坊', 'Aether Workshops',
  '機油、焊錫和燒焦的符文電路。凌晨兩點還有人在改裝摩托，鄧肯教授的吼聲隔三層樓都聽得見。', ['campus', 'workbench', 'classes', 'training'],
  links=[('location.campus.student_center', 3), ('location.campus.duel_arena', 3)])
L('location.campus.alchemy_hall', 'campus', 'building', 'indoor', 76, 66, '煉金實驗室', 'Alchemy Laboratories',
  '整棟樓聞起來像藥草鋪隔壁開了一家麵包坊。三樓的抽風機壞了一整個學期，所以三樓的人都很有個性。', ['campus', 'alchemy', 'kitchen', 'classes'],
  links=[('location.campus.cafeteria', 2), ('location.campus.forge', 3)])
L('location.campus.soul_forensics', 'campus', 'building', 'indoor', 24, 70, '靈魂法醫學院', 'School of Soul Forensics',
  '外觀是一棟普通的灰石樓，地下室卻不普通。走廊的告示寫著：「請勿與標本交談。標本亦請勿與學生交談。」', ['campus', 'classes', 'study'],
  links=[('location.campus.admin', 3)])
L('location.campus.observatory', 'campus', 'building', 'covered', 20, 42, '天文台', 'Observatory',
  '學院最高的地方。銅製圓頂可以轉開；樓下的計算機房日夜嗡嗡作響——如今的占星學，一半看星星，一半看表格。', ['campus', 'classes', 'study', 'stargaze'],
  links=[('location.campus.library', 4)])
L('location.campus.beast_park', 'campus', 'outdoor', 'outdoor', 84, 40, '奇獸園', 'Menagerie',
  '圍欄、樹屋、水池，和一塊寫著「請勿餵食（包括高年級生）」的木牌。空氣裡有乾草和濕羽毛的味道。', ['campus', 'garden', 'classes', 'forest'],
  links=[('location.campus.glasshouses', 3), ('location.campus.alchemy_hall', 5)])
L('location.campus.glasshouses', 'campus', 'building', 'covered', 82, 26, '溫室', 'The Glasshouses',
  '七座鑄鐵玻璃溫室連成一串。最裡面那一座種的東西會跟著人轉頭；園藝會的人說那是向光性，說得不太有把握。', ['campus', 'garden', 'allotment', 'herbs', 'plants'],
  links=[('location.campus.lakeside_walk', 6)])
L('location.campus.duel_arena', 'campus', 'building', 'covered', 74, 44, '決鬥場', 'Duelling Court',
  '半露天的圓形石場，地上的防護陣每年重畫一次。看台上總坐著幾個捧著書、實際上在看決鬥社練習的人。', ['campus', 'training', 'practice'],
  links=[('location.campus.track', 3), ('location.campus.beast_park', 4)])
L('location.campus.track', 'campus', 'outdoor', 'outdoor', 66, 40, '運動場', 'University Parks',
  '一圈煤渣跑道、板球場和幾棵很老的山毛櫸。入夜後是夜跑會和情侶的時間，雙方都很有禮貌地假裝沒看見對方。', ['campus', 'training', 'gathering'],
  links=[('location.campus.student_center', 4)])
L('location.campus.north_dorm', 'campus', 'building', 'indoor', 40, 84, '北庭', 'North Quad',
  '大一新生的宿舍樓。四個人一組，共用一間起居室、一座壁爐和一把永遠找不到的茶壺。樓梯口的告示寫著：熄燈後請勿練習召喚術。', ['campus', 'housing', 'dormitory', 'bed', 'washroom', 'kitchen', 'social'],
  links=[('location.campus.bell_square', 5), ('location.campus.main_gate', 4)])
L('location.campus.south_dorm', 'campus', 'building', 'indoor', 62, 86, '南庭', 'South Quad',
  '雙人房，比北庭貴，也比北庭安靜。舍監休斯太太記得每一位學生的名字、每一扇窗戶，以及每一次晚歸。', ['campus', 'housing', 'dormitory', 'bed', 'washroom'],
  links=[('location.campus.main_gate', 4), ('location.campus.cafeteria', 5)])
L('location.campus.grad_apartments', 'campus', 'building', 'indoor', 88, 74, '研究生樓', 'Graduate Lodgings',
  '研究生和助教住的地方。走廊很安靜，安靜到你聽得見每扇門後的打字機聲和嘆氣聲。', ['campus', 'housing', 'bed', 'washroom', 'kitchen'],
  links=[('location.campus.alchemy_hall', 4)])
L('location.campus.lakeside_walk', 'campus', 'outdoor', 'outdoor', 78, 86, '河畔步道', 'River Walk',
  '沿著河的柳樹步道，平底船靠在岸邊，路燈隔一盞壞一盞。黃昏時很美；入夜之後，很適合告白，也很適合被人從背後拍肩膀。', ['campus', 'water_source', 'fishing', 'seating', 'reeds'],
  links=[('location.campus.south_dorm', 4), ('location.campus.grad_apartments', 4)])
L('location.campus.infirmary', 'campus', 'building', 'indoor', 30, 78, '醫務室', 'Infirmary',
  '兩位護士、六張病床，魔力反噬的學生永遠排在最前面。櫃台上有一碗免費的薄荷糖，和一張寫著「請勿試圖自行解咒」的告示。', ['campus', 'seating', 'water_source'],
  links=[('location.campus.north_dorm', 3), ('location.campus.admin', 4)])

# ── University District ──
L('location.uni.station', 'uni_district', 'landmark', 'covered', 50, 30, '學院街站', 'College Street Stop',
  '電車紅線與鏡湖支線的交會站。鑄鐵雨棚下擠滿了穿袍子的學生和提著菜籃的老太太，報童在叫賣《海霧晚報》。', ['town', 'station'],
  links=[('location.central.station', 9, 'metro', 80, METRO), ('location.lake.station', 22, 'metro', 120, GREEN),
         ('location.uni.mistlamp_street', 3)])
L('location.uni.mistlamp_street', 'uni_district', 'district', 'outdoor', 60, 50, '學院街', 'College Street',
  '石板路兩旁是書店、文具店、裁縫和一家賣了兩百年太妃糖的老鋪。路燈是煤氣燈改成的以太燈，起霧的時候，整條街像浸在一杯淡茶裡。', ['town', 'shops', 'gathering', 'food'],
  links=[('location.uni.moonlight_mart', 2), ('location.uni.calorie_buffet', 2), ('location.uni.latte', 2), ('location.uni.flats', 4),
         ('location.central.plaza', 80), ('location.starlight.gate', 95)])
L('location.uni.moonlight_mart', 'uni_district', 'building', 'indoor', 70, 40, '通宵雜貨鋪', 'All-Night Grocer',
  '整條街唯一徹夜亮燈的店。值夜的是一具很有禮貌的構裝人偶，會提醒你那塊肉派已經過期十分鐘，「但風味不受影響」。門口就是夜間馬車巴士的站牌。', ['town', 'shops', 'water_source'],
  links=[('location.central.station', 30, 'bus', 40, OWL)])
L('location.uni.calorie_buffet', 'uni_district', 'building', 'indoor', 70, 60, '有頂市集', 'The Covered Market',
  '玻璃頂下的老市集：肉鋪、乳酪攤、熱派和一家只賣炸魚薯條的小店。老闆娘朱太太的手比秤還準。', ['town', 'food', 'meal_hall', 'seating', 'gathering'])
L('location.uni.latte', 'uni_district', 'building', 'indoor', 48, 62, '黃銅壺茶館', 'The Brass Kettle',
  '低矮的天花板，凹凸不平的地板，一整面牆的茶罐。司康是熱的，座位是搶的，老闆安娜假裝聽不見任何抱怨。', ['town', 'food', 'seating', 'study'])
L('location.uni.flats', 'uni_district', 'building', 'indoor', 36, 70, '霧燈巷公寓', 'Lamplight Lane Rooms',
  '五層樓的磚造公寓，沒有電梯，樓梯間貼著「請勿於窗台施放火系法術」。房東郭先生住一樓，每個月第一天準時敲門。', ['town', 'housing', 'bed', 'washroom', 'kitchen'])

# ── Old Port ──
L('location.port.station', 'old_port', 'landmark', 'covered', 30, 30, '舊碼頭站', 'Harbour Stop',
  '紅線的終點。站牌旁邊的磁磚畫著五百年前的港口；有人用炭筆在其中一艘帆船上加了一條觸手。', ['town', 'station'],
  links=[('location.central.station', 8, 'metro', 80, METRO), ('location.port.warehouse_row', 3)])
L('location.port.warehouse_row', 'old_port', 'district', 'outdoor', 50, 46, '倉庫街', 'Warehouse Row',
  '紅磚倉庫一路排到海邊。一半改成了工作室和咖啡館，另一半仍然是倉庫——只是沒人知道裡面放著什麼。', ['town', 'gathering'],
  links=[('location.port.livehouse', 2), ('location.port.silver_badge', 3), ('location.port.fish_market', 4), ('location.port.lighthouse', 8),
         ('location.port.pier', 5), ('location.central.plaza', 55)])
L('location.port.livehouse', 'old_port', 'building', 'indoor', 40, 60, '潮聲音樂廳', 'The Tidesound',
  '舊冷藏倉庫改的音樂廳。音響很好，暖氣很差，週末樂團一團接一團，地板跟著低音一起震。', ['town', 'tavern', 'social', 'gathering'])
L('location.port.silver_badge', 'old_port', 'building', 'indoor', 58, 62, '銀牌酒館', 'The Silver Badge',
  '碼頭邊的小酒館，兼賣晚餐。吧台後面掛著一枚舊的銀牌獵人徽章；黑板菜單最底下寫著：「心碎者半價，須出示證明。」', ['town', 'tavern', 'food', 'seating', 'gathering'])
L('location.port.fish_market', 'old_port', 'building', 'covered', 70, 54, '漁市', 'Fish Market',
  '凌晨三點開市，九點收攤。殺魚的海妖婆婆一邊刮鱗一邊唱歌，她說這樣魚比較新鮮；沒有人敢問為什麼。', ['town', 'market_stalls', 'shops', 'water_source'])
L('location.port.lighthouse', 'old_port', 'landmark', 'outdoor', 86, 30, '舊燈塔', 'The Old Lighthouse',
  '早就不亮了。可每逢大霧，海上的漁船都說看見它在閃。守塔人歐瑞爾不肯說那是什麼。', ['town', 'stargaze'])
L('location.port.pier', 'old_port', 'outdoor', 'outdoor', 84, 70, '港口棧橋', 'Harbour Pier',
  '漁船和遊船都靠在這裡。船長們在等客人，海鷗在等船長們分心。往外海的船從這裡出發。', ['town', 'fishing', 'water_source'],
  links=[('location.sea.reef', 70, 'boat', 900, [5, 16])])

L('location.port.lofts', 'old_port', 'building', 'indoor', 30, 70, '倉庫閣樓', 'Warehouse Lofts',
  '倉庫二樓隔成的閣樓，屋頂很高，暖氣很差，租金在碼頭一帶算便宜。樓梯間永遠有人在搬樂器。', ['town', 'housing', 'bed', 'washroom', 'kitchen'],
  links=[('location.port.warehouse_row', 3)])

# ── Central ──
L('location.central.station', 'central', 'landmark', 'covered', 50, 54, '中央車站', 'Central Station',
  '鐵與玻璃的大穹頂，三條電車線和所有火車都在這裡交會。煤煙、以太和烤栗子的味道混在一起，月台上的大鐘從不出錯——這一點，學院的鐘塔應該學學。', ['town', 'station', 'shops'],
  links=[('location.starlight.station', 7, 'metro', 60, METRO), ('location.rust.yard_station', 11, 'metro', 90, METRO), ('location.central.plaza', 3)])
L('location.central.plaza', 'central', 'district', 'outdoor', 50, 36, '市政廣場', 'Market Cross',
  '噴泉、鴿子、發傳單的人，以及看別人發傳單的人。廣場邊的公告板上，裂隙署的海報寫著：「見霧，請後退。」', ['town', 'gathering', 'seating'],
  links=[('location.central.city_hall', 2), ('location.central.rift_authority', 3), ('location.central.guild', 3), ('location.central.latte', 2),
         ('location.central.mall', 3), ('location.starlight.gate', 40)])
L('location.central.city_hall', 'central', 'building', 'indoor', 30, 24, '市政廳', 'Guildhall',
  '辦證、改名、繳罰款。叫號的銅鈴會用三種語言說「請耐心等候」，其中精靈語那一句聽起來最有誠意。', ['town', 'office'])
L('location.central.rift_authority', 'central', 'building', 'indoor', 70, 20, '裂隙署', 'Rift Office',
  '一棟沒有招牌的灰石建築，窗戶全是霧面玻璃。大廳海報上的專員笑得很親切，那大概是整棟樓唯一在笑的人。', ['town', 'office'])
L('location.central.guild', 'central', 'building', 'indoor', 76, 40, '冒險者公會', 'Adventurers\' Guild',
  '委託板佔滿整面牆：找貓、護送、清理地窖、調查失蹤。矮人櫃台員希爾妲問你的第一個問題永遠是：「有保險嗎？」', ['town', 'office', 'seating', 'gathering'])
L('location.central.latte', 'central', 'building', 'indoor', 34, 46, '黃銅壺 皇冠街店', 'The Brass Kettle (Crown Street)',
  '黃銅壺的大店，兩層樓，有一台會吹口哨的茶炊。職員們排隊的樣子，像在等某種莊嚴的儀式。', ['town', 'food', 'seating', 'study'])
L('location.central.mall', 'central', 'building', 'indoor', 66, 58, '布萊克伍德百貨', 'Blackwood\'s',
  '六層樓的百貨公司，玻璃頂拱廊連著三條街。地下一層是食品廳，頂樓有一座沒人去的屋頂花園。年終特賣時，人多到需要護盾術。', ['town', 'shops', 'food', 'seating'])

L('location.central.tower_flats', 'central', 'building', 'indoor', 86, 70, '潮線大廈', 'Tideline House',
  '十二層的新式公寓，大廳有管理員和一盆假蘭花。住在這裡的人都很忙，忙到不認識鄰居。', ['town', 'housing', 'bed', 'washroom', 'kitchen'],
  links=[('location.central.mall', 4)])

# ── Rust Tooth ──
L('location.rust.yard_station', 'rust_tooth', 'landmark', 'covered', 30, 20, '調車場站', 'Yard Stop',
  '藍線上最冷清的一站。月台盡頭有一扇寫著「職員專用」的門；門沒鎖，誰都知道。', ['town', 'station'],
  links=[('location.rust.alley', 4)])
L('location.rust.alley', 'rust_tooth', 'district', 'covered', 50, 46, '鏽齒巷', 'Rust Tooth',
  '鐵道拱橋下的一長串拱洞，每一個都是一間鋪子。頭頂火車隆隆駛過，灰塵像細雪一樣落下。這裡什麼都買得到，包括你不該買的東西。', ['town', 'shops', 'market_stalls', 'gathering', 'aether'],
  links=[('location.rust.clinic', 2), ('location.rust.track_two', 3), ('location.rust.fight_pit', 4), ('location.rust.auction', 5)])
L('location.rust.clinic', 'rust_tooth', 'building', 'indoor', 30, 64, '鏽齒診所', 'The Arch Clinic',
  '門口掛著手寫的木牌：「魔力反噬、刀傷、不想去醫院的。只收現金。」裡面出乎意料地乾淨。', ['town', 'seating', 'water_source'])
L('location.rust.track_two', 'rust_tooth', 'building', 'covered', 66, 30, '二號軌', 'Track Two',
  '廢棄的二號月台，如今是賞金獵人的非正式窗口。通緝令貼在舊時刻表上，掮客坐在售票亭裡嗑瓜子。', ['town', 'office', 'gathering'])
L('location.rust.fight_pit', 'rust_tooth', 'building', 'indoor', 70, 64, '地下拳場', 'The Pit',
  '鐵絲網圍起的圓形場地，看台上的人比場上的人更兇。莊家記得每一張欠錢的臉。', ['town', 'training', 'tavern'])
L('location.rust.auction', 'rust_tooth', 'room', 'indoor', 86, 50, '地下拍賣廳', 'The Back Room',
  '要有人帶路才進得來。拍賣的東西沒有標價，也沒有來歷。', ['town', 'shops'], hidden=True)

# ── Starlight ──
L('location.starlight.station', 'starlight', 'landmark', 'covered', 60, 20, '星輝山站', 'Starlight Hill Stop',
  '藍線的站。月台乾淨得發亮，牆上的海報全是教會的慈善募款。', ['town', 'station'],
  links=[('location.starlight.gate', 3)])
L('location.starlight.gate', 'starlight', 'district', 'outdoor', 56, 40, '座堂區', 'Cathedral Close',
  '修剪整齊的草坪、白色石階，和在台階上餵鴿子的老人。大教堂的影子一到下午就蓋住半條街。', ['town', 'gathering', 'seating'],
  links=[('location.starlight.cathedral', 2), ('location.starlight.relief', 5)])
L('location.starlight.cathedral', 'starlight', 'building', 'indoor', 50, 62, '星輝大教堂', 'Starlight Cathedral',
  '彩繪玻璃把陽光切成碎片，管風琴每天正午響一次。告解室外排隊的人，比你以為的要多。', ['town', 'shrine', 'seating'])
L('location.starlight.relief', 'starlight', 'building', 'covered', 26, 58, '救濟所', 'The Almonry',
  '教會發放物資的地方，就在下坡的入口。排隊的人很安靜，發物資的見習修女笑得很用力。', ['town', 'food', 'gathering'],
  links=[('location.starlight.downhill', 3)])
L('location.starlight.downhill', 'starlight', 'district', 'outdoor', 16, 80, '下坡', 'Downhill',
  '貧民區。違建疊著違建，晾衣繩橫過窄巷，孩子們在積水裡踩出以太的微光。這裡的人不太相信教會，也不太相信你。', ['town', 'gathering'])

L('location.starlight.valentine_house', 'starlight', 'building', 'indoor', 84, 70, '瓦倫丁宅', 'Valentine House',
  '星輝山上最老的房子，比大教堂還老。鐵門上的家徽鏽得看不清，花園裡的玫瑰卻開得極好——好得有點不對勁。', ['town', 'housing', 'bed', 'washroom', 'kitchen', 'archive'],
  links=[('location.starlight.gate', 6)])

# ── Mirror Lake ──
L('location.lake.station', 'mirror_lake', 'landmark', 'outdoor', 70, 30, '鏡湖站', 'Mirror Lake Halt',
  '支線的終點，一座只有一張長椅的小站。末班車是二十三點十分；錯過的人，只能看著湖水坐到天亮。', ['town', 'station'],
  links=[('location.lake.road', 4)])
L('location.lake.road', 'mirror_lake', 'district', 'outdoor', 56, 44, '湖畔小路', 'Lakeside Lane',
  '沿湖的鄉間小路，路邊有自助販賣蜂蜜和雞蛋的木箱，錢投進鐵罐裡。週末會有騎摩托的人來兜風，然後被農場主人罵回去。', ['town', 'gathering'],
  links=[('location.lake.farm', 8), ('location.lake.dock', 6), ('location.lake.manor', 14)])
L('location.lake.farm', 'mirror_lake', 'outdoor', 'outdoor', 30, 34, '蜂巢與苜蓿農場', 'Hive & Clover Farm',
  '香草田、蜂箱、雞舍，和一輛三天兩頭熄火的舊貨車。空氣裡是花粉、乾草和堆肥的味道。', ['town', 'garden', 'allotment', 'herbs', 'plants', 'food'])
L('location.lake.dock', 'mirror_lake', 'outdoor', 'outdoor', 60, 70, '釣魚碼頭', 'Fishing Jetty',
  '木頭棧橋伸進湖裡二十公尺。釣客各據一方，誰也不說話——除非魚上鉤。', ['town', 'fishing', 'water_source', 'reeds', 'seating'],
  links=[('location.lake.island', 25, 'boat', 300, [7, 18])])
L('location.lake.manor', 'mirror_lake', 'building', 'indoor', 20, 74, '湖畔莊園', 'Lakeside Manor',
  '三層樓的老莊園，花園荒了，屋頂漏水，價錢便宜得可疑。仲介說「前任屋主走得很安詳」，然後就不再多說。', ['town', 'housing', 'bed', 'washroom', 'kitchen', 'allotment'])
L('location.lake.island', 'mirror_lake', 'outdoor', 'outdoor', 46, 90, '湖心島', 'The Island',
  '湖中央的小島，只有一棵大樹和一座坍塌的石亭。起霧的時候，從岸上看不見它。', ['fishing', 'forest', 'aether'], hidden=True)

# ── Mist Belt ──
L('location.mist.ranger_station', 'mist_belt', 'building', 'indoor', 70, 80, '巡林小屋', 'Ranger\'s Lodge',
  '林邊的木屋，牆上掛著地圖、急救箱和一塊黑板：「本月失蹤人數：0」。那個「0」是用釘子掛上去的。', ['seating', 'water_source', 'office'],
  links=[('location.campus.glasshouses', 45), ('location.mist.conservation', 10), ('location.mist.oak_camp', 25)])
L('location.mist.conservation', 'mist_belt', 'building', 'covered', 86, 60, '奇獸保育站', 'Beast Sanctuary',
  '受傷的奇獸在這裡休養。獸欄很乾淨，告示寫著：「請勿與獅鷲對視超過三秒。」', ['garden', 'forest'])
L('location.mist.oak_camp', 'mist_belt', 'wilderness', 'outdoor', 50, 50, '古橡營地', 'Old Oak Camp',
  '一棵要五個人才抱得住的橡樹，樹下是營地。夜裡霧進來的時候，營火會變成藍色。', ['forest', 'foraging', 'herbs', 'water_source'],
  links=[('location.mist.fence', 30)])
L('location.mist.fence', 'mist_belt', 'wilderness', 'outdoor', 30, 30, '禁區鐵柵', 'The Exclusion Fence',
  '三公尺高的鐵柵，掛著裂隙署的警告牌，好幾處被剪開又補起來。柵欄另一邊的霧是淡紫色的。', ['forest', 'foraging', 'ore', 'aether'],
  links=[('location.mist.fog_heart', 40)])
L('location.mist.fog_heart', 'mist_belt', 'wilderness', 'outdoor', 16, 12, '霧心', 'The Heart of the Fog',
  '殘霧最濃的地方。羅盤在這裡打轉，懷錶的指針會倒著走。地上有很多腳印，全都只朝裡走。', ['forest', 'aether', 'dungeon'], hidden=True)

# ── Deep Ruins ──
L('location.ruins.stacks_stair', 'deep_ruins', 'room', 'indoor', 30, 20, '書庫下的石階', 'The Stair Below the Stacks',
  '禁書庫最裡面那排書架後面，有一道不在任何平面圖上的石階。牆是濕的，往下吹的風卻是暖的。', ['dungeon'], hidden=True,
  links=[('location.campus.forbidden_stacks', 6), ('location.ruins.bell_hall', 15)])
L('location.ruins.drain_gate', 'deep_ruins', 'room', 'indoor', 80, 24, '碼頭排水道', 'The Harbour Drains',
  '舊碼頭的排水道比城市還老。提燈照到的磚牆上，每隔一段就刻著一口鐘。', ['dungeon'], hidden=True,
  links=[('location.port.warehouse_row', 10), ('location.ruins.bell_hall', 25)])
L('location.ruins.bell_hall', 'deep_ruins', 'room', 'indoor', 54, 50, '鐘之廳', 'The Hall of Bells',
  '挑高的地下大廳，穹頂上懸著幾十口生鏽的鐘，沒有一口有鐘舌。你走進來的時候，其中一口輕輕晃了一下。', ['dungeon', 'aether'], hidden=True,
  links=[('location.ruins.sunken_nave', 20)])
L('location.ruins.sunken_nave', 'deep_ruins', 'room', 'indoor', 50, 86, '沉堂', 'The Sunken Nave',
  '一座倒過來建造的教堂：祭壇在天花板上，長椅一路向下沒入黑水。水面偶爾冒起一個氣泡，像有人在底下嘆氣。', ['dungeon', 'aether'], hidden=True)

# ── Rift Sea ──
L('location.sea.reef', 'rift_sea', 'wilderness', 'outdoor', 40, 40, '裂隙礁群', 'The Rift Reefs',
  '海面下的礁石會發光，顏色每隔一陣就變一次。船長說最好的魚都在這裡，最壞的東西也是。', ['fishing', 'water_source', 'aether'],
  links=[('location.sea.wreck', 30, 'boat', 0)])
L('location.sea.wreck', 'rift_sea', 'wilderness', 'outdoor', 70, 70, '沉船灣', 'Wreck Bay',
  '一艘交匯潮汐那年沉沒的貨船，船頭仍露在水面上。海鷗不肯停在上面。', ['fishing', 'dungeon'], hidden=True)

# ── walking routes between districts (long; transit is faster) ──
LOC['location.uni.station']['connections'].append({'to': 'location.port.warehouse_row', 'minutes': 70})
LOC['location.central.station']['connections'].append({'to': 'location.rust.alley', 'minutes': 50})
LOC['location.lake.road']['connections'].append({'to': 'location.uni.mistlamp_street', 'minutes': 150})

# ── travel activities ──
P.add('world_preset', {'id': 'world_preset.seamist_first_term', 'name_key': s('world_preset.seamist_first_term.name', '第一年・米迦勒學期', 'First year, Michaelmas term'),
                       'calendar': 'calendar.confluence', 'start_minute': 7 * 60 + 40, 'start_location': 'location.uni.station'})

P.emit()
