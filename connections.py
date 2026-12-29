"""Local desktop connection settings. Never return stored credentials to a view."""

import base64
import json
import logging
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from urllib.parse import urlsplit
from uuid import uuid4

import requests
from dotenv import set_key

ENV = Path(".env")
_model_lock = Lock()


def model_settings():
    with _model_lock:
        return {
            k: os.getenv(k, DEFAULTS.get(k, ""))
            for k in ("AI_PROVIDER", "API_BASE_URL", "API_KEY", "OLLAMA_URL", "MODEL", "CODEX_EFFORT")
        }


def model_label():
    v = model_settings()
    provider = v["AI_PROVIDER"]
    if provider == "api" and not v["API_KEY"]:
        return "本地规则"
    return "Codex 默认模型" if provider=="codex" and v["MODEL"]=="default" else v["MODEL"]


DEFAULTS = {
    "AI_PROVIDER": "api",
    "OLLAMA_URL": "http://127.0.0.1:11434",
    "CANVAS_URL": "https://oc.sjtu.edu.cn",
    "API_BASE_URL": "https://models.sjtu.edu.cn/api/v1",
    "MODEL": "deepseek-chat",
    "MODE": "demo",
}


def public():
    accounts, active = canvas_accounts()
    profiles, active_model = model_profiles()
    return dict(
        **{k: os.getenv(k, v) for k, v in DEFAULTS.items()},
        vaultAvailable=native_vault() is not None,
        protectedCanvas=bool(os.getenv("CANVAS_TOKEN_VAULT")),
        protectedAI=bool(os.getenv("API_KEY_VAULT")),
        hasToken=bool(os.getenv("CANVAS_TOKEN")),
        hasKey=bool(os.getenv("API_KEY")),
        canvasAccounts=[{k: row[k] for k in ("id", "name", "url")} for row in accounts],
        activeCanvasAccount=active if os.getenv("MODE") == "live" else "",
        taskRoutes=task_routes(),
        modelProfiles=[
            dict(
                id=p["id"],
                name=p["name"],
                **{
                    k: p["config"][k]
                    for k in ("AI_PROVIDER", "MODEL", "API_BASE_URL", "OLLAMA_URL")
                },
                CODEX_EFFORT=p["config"].get("CODEX_EFFORT",""),
                hasKey=bool(p["key"] or p["ref"]),
                protected=bool(p["ref"]),
            )
            for p in profiles
        ],
        activeModelProfile=active_model,
    )


def model_profiles():
    stored = os.getenv("AI_PROFILES", "")
    if stored:
        return json.loads(base64.b64decode(stored)), os.getenv("AI_ACTIVE_PROFILE", "")
    config = model_settings()
    key = config.pop("API_KEY")
    ref = os.getenv("API_KEY_VAULT", "")
    if config["AI_PROVIDER"] == "api" and not (key or ref):
        return [], ""
    return [
        dict(
            id="legacy",
            name=config["MODEL"],
            config=config,
            key="" if ref else key,
            ref=ref,
        )
    ], "legacy"


def encode_model_profiles(rows):
    # Keep dotenv quoting from interpreting escapes inside JSON strings.
    return base64.b64encode(json.dumps(rows).encode()).decode("ascii")


def profile_key(profile):
    if not profile["ref"]:
        return profile["key"]
    try:
        key = native_vault().get_password("ZhiKe", profile["ref"])
    except Exception:
        key = None
    if not key:
        raise ValueError("无法读取此配置的API Key，请解锁系统凭据库或输入新密钥")
    return key


def activate_model(profiles, profile, key=""):
    config = (
        profile["config"]
        if profile
        else dict(
            AI_PROVIDER="api",
            MODEL=DEFAULTS["MODEL"],
            API_BASE_URL=DEFAULTS["API_BASE_URL"],
            OLLAMA_URL=DEFAULTS["OLLAMA_URL"],
        )
    )
    ref = profile["ref"] if profile else ""
    save(
        {
            "CODEX_EFFORT": "",
            **config,
            "API_KEY_VAULT": ref,
            "API_KEY": "" if ref else key,
            "AI_PROFILES": encode_model_profiles(profiles),
            "AI_ACTIVE_PROFILE": profile["id"] if profile else "",
        },
        runtime={"API_KEY": key},
    )


def prepare_model_profile(d, selected):
    provider = d.get("AI_PROVIDER", "api")
    fields = dict(d)
    if (
        provider == "api"
        and selected
        and not fields.get("API_KEY")
        and not fields.get("clear")
    ):
        old = selected["config"]
        if (
            old["AI_PROVIDER"] == "api"
            and fields.get("API_BASE_URL", "").strip().rstrip("/")
            == old["API_BASE_URL"]
        ):
            fields["API_KEY"] = profile_key(selected)
        elif selected["key"] or selected["ref"]:
            raise ValueError("更换服务地址时请重新输入API Key")
    values = candidate(fields, inherit_secret=False)
    key = values.pop("API_KEY", "")
    config = {
        k: values.get(k, DEFAULTS[k])
        for k in ("AI_PROVIDER", "MODEL", "API_BASE_URL", "OLLAMA_URL")
    }
    config["CODEX_EFFORT"] = values.get("CODEX_EFFORT","")
    return config, key


def manage_model_profiles(d):
    rows, active = model_profiles()
    op = d.get("op")
    selected = next((row for row in rows if row["id"] == d.get("id")), None)
    if d.get("id") and not selected:
        raise ValueError("找不到该模型配置，请刷新列表")
    if op == "local":
        activate_model(rows, None)
    elif op == "switch" and selected:
        activate_model(rows, selected, profile_key(selected))
    elif op == "delete" and selected:
        if selected["id"] in task_routes().values():
            raise ValueError("请先在「按任务选择模型」中解除此模型的关联")
        remaining = [row for row in rows if row != selected]
        if active == selected["id"]:
            activate_model(remaining, None)
        else:
            save(
                {
                    "AI_PROFILES": encode_model_profiles(remaining),
                    "AI_ACTIVE_PROFILE": active,
                }
            )
        forget_account_secret(selected["ref"])
    elif op == "profile":
        if selected and selected["config"]["AI_PROVIDER"] != d.get("AI_PROVIDER","api"):
            raise ValueError("切换接入方式请新增配置，原配置不会被覆盖")
        config, key = prepare_model_profile(d, selected)
        if d.get("test"):
            return probe({**config, "API_KEY": key})
        name = d.get("name", "").strip() or ("Codex 默认模型" if config["AI_PROVIDER"]=="codex" and config["MODEL"]=="default" else config["MODEL"])
        if len(name) > 120 or any(ord(c) < 32 for c in name) or "${" in name:
            raise ValueError("配置名称无效")
        ref = ""
        if key and (
            d.get("protected")
            or (selected and selected["ref"] and not d.get("API_KEY"))
        ):
            ref = uuid4().hex
            try:
                vault = native_vault()
                vault.set_password("ZhiKe", ref, key)
                if vault.get_password("ZhiKe", ref) != key:
                    raise ValueError()
            except Exception:
                forget_account_secret(ref)
                raise ValueError("无法写入系统凭据库，原设置未更改") from None
        entry = dict(
            id=selected["id"] if selected else uuid4().hex,
            name=name,
            config=config,
            key="" if ref else key,
            ref=ref,
        )
        try:
            activate_model(
                [entry if row == selected else row for row in rows]
                if selected
                else rows + [entry],
                entry,
                key,
            )
        except Exception:
            forget_account_secret(ref)
            raise
        if selected:
            forget_account_secret(selected["ref"])
    else:
        raise ValueError("未知模型配置操作")
    return None


def canvas_accounts():
    rows = json.loads(os.getenv("CANVAS_ACCOUNTS") or "[]")
    active = os.getenv("CANVAS_ACCOUNT_ID", "")
    # Bring single-account installs forward without requiring another token.
    if not rows and not active:
        ref = os.getenv("CANVAS_TOKEN_VAULT", "")
        token = os.getenv("CANVAS_TOKEN", "")
        if ref or token:
            active = "legacy"
            rows = [
                dict(
                    id=active,
                    name="原有账号",
                    url=os.getenv("CANVAS_URL", DEFAULTS["CANVAS_URL"]).rstrip("/"),
                    token="" if ref else token,
                    ref=ref,
                )
            ]
    return rows, active


def account_token(row):
    if not row["ref"]:
        return row["token"]
    try:
        token = native_vault().get_password("ZhiKe", row["ref"])
    except Exception:
        token = None
    if not token:
        raise ValueError("无法读取账号令牌，请解锁系统凭据库或重新添加账号")
    return token


def canvas_profile(values):
    try:
        response = requests.get(
            values["CANVAS_URL"] + "/api/v1/users/self/profile",
            headers={"Authorization": "Bearer " + values["CANVAS_TOKEN"]},
            timeout=(6, 35),
            allow_redirects=False,
        )
        if response.status_code != 200:
            raise ValueError(
                f"Canvas连接失败（HTTP {response.status_code}），请检查站点和令牌"
            )
        profile = response.json()
        if isinstance(profile, dict) and profile.get("id"):
            return str(profile["id"]), str(profile.get("name") or profile["id"])
    except (requests.RequestException, UnicodeError):
        pass
    raise ValueError("无法读取Canvas账号，请检查网络和站点地址")


def save_canvas_accounts(rows, active, values):
    token = values.get("CANVAS_TOKEN", "")
    persisted = {
        **values,
        "CANVAS_ACCOUNTS": json.dumps(rows, ensure_ascii=True),
        "CANVAS_ACCOUNT_ID": active,
        "OFFLINE_PROFILE": "",
    }
    if persisted.get("CANVAS_TOKEN_VAULT"):
        persisted["CANVAS_TOKEN"] = ""
    save(persisted, runtime={"CANVAS_TOKEN": token})


def forget_account_secret(ref):
    if ref:
        try:
            native_vault().delete_password("ZhiKe", ref)
        except Exception:
            logging.warning(
                "Could not remove an unused Canvas credential from the system vault"
            )


def manage_canvas(d):
    rows, active = canvas_accounts()
    op = d.get("op")
    selected = next((row for row in rows if row["id"] == d.get("id")), None)
    demo = dict(MODE="demo", CANVAS_TOKEN="", CANVAS_TOKEN_VAULT="")
    if op == "demo":
        save_canvas_accounts(rows, "", demo)
        return True
    if op == "delete" or (not op and d.get("clear")):
        selected = selected or (
            next((row for row in rows if row["id"] == active), None) if not op else None
        )
        if not selected:
            raise ValueError("找不到该账号，请刷新列表")
        new_rows = [row for row in rows if row != selected]
        changed = selected["id"] == active
        if changed:
            save_canvas_accounts(new_rows, "", demo)
        else:
            save(
                {
                    "CANVAS_ACCOUNTS": json.dumps(new_rows, ensure_ascii=True),
                    "CANVAS_ACCOUNT_ID": active,
                }
            )
        forget_account_secret(selected["ref"])
        return changed
    if op == "switch":
        if not selected:
            raise ValueError("找不到该账号，请刷新列表")
        values = dict(
            MODE="live",
            CANVAS_URL=selected["url"],
            CANVAS_TOKEN=account_token(selected),
            CANVAS_TOKEN_VAULT=selected["ref"],
        )
        user, name = canvas_profile(values)
        if selected.get("user") and selected["user"] != user:
            raise ValueError("该令牌与保存的账号不匹配，请重新添加账号")
        selected.update(user=user, name=name)
        save_canvas_accounts(rows, selected["id"], values)
        return True
    if op not in (None, "add"):
        raise ValueError("未知账号操作")
    values = candidate(d)
    if values["MODE"] == "demo":
        save_canvas_accounts(rows, "", demo)
        return True
    user, name = canvas_profile(values)
    token, url = values["CANVAS_TOKEN"], values["CANVAS_URL"]
    existing = next(
        (row for row in rows if row["url"] == url and row.get("user") == user), None
    )
    if not existing:
        legacy = next(
            (row for row in rows if row["id"] == "legacy" and row["url"] == url), None
        )
        if legacy:
            try:
                if account_token(legacy) == token:
                    existing = legacy
            except ValueError:
                pass
    ref = ""
    if d.get("protected") or (existing and existing["ref"]):
        ref = uuid4().hex
        try:
            vault = native_vault()
            vault.set_password("ZhiKe", ref, token)
            if vault.get_password("ZhiKe", ref) != token:
                raise ValueError()
        except Exception:
            raise ValueError("无法写入系统凭据库，原设置未更改") from None
    entry = dict(
        id=existing["id"] if existing else uuid4().hex,
        name=name,
        url=url,
        user=user,
        token="" if ref else token,
        ref=ref,
    )
    try:
        save_canvas_accounts(
            [row for row in rows if row != existing] + [entry],
            entry["id"],
            {**values, "CANVAS_TOKEN_VAULT": ref},
        )
    except Exception:
        forget_account_secret(ref)
        raise
    if existing:
        forget_account_secret(existing["ref"])
    return True


def candidate(d, *, inherit_secret=True):
    canvas = d["section"] == "canvas"
    if not canvas and d["section"] != "ai":
        raise ValueError("未知设置")
    if not canvas:
        old = model_settings()
        provider = d.get("AI_PROVIDER", old["AI_PROVIDER"])
        if provider not in ("api", "ollama", "codex"):
            raise ValueError("请选择模型接入方式")
        if provider != "api":
            name = d.get("MODEL", "").strip()
            if provider == "codex":
                name = name or "default"
            if (
                not name
                or len(name) > 200
                or "${" in name
                or any(c.isspace() or ord(c) < 32 for c in name)
            ):
                raise ValueError("请填写准确的模型名")
            values = dict(AI_PROVIDER=provider, MODEL=name)
            if provider == "codex":
                effort = d.get("CODEX_EFFORT","")
                if effort not in ("","none","minimal","low","medium","high","xhigh","max","ultra","persistent"):
                    raise ValueError("请选择 Codex 支持的推理强度")
                values["CODEX_EFFORT"] = effort
            if provider == "ollama":
                url = d.get("OLLAMA_URL", old["OLLAMA_URL"]).strip().rstrip("/")
                u = urlsplit(url)
                if (
                    u.scheme not in ("http", "https")
                    or u.hostname not in ("localhost", "127.0.0.1", "::1")
                    or u.username is not None
                    or u.path
                    or u.query
                    or u.fragment
                    or "\\" in url
                    or any(c.isspace() or ord(c) < 32 for c in url)
                ):
                    raise ValueError(
                        "请填写本机 Ollama 服务地址，例如 http://127.0.0.1:11434"
                    )
                _ = u.port
                values["OLLAMA_URL"] = url
            return values
    address, secret, field = (
        ("CANVAS_URL", "CANVAS_TOKEN", "MODE")
        if canvas
        else ("API_BASE_URL", "API_KEY", "MODEL")
    )
    values = {k: d.get(k, "").strip() for k in (address, secret, field)}
    url = values[address] = values[address].rstrip("/")
    u = urlsplit(url)
    if (
        u.scheme != "https"
        or not u.hostname
        or u.username is not None
        or u.query
        or u.fragment
        or (canvas and u.path)
        or "\\" in url
        or any(c.isspace() for c in url)
    ):
        raise ValueError("请填写 HTTPS 地址，Canvas 只需填写站点根地址")
    if not values[field] or (canvas and values[field] not in ("demo", "live")):
        raise ValueError("请选择课程模式或填写模型调用名")
    if any(
        len(v) > 4096 or "${" in v or any(ord(c) < 32 for c in v)
        for v in values.values()
    ):
        raise ValueError("设置中含无效字符")
    if d.get("clear"):
        values[secret] = ""
    elif not values[secret] and inherit_secret:
        if os.getenv(secret) and url != public()[address].rstrip("/"):
            raise ValueError("更换地址时请重新输入凭据，不会将原凭据发往新地址")
        values[secret] = os.getenv(secret, "")
    if not values[secret] and (d.get("test") or (canvas and values[field] == "live")):
        raise ValueError("请填写 Canvas Token" if canvas else "请填写 API Key")
    if not canvas:
        values["AI_PROVIDER"] = "api"
    return values


def probe(v):
    canvas = "CANVAS_URL" in v
    if not canvas and v.get("AI_PROVIDER") == "codex":
        import time
        from codex_bridge import stream
        started = time.monotonic()
        nonce = uuid4().hex[:8]
        actual, reply = "", ""
        for event in stream(dict(key=uuid4().hex, q="test", consent=True, effort=v.get("CODEX_EFFORT")),
                            model_name=v["MODEL"], messages=[{"role":"user","content":"Reply only OK-"+nonce}], timeout=90):
            actual = event.get("model") or actual
            reply += event.get("delta","")
        if nonce not in reply:
            raise ValueError("Codex 有响应，但未返回本次测试的校验码，请重试")
        return f"Codex 连接成功 · {actual or v['MODEL']} · {time.monotonic()-started:.1f} 秒 · OK-{nonce}"
    if not canvas and v.get("AI_PROVIDER") == "ollama":
        from intelligence import complete_messages

        try:
            text = complete_messages(
                [{"role": "user", "content": "Reply only OK"}],
                v,
                timeout=110,
                max_tokens=8,
            )
        except requests.Timeout as exc:
            raise ValueError(
                "模型响应超时；首次加载本机模型可能较慢，请稍后重试"
            ) from exc
        except requests.RequestException as exc:
            code = exc.response.status_code if exc.response is not None else None
            raise ValueError(
                f"模型连接失败（HTTP {code}），请检查模型名称"
                if code
                else "无法连接模型服务，请检查 Ollama 是否已启动"
            ) from exc
        if not text.strip():
            raise ValueError("模型未返回正文")
        return "模型响应正常 · " + v["MODEL"]
    token = v["CANVAS_TOKEN" if canvas else "API_KEY"]
    args = dict(
        headers={"Authorization": "Bearer " + token},
        timeout=(6, 35 if canvas else 75),
        allow_redirects=False,
    )
    try:
        if canvas:
            r = requests.get(v["CANVAS_URL"] + "/api/v1/users/self/profile", **args)
        else:
            r = requests.post(
                v["API_BASE_URL"] + "/chat/completions",
                **args,
                json={
                    "model": v["MODEL"],
                    "messages": [{"role": "user", "content": "Reply OK"}],
                    "max_tokens": 32,
                },
            )
        if r.status_code != 200:
            raise ValueError(
                "连接失败（HTTP %s），请检查地址、凭据和访问权限" % r.status_code
            )
        body = r.json()
        if canvas and body.get("id"):
            return "已连接 Canvas · " + str(body.get("name") or body["id"])
        if not canvas and body["choices"][0]["message"] is not None:
            return "模型响应正常 · " + v["MODEL"]
    except requests.ReadTimeout as exc:
        service = "Canvas" if canvas else "模型服务"
        raise ValueError(f"{service}响应超时，请稍后重试。无需重新填写凭据。") from exc
    except (
        requests.RequestException,
        UnicodeError,
        KeyError,
        AttributeError,
        IndexError,
        TypeError,
    ):
        pass
    raise ValueError("连接失败，请检查网络和服务地址")


def save(values, runtime=None):
    with TemporaryDirectory(dir=ENV.parent) as folder:
        tmp = Path(folder) / ".env"
        tmp.write_bytes(ENV.read_bytes() if ENV.exists() else b"")
        for key, value in values.items():
            set_key(str(tmp), key, value)
        tmp.chmod(0o600)
        tmp.replace(ENV)
    with _model_lock:
        os.environ.update(values)
        if runtime:
            os.environ.update(runtime)


def native_vault():
    try:
        if os.name == "nt":
            from keyring.backends.Windows import WinVaultKeyring as Vault
        else:
            from keyring.backends.SecretService import Keyring as Vault
        return Vault() if Vault.priority > 0 else None
    except Exception:
        return None


def load_vault():
    for field in ("CANVAS_TOKEN", "API_KEY"):
        ref = os.getenv(field + "_VAULT")
        if not ref or os.environ.get(field):
            continue
        try:
            secret = native_vault().get_password("ZhiKe", ref)
            if secret:
                os.environ[field] = secret
        except Exception:
            continue  # Keep Settings available when the desktop keyring is locked.


def save_connection(values, protected):
    from uuid import uuid4

    if "AI_PROVIDER" in values and values["AI_PROVIDER"] != "api":
        return save(values)
    field = "CANVAS_TOKEN" if "CANVAS_TOKEN" in values else "API_KEY"
    pointer = field + "_VAULT"
    old = os.getenv(pointer, "")
    if not protected and not old:
        return save(values)
    vault = native_vault()
    if vault is None:
        raise ValueError("系统凭据库不可用，请先解锁。设置未更改。")
    secret = values[field]
    new = uuid4().hex if protected and secret else ""
    if new:
        try:
            vault.set_password("ZhiKe", new, secret)
            if vault.get_password("ZhiKe", new) != secret:
                raise ValueError()
        except Exception:
            raise ValueError("无法写入系统凭据库，原设置未更改") from None
    save({**values, pointer: new, field: "" if new else secret}, runtime=values)
    if old:
        try:
            vault.delete_password("ZhiKe", old)
        except Exception:
            raise ValueError("已保存新设置，但系统凭据库未能删除旧条目") from None


TASKS = ("study", "extract", "search", "skill", "answer")


def task_routes():
    return {k: os.getenv("ZH_ENDPOINT_" + k.upper(), "") for k in TASKS + ("fallback",)}


def save_routes(routes):
    profiles, _ = model_profiles()
    ids = {p["id"] for p in profiles} | {""}
    if not isinstance(routes, dict) or set(routes) != set(task_routes()) or any(v not in ids for v in routes.values()):
        raise ValueError("模型配置已变化，请重新选择")
    save({"ZH_ENDPOINT_" + k.upper(): v for k, v in routes.items()})


def routed_config(task):
    selected = task_routes().get(task)
    if not selected:
        return None
    rows, _ = model_profiles()
    p = next((p for p in rows if p["id"] == selected), None)
    if not p:
        raise ValueError("任务使用的模型配置已删除，请在 AI 设置中重新选择")
    return dict(p["config"], API_KEY=profile_key(p))
