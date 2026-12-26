import pytest
import runtime_manager as runtime
import retrieval


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setattr(runtime, "jobs", {})


@pytest.mark.parametrize(
    "payload",
    [
        {"op": "install", "key": "browser"},
        {"op": "install", "key": "ocr", "confirm": True},
        {"op": "system", "key": "codex", "confirm": True},
        {"op": "enable", "key": "browser"},
        {"op": "install", "key": "other", "confirm": True},
    ],
)
def test_refuse_unapproved_actions(payload):
    with pytest.raises(ValueError):
        runtime.handle(payload)


def test_duplicate_install_is_single_job(monkeypatch):
    starts = []
    monkeypatch.setattr(
        runtime.threading.Thread, "start", lambda thread: starts.append(thread)
    )
    for _ in range(2):
        result = runtime.handle(dict(op="install", key="browser", confirm=True))
        assert result["jobs"]["browser"]["state"] == "busy"
    assert len(starts) == 1


def test_network_error_and_retry(monkeypatch):
    def failed(progress):
        raise ValueError("下载失败")

    monkeypatch.setattr(runtime, "install_browser", failed)
    runtime.work("browser", "install")
    assert runtime.jobs["browser"]["state"] == "error"
    monkeypatch.setattr(runtime, "install_browser", lambda progress: "OK")
    runtime.work("browser", "install")
    assert runtime.jobs["browser"]["state"] == "ready"


def test_switch_reuses_model(tmp_path, monkeypatch):
    monkeypatch.setattr(retrieval, "rank_dir", tmp_path)
    monkeypatch.setattr(retrieval, "validate_model", lambda *a: None)
    for name in ("tokenizer.json", "model_int8.onnx"):
        (tmp_path / name).touch()
    for op in ("enable", "disable"):
        runtime.work("rerank", op)
        assert retrieval.enabled("rerank") == (op == "enable")
        assert (tmp_path / "model_int8.onnx").exists()


def test_local_vector_index_reuses_embeddings(tmp_path, monkeypatch):
    def missing(*a):
        raise ModuleNotFoundError(name="chromadb")

    calls = []

    def vector(text):
        calls.append(text)
        return [0, 1] if text == "other" else [1, 0]

    monkeypatch.setattr(retrieval, "collection", missing)
    monkeypatch.setattr(retrieval, "vector", vector)
    for _ in range(2):
        assert retrieval.dense(tmp_path, ["a", "b"], ["match", "other"], "query") == [0]
    assert calls.count("match") == 1


def test_report_contains_only_component_states(monkeypatch):
    monkeypatch.setenv("CANVAS_TOKEN", "not-for-report")
    runtime.jobs["browser"] = dict(state="error", text="/private/path")
    report = runtime.handle({"op":"diagnostics"})
    assert report["components"]["browser"] == "error"
    assert "not-for-report" not in str(report) and "/private/path" not in str(report)
