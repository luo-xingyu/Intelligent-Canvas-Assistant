import json

import pytest

import codex_bridge
import connections
import guidance
import intelligence


@pytest.mark.parametrize("provider", ["api", "ollama", "codex"])
def test_one_model_for_extraction_and_answer(monkeypatch, provider):
    monkeypatch.setenv("AI_PROVIDER", provider)
    monkeypatch.setenv("MODEL", "fixture-model")
    monkeypatch.setenv("API_KEY", "fixture-api-key" if provider == "api" else "")
    monkeypatch.setenv("API_BASE_URL", "https://model.test/v1")
    monkeypatch.setenv("OLLAMA_URL", "http://127.0.0.1:11434")
    calls = []

    class Response:
        status_code = 200

        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": '{"action":"test"}'}}]}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def iter_lines(self, **kwargs):
            yield b'data: {"choices":[{"delta":{"content":"answer"}}]}'
            yield b"data: [DONE]"

    def http(url, *, headers, **kwargs):
        assert url == (
            "https://model.test/v1/chat/completions"
            if provider == "api"
            else "http://127.0.0.1:11434/v1/chat/completions"
        )
        assert bool(headers) == (provider == "api")
        calls.append(kwargs["json"]["model"])
        return Response()

    def cli(d, *, model_name, messages, timeout):
        calls.append(model_name)
        assert d["consent"] and not d.get("courses")
        structured = "JSON 对象" in messages[0]["content"]
        yield {"delta": json.dumps({"action": "test"}) if structured else "answer"}

    monkeypatch.setattr(intelligence.requests, "post", http)
    monkeypatch.setattr(
        intelligence.requests.Session, "post", lambda self, *a, **kw: http(*a, **kw)
    )
    monkeypatch.setattr(codex_bridge, "stream", cli)
    assert intelligence.extract(
        dict(kind="n", name="n", body="body", posted=""), {}
    ) == {"action": "test"}
    assert (
        "".join(
            guidance.stream_answer("question", [{"location": "p1", "text": "data"}])
        )
        == "answer"
    )
    assert calls == ["fixture-model", "fixture-model"]


def test_non_api_settings_preserve_api_credentials(tmp_path, monkeypatch):
    monkeypatch.setattr(connections, "ENV", tmp_path / ".env")
    for k, v in dict(AI_PROVIDER="api", API_KEY="existing", MODEL="previous").items():
        monkeypatch.setenv(k, v)
    config = connections.candidate(
        dict(section="ai", AI_PROVIDER="ollama", MODEL="local:tag")
    )
    assert "API_KEY" not in config
    assert not connections.public().get("API_KEY")
    with pytest.raises(ValueError, match="Ollama"):
        connections.candidate(
            dict(
                section="ai",
                AI_PROVIDER="ollama",
                MODEL="local",
                OLLAMA_URL="http://example.test",
            )
        )


def test_http_stop_before_retry(monkeypatch):
    import ai_gateway
    key = "cancel-before-retry"
    token = codex_bridge.request_key.set(key)
    calls = []
    class Busy:
        status_code = 503
        headers = {}
    def post(*args, **kwargs):
        calls.append(1)
        codex_bridge.cancel(key)
        return Busy()
    monkeypatch.setattr(ai_gateway, "model_request", post)
    try:
        with pytest.raises(ValueError, match="已停止"):
            ai_gateway.http_response({}, {}, 10)
        assert len(calls) == 1
    finally:
        codex_bridge.request_key.reset(token)
        codex_bridge.cancelled.pop(key, None)
