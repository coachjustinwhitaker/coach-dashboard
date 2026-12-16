# Update library activities in starter-activities.json and print the SQL that does the same to the test database
# (the master library, then every club copy nobody has edited, then their hashes).
# Usage: python3 tools/library_update.py changes.json > update.sql
#   changes.json: {"slug": {"field": value, ...}, ...}   Use "retired": true to retire one.
import json, sys
INT = {'players_min', 'players_max', 'minutes', 'width_yd', 'length_yd', 'full_goals', 'small_goals'}
BOOL = {'keeper', 'tags_checked', 'skills_checked'}
ARR = {'levels', 'ages', 'skills', 'zones', 'thirds'}
q = lambda v: "E'" + str(v).replace('\\', '\\\\').replace("'", "''").replace('\n', '\\n') + "'"   # plain values, newlines escaped
qj = lambda v: "'" + str(v).replace("'", "''") + "'"     # JSON text: its own escapes stay as written

changes = json.load(open(sys.argv[1]))
path = 'starter-activities.json'
rows = json.load(open(path))
by = {r['slug']: r for r in rows}
sql = []
for slug, f in changes.items():
    if slug not in by: sys.exit('no such slug: ' + slug)
    if f.get('retired'):
        rows.remove(by[slug])
        sql += [f"update library_master set retired = true, version = version + 1, updated_at = now() where slug = {q(slug)};",
                f"update activities set retired_at = now() where slug = {q(slug)} and retired_at is null;"]
        continue
    by[slug].update(f)
    sets = []
    for k, v in f.items():
        if v is None: sets.append(f"{k} = null")
        elif k in INT: sets.append(f"{k} = {int(v)}")
        elif k in BOOL: sets.append(f"{k} = {'true' if v else 'false'}")
        elif k in ARR: sets.append(f"{k} = array[{', '.join(q(x) for x in v)}]::text[]")
        else: sets.append(f"{k} = {q(v)}")
    sql += [f"update library_master set content = content || {qj(json.dumps(f, ensure_ascii=False))}::jsonb, version = version + 1, updated_at = now() where slug = {q(slug)};",
            f"update activities a set {', '.join(sets)}, master_version = (select version from library_master where slug = {q(slug)}) "
            f"where a.slug = {q(slug)} and a.master_hash = md5(private.activity_content(a)::text);",
            f"update activities a set master_hash = md5(private.activity_content(a)::text) where a.slug = {q(slug)} "
            f"and a.master_version = (select version from library_master where slug = {q(slug)});"]
open(path, 'w').write(json.dumps(rows, ensure_ascii=False) + '\n')
print('\n'.join(sql))
