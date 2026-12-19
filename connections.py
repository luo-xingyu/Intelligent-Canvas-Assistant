"""Local desktop connection settings. Never return stored credentials to a view."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from urllib.parse import urlsplit

import requests
from dotenv import set_key

ENV = Path(".env")
_model_lock = Lock()


def model_config():
    with _model_lock:
        return os.environ["API_BASE_URL"], os.environ["API_KEY"], os.environ["MODEL"]


DEFAULTS = {
    "CANVAS_URL": "https://oc.sjtu.edu.cn",
    "API_BASE_URL": "https://models.sjtu.edu.cn/api/v1",
    "MODEL": "deepseek-chat",
    "MODE": "demo",
}


def public():
    return dict(
        **{k: os.getenv(k, v) for k, v in DEFAULTS.items()},
        vaultAvailable=native_vault() is not None,
        protectedCanvas=bool(os.getenv("CANVAS_TOKEN_VAULT")),
        protectedAI=bool(os.getenv("API_KEY_VAULT")),
        hasToken=bool(os.getenv("CANVAS_TOKEN")),
        hasKey=bool(os.getenv("API_KEY")),
    )


def candidate(d):
    canvas = d["section"] == "canvas"
    if not canvas and d["section"] != "ai":
        raise ValueError("未知设置")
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
    elif not values[secret]:
        if os.getenv(secret) and url != public()[address].rstrip("/"):
            raise ValueError("更换地址时请重新输入凭据，不会将原凭据发往新地址")
        values[secret] = os.getenv(secret, "")
    if not values[secret] and (d.get("test") or (canvas and values[field] == "live")):
        raise ValueError("请填写 Canvas Token" if canvas else "请填写 API Key")
    return values


def probe(v):
    canvas = "CANVAS_URL" in v
    token = v["CANVAS_TOKEN" if canvas else "API_KEY"]
    args = dict(
        headers={"Authorization": "Bearer " + token},
        timeout=(6, 35),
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
