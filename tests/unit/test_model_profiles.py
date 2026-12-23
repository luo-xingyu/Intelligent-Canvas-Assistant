from dotenv import dotenv_values

import connections as c


def test_switch_saved_model_profiles_without_reusing_another_key(tmp_path, monkeypatch):
    monkeypatch.setattr(c, "ENV", tmp_path / ".env")
    for k, v in dict(
        AI_PROFILES="",
        AI_ACTIVE_PROFILE="",
        AI_PROVIDER="api",
        API_KEY="legacy-key",
        API_KEY_VAULT="",
        CANVAS_TOKEN="",
        API_BASE_URL="https://a.test/v1",
        MODEL="original",
        OLLAMA_URL=c.DEFAULTS["OLLAMA_URL"],
    ).items():
        monkeypatch.setenv(k, v)

    def action(op, **args):
        return c.manage_model_profiles(dict(section="ai", op=op, **args))

    assert c.public()["activeModelProfile"] == "legacy"
    action("profile", AI_PROVIDER="ollama", MODEL="qwen:test", name="本机")
    ollama = c.public()["activeModelProfile"]
    assert c.model_settings()["API_KEY"] == ""
    action(
        "profile", AI_PROVIDER="api", MODEL="remote", API_BASE_URL="https://b.test/v1"
    )
    unkeyed = c.public()["activeModelProfile"]
    assert c.model_settings()["API_KEY"] == ""
    assert len(c.public()["modelProfiles"]) == 3
    assert "legacy-key" not in str(c.public())
    action("switch", id="legacy")
    assert c.model_settings()["API_KEY"] == "legacy-key"
    action("switch", id=ollama)
    assert c.model_settings()["MODEL"] == "qwen:test"
    action("delete", id=unkeyed)
    assert c.public()["activeModelProfile"] == ollama
    saved = dotenv_values(c.ENV)
    assert saved["AI_ACTIVE_PROFILE"] == ollama
    monkeypatch.setenv("AI_PROFILES", saved["AI_PROFILES"])
    assert len(c.public()["modelProfiles"]) == 2
    action("delete", id=ollama)
    assert c.model_label() == "本地规则"
    assert [p["id"] for p in c.public()["modelProfiles"]] == ["legacy"]


def test_codex_default_and_provider_isolation(tmp_path, monkeypatch):
    import pytest
    monkeypatch.setattr(c, "ENV", tmp_path / ".env")
    for key, value in dict(AI_PROFILES="", AI_ACTIVE_PROFILE="", AI_PROVIDER="api",
                           MODEL="qwen", API_KEY="original", API_KEY_VAULT="",
                           CODEX_EFFORT="", OLLAMA_URL=c.DEFAULTS["OLLAMA_URL"],
                           API_BASE_URL=c.DEFAULTS["API_BASE_URL"]).items():
        monkeypatch.setenv(key, value)
    params = dict(section="ai", op="profile", AI_PROVIDER="codex")
    with pytest.raises(ValueError, match="新增配置"):
        c.manage_model_profiles(dict(params, id="legacy"))
    c.manage_model_profiles(params)
    assert c.model_label() == "Codex 默认模型" and not c.model_settings()["API_KEY"]
    key = c.public()["activeModelProfile"]
    c.manage_model_profiles(dict(params, id=key, MODEL="explicit", CODEX_EFFORT="low"))
    assert c.model_settings()["CODEX_EFFORT"] == "low"
    c.manage_model_profiles(dict(op="switch", id="legacy"))
    assert c.model_settings()["API_KEY"] == "original" and not c.model_settings()["CODEX_EFFORT"]
    c.manage_model_profiles(dict(op="switch", id=key))
    assert c.model_settings()["CODEX_EFFORT"] == "low"
    assert not c.model_settings()["API_KEY"]
