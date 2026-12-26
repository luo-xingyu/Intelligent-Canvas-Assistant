import json
import pytest
import profile_store as store


def test_import_restore_and_legacy_queue(tmp_path):
    db = tmp_path / "zhike.db"
    legacy = tmp_path / "state.json"
    state = dict(items={"a": {"parts": ["中文"]}}, todos={}, pending={}, news=[], extra={"x": 1})
    raw = json.dumps(state)
    legacy.write_text(raw)
    assert store.load(db, {}) == state
    state["items"].clear()
    state["todos"]["a"] = {"time": "12:00"}
    store.write(db, state)
    assert store.load(db, {}) == state
    assert legacy.read_text() == raw
    (tmp_path / "pending-transfers.json").write_text('[{"id":"a"}]')
    assert store.transfer_state(db, "pending-transfers", []) == [{"id":"a"}]
    store.save_transfers(db, "pending-transfers", [])
    assert not store.transfer_state(db, "pending-transfers", [])
    assert "items" not in store.read(db, dashboard=True)


def test_invalid_legacy_never_creates_empty_database(tmp_path):
    db = tmp_path / "zhike.db"
    legacy = tmp_path / "state.json"
    legacy.write_text("{")
    with pytest.raises(ValueError):
        store.load(db, {})
    assert not db.exists() and legacy.read_text() == "{"
