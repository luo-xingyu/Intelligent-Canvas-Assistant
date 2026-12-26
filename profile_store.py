"""Account-local, transactional storage. Keep the v4 snapshot untouched for rollback."""
from contextlib import closing
import json
import sqlite3


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def read(db, dashboard=False):
    with closing(sqlite3.connect(db)) as con:
        con.execute("BEGIN")
        if con.execute("PRAGMA user_version").fetchone()[0] != 1:
            raise ValueError("无法读取此版本的课程数据库，请检查版本或恢复备份")
        sql = "SELECT name, body FROM fields"
        if dashboard:
            sql += " WHERE name IN ('skills','jobs','desktop','desktopError','snooze','nextSync','notices','todos')"
        state = {k: json.loads(v) for k, v in con.execute(sql)}
        if not dashboard:
            state["items"] = {k: json.loads(v) for k, v in con.execute(
                "SELECT id, body FROM resources ORDER BY position")}
        return state


def write(db, state):
    fields = [(k, encode(v)) for k, v in state.items() if k != "items"]
    items = [(k, i, encode(v)) for i, (k, v) in enumerate(state["items"].items())]
    with closing(sqlite3.connect(db)) as con, con:
        con.execute("PRAGMA journal_mode=WAL")
        con.execute("BEGIN IMMEDIATE")
        version = con.execute("PRAGMA user_version").fetchone()[0]
        if version == 0:
            con.execute("CREATE TABLE fields(name TEXT PRIMARY KEY,body TEXT NOT NULL)")
            con.execute("CREATE TABLE resources(id TEXT PRIMARY KEY,position INTEGER,body TEXT NOT NULL)")
            con.execute("PRAGMA user_version=1")
        elif version != 1:
            raise ValueError("数据库版本不兼容，已停止写入")
        for table, key, records in (("fields","name",fields), ("resources","id",items)):
            old = {r[0] for r in con.execute(f"SELECT {key} FROM {table}")}
            con.executemany(f"DELETE FROM {table} WHERE {key}=?",
                            [(k,) for k in old.difference(r[0] for r in records)])
        con.executemany("""INSERT INTO fields VALUES (?,?) ON CONFLICT(name)
            DO UPDATE SET body=excluded.body WHERE fields.body!=excluded.body""", fields)
        con.executemany("""INSERT INTO resources VALUES (?,?,?) ON CONFLICT(id)
            DO UPDATE SET position=excluded.position,body=excluded.body
            WHERE resources.position!=excluded.position OR resources.body!=excluded.body""", items)


def load(db, default):
    if db.exists():
        return read(db)
    legacy = db.with_name("state.json")
    if not legacy.exists():
        return default
    state = json.loads(legacy.read_text("utf8"))
    if not all(k in state for k in ("items","todos","pending","news")):
        raise ValueError("课程备份不完整，已保留原文件")
    import tempfile
    with tempfile.TemporaryDirectory(dir=db.parent) as folder:
        candidate = type(db)(folder) / db.name
        write(candidate, state)
        if read(candidate) != state:
            raise ValueError("数据库迁移校验失败，已保留原文件")
        candidate.rename(db)
    return state


def transfer_state(db, name, default):
    """Import a v4 queue only once; an empty queue is an explicit durable value."""
    with closing(sqlite3.connect(db)) as con, con:
        con.execute("CREATE TABLE IF NOT EXISTS transfer_state(name TEXT PRIMARY KEY, body TEXT NOT NULL)")
        row = con.execute("SELECT body FROM transfer_state WHERE name=?", (name,)).fetchone()
        if row:
            return json.loads(row[0])
        path = db.with_name(name + ".json")
        value = json.loads(path.read_text("utf8")) if path.exists() else default
        con.execute("INSERT OR IGNORE INTO transfer_state VALUES (?,?)", (name, encode(value)))
        return value


def save_transfers(db, name, value):
    with closing(sqlite3.connect(db)) as con, con:
        con.execute("CREATE TABLE IF NOT EXISTS transfer_state(name TEXT PRIMARY KEY, body TEXT NOT NULL)")
        con.execute("INSERT OR REPLACE INTO transfer_state VALUES (?,?)", (name, encode(value)))
