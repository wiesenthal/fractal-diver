"""Bundle the game for direct file use and for the Mac and iPhone apps."""
from pathlib import Path
import sys

dist = Path(__file__).parent / 'public'
html = (dist / 'index.html').read_text()
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>'+ (dist / 'style.css').read_text()+'</style>')
for name in ['vehicles.js', 'rocket.js', 'cursor.js', 'mandelbrot.js', 'splash.js', 'extras.js', 'leaderboard.js', 'music.js', 'replay.js', 'explore.js', 'vr.js', 'game.js']:
    js = (dist / name).read_text()
    assert '</script>' not in js
    html = html.replace(f'<script src="{name}"></script>', '<script>\n'+js+'</script>')
assert '<script src' not in html and 'rel="stylesheet"' not in html
Path(sys.argv[1]).write_text(html)
