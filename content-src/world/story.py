"""Story flags and chronicle lines used by the scenes (content-src/scenes)."""
from common import Pack

P = Pack('story', 'flags')
s = P.s
P.add('flag', {'id': 'STORY_MAJOR', 'owner': 'story', 'type': 'enum', 'default': 'none',
               'values': ['none', 'undeclared', 'evocation', 'soul', 'alchemy', 'illusion', 'divination', 'artifice', 'beasts']})
for key, zh, en in [
    ('chronicle.fy.thirteenth_bell', '開學典禮上，鐘響了十三下。霧從地底冒出來，有一個新生在霧裡不見了。學校說是管線測試。', 'At the opening ceremony the bell rang thirteen times. Fog rose from beneath the square and a first-year vanished in it. The university called it a pipe test.'),
    ('chronicle.fy.zipper', '你在霧裡抓住了阿杰的袖子，又被什麼東西搶走了。你手裡只剩一截冰冷的拉鍊頭。', 'In the fog you caught Jay\'s sleeve, and something took it back. All you kept was a cold zip pull.'),
    ('chronicle.main.shadow', '你看見阿杰的影子拿起了一根像鐘舌的東西。只有一秒。', 'For one second you saw Jay\'s shadow lift something like a bell\'s tongue.'),
    ('chronicle.main.charlotte_knows', '夏洛特也知道事情不對勁。她說她在查。', 'Charlotte knows something is wrong too. She says she is looking into it.'),
    ('chronicle.main.bell_keepers', '艾琳娜說，瓦倫丁家是守鐘人——確保沉鐘不會響的人。', 'Elena says the Valentines were bell-keepers: the ones who made sure the drowned bell never rang.'),
    ('chronicle.main.chapter_one', '第一章結束。鐘塔每天快兩分鐘，因為它在等。', 'End of chapter one. The clock tower runs two minutes fast, because it is waiting.'),
]:
    s(key, zh, en)
P.emit()
