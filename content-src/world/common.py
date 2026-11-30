"""Shared helpers for the world generators (content-src/world/*.py).

Each generator builds definitions and strings, then `emit()` writes
content/core/<dir>/<name>.json plus that file's strings into a per-file string
table (content/core/<dir>/<name>.strings.<locale>.json). Chinese is the source;
English is optional — where it is missing the zh text is used and the key is
listed in docs/TRANSLATION_TODO.md by `npm run scenes`.

Run every generator with:  python3 content-src/world/build.py
"""
import json
import os

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))


class Pack:
    def __init__(self, directory: str, name: str):
        self.directory, self.name = directory, name
        self.defs: dict[str, list] = {}
        self.zh: dict[str, str] = {}
        self.en: dict[str, str] = {}

    def s(self, key: str, zh: str, en: str | None = None) -> str:
        """Register a string; returns the key."""
        zh = zh.strip()
        assert zh, key
        if key in self.zh and self.zh[key] != zh:
            raise ValueError(f'string {key} defined twice')
        self.zh[key] = zh
        if en:
            self.en[key] = en.strip()
        return key

    def add(self, type_: str, d: dict) -> dict:
        self.defs.setdefault(type_, []).append(d)
        return d

    def emit(self) -> None:
        out = os.path.join(ROOT, 'content', 'core', self.directory)
        os.makedirs(out, exist_ok=True)
        for type_, defs in self.defs.items():
            path = os.path.join(out, f'{self.name}.{type_}.json' if len(self.defs) > 1 else f'{self.name}.json')
            write(path, {'type': type_, 'definitions': defs})
        for loc, table in (('zh-Hant', self.zh), ('en', {k: self.en.get(k, v) for k, v in self.zh.items()})):
            write(os.path.join(out, f'{self.name}.strings.{loc}.json'),
                  {'type': 'strings', 'definitions': [{'id': f'strings.{self.directory}.{self.name}.{loc.lower().replace("-", "_")}', 'locale': loc, 'strings': table}]})
        todo = sorted(k for k in self.zh if k not in self.en)
        write(os.path.join(ROOT, 'content-src', 'world', '.todo', f'{self.directory}.{self.name}.json'), todo)


def write(path: str, data) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')
