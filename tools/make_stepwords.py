#!/usr/bin/env python3
"""Lists the words written on the app's own buttons and links, for error reports (report.js).
A report only repeats a button's words if they're on this list, so a player's name on a button can never get in.
Run after adding or renaming buttons: python3 tools/make_stepwords.py   (tests/report.py checks it's current)"""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
SKIP = {'report.js', 'stepwords.js', 'sw.js', 'config.js', 'idpdata.js'}
# Possible answers about a player, a practice or a game. Which one a coach tapped is theirs.
ANSWERS = {'Yes', 'No', 'Partly', 'In', 'Out', 'Maybe', 'Fine', 'Limited', 'Win', 'Loss', 'Draw', 'Not seen', 'Not seen enough yet', 'Not this week', 'Concern', 'Looks good', 'Not yet', 'Sometimes', 'Usually', 'Emerging', 'Developing', 'Proficient', 'Advanced'}
STR = re.compile(r"'((?:[^'\\\n]|\\.)*)'")

def close(s, i):
    """The index just past the bracket that closes the one at i, minding strings."""
    depth = 0
    while i < len(s):
        c = s[i]
        if c in '\'"`':
            j = i + 1
            while j < len(s) and s[j] != c: j += 2 if s[j] == '\\' else 1
            i = j
        elif c in '([{': depth += 1
        elif c in ')]}':
            depth -= 1
            if not depth: return i + 1
        i += 1
    return len(s)

def words():
    out = set()
    for f in sorted(ROOT.glob('*.js')):
        if f.name in SKIP: continue
        s = f.read_text()
        for m in re.finditer(r"\bh\('(?:button|summary|a)', *", s):
            end = close(s, m.start() + 1)
            after = close(s, m.end()) if s[m.end()] == '{' else m.end()
            props = s[m.end():after]
            found = STR.findall(s[after:end]) + re.findall(r"'aria-label': '((?:[^'\\]|\\.)*)'", props)
            out |= {w.replace("\\'", "'").strip() for w in found}
        out |= {w.strip() for w in re.findall(r"\b(?:linkTo|backTo)\('((?:[^'\\]|\\.)*)'", s)}
    app = (ROOT / 'app.js').read_text() # the menu
    out |= set(re.findall(r"tab: '([^']+)'", app)) | set(re.findall(r"\b\w+: \['([^']+)', (?:\(\) =>|\w+)", app)) | {'Practice', 'Activities', 'Schedule', 'Run it', 'Reflect'}
    keep = lambda w: 1 < len(w) <= 60 and re.match(r"[A-Z+‹–]", w) and w not in ANSWERS
    return sorted(w for w in out if keep(w))

def text():
    return ("'use strict';\n// Made by tools/make_stepwords.py: the words on the app's own buttons. Don't edit by hand.\nconst STEP_WORDS = new Set([\n"
        + ''.join('  ' + '"' + w.replace('\\', '\\\\').replace('"', '\\"') + '",\n' for w in words()) + ']);\n')

if __name__ == '__main__':
    if '--check' in sys.argv: sys.exit(0 if (ROOT / 'stepwords.js').read_text() == text() else 1)
    (ROOT / 'stepwords.js').write_text(text()); print(len(words()), 'words')
