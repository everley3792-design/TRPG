"""Story flags and chronicle lines used by the scenes (content-src/scenes)."""
from common import Pack

P = Pack('story', 'flags')
s = P.s
P.add('flag', {'id': 'STORY_MAJOR', 'owner': 'story', 'type': 'enum', 'default': 'none',
               'values': ['none', 'undeclared', 'evocation', 'soul', 'alchemy', 'illusion', 'divination', 'artifice', 'beasts']})
for key, zh, en in [
    ('chronicle.fy.thirteenth_bell', '入學典禮上，鐘響了十三下。霧從石板底下升起，一個新生在霧裡不見了。學院說，那是以太管線的例行檢修。', 'At matriculation the bell struck thirteen. Fog rose from under the flagstones and a fresher vanished into it. The college called it routine maintenance of the aether mains.'),
    ('chronicle.fy.zipper', '你在霧裡抓住了傑斯珀的袖子，又被什麼東西奪了回去。你手裡只剩一顆冰冷的鈕扣。', 'In the fog you caught Jasper\'s sleeve, and something took it back. All you kept was a cold button.'),
    ('chronicle.main.shadow', '有那麼一秒，你看見傑斯珀的影子舉起了一樣東西，形狀像一根鐘舌。', 'For one second you saw Jasper\'s shadow lift something shaped like the tongue of a bell.'),
    ('chronicle.main.charlotte_knows', '夏洛特也知道事情不對。她說她在查。', 'Charlotte knows something is wrong too. She says she is looking into it.'),
    ('chronicle.main.bell_keepers', '艾琳娜說，瓦倫丁家世代是守鐘人——負責讓沉鐘永遠不響的人。', 'Elena says the Valentines were bell-keepers: the ones who made sure the drowned bell never rang.'),
    ('chronicle.main.chapter_one', '第一章終。鐘塔每天快兩分鐘，因為它在等。', 'End of chapter one. The clock tower runs two minutes fast, because it is waiting.'),
]:
    s(key, zh, en)
P.emit()
