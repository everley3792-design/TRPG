"""Regenerate the world content from these sources: python3 content-src/world/build.py"""
import os, runpy, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
for name in ['city', 'people', 'life', 'character', 'magic', 'story']:
    path = os.path.join(HERE, f'{name}.py')
    if os.path.exists(path):
        runpy.run_path(path, run_name='__main__')
        print('built', name)
