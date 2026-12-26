"""Shared provider boundary for streaming answers and structured learning tasks."""
import json
import time
import requests
from connections import model_settings


def model_endpoint(config):
    if config["AI_PROVIDER"] == "ollama":
        return config["OLLAMA_URL"].rstrip("/") + "/v1/chat/completions", {}
    return config["API_BASE_URL"].rstrip("/") + "/chat/completions", {
        "Authorization": "Bearer " + config["API_KEY"]
    }


def codex_messages(messages, config, timeout=110):
    from uuid import uuid4
    from codex_bridge import stream, request_key

    for event in stream(
        {"key": request_key.get() or uuid4().hex, "q": "Model task", "consent": True, "effort":config.get("CODEX_EFFORT")},
        model_name=config["MODEL"],
        messages=messages,
        timeout=timeout,
    ):
        if event.get("delta"):
            yield event["delta"]


def model_request(config, **kwargs):
    url, headers = model_endpoint(config)
    if config["AI_PROVIDER"] != "ollama":
        return requests.post(url, headers=headers, **kwargs)
    with requests.Session() as session:
        session.trust_env = False
        return session.post(url, headers=headers, allow_redirects=False, **kwargs)


def complete_messages(messages, config=None, *, timeout=110, max_tokens=None):
    config = config or model_settings()
    if config["AI_PROVIDER"] == "codex":
        return "".join(codex_messages(messages, config, timeout))
    payload = {"model": config["MODEL"], "messages": messages}
    if max_tokens is not None:
        payload["max_tokens"] = max_tokens
    for attempt in range(3):
        r = model_request(
            config,
            json=payload,
            timeout=timeout,
        )
        if getattr(r, "status_code", 200) != 429:
            break
        delay = r.headers.get("Retry-After", "")
        wait = int(delay) if delay.isdigit() else (12, 30, 0)[attempt]
        if attempt == 2 or wait > 60:
            raise ValueError("模型服务限流，请稍后重试")
        time.sleep(wait)
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"]


def stream_messages(messages, config=None):
    config = config or model_settings()
    if config["AI_PROVIDER"] == "codex":
        yield from codex_messages(messages, config)
        return
    with model_request(
        config,
        json=dict(model=config["MODEL"], messages=messages, stream=True),
        stream=True,
        timeout=(10, 90),
    ) as response:
        response.raise_for_status()
        written = False
        for line in response.iter_lines(chunk_size=128):
            if not line.startswith(b"data:"):
                continue
            value = line[5:].strip()
            if value == b"[DONE]":
                break
            choices = json.loads(value).get("choices", [])
            if not choices:
                continue
            text = choices[0].get("delta", {}).get("content")
            if isinstance(text, str) and text:
                written = True
                yield text
        if not written:
            raise ValueError("模型未返回正文")


