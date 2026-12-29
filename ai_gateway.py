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


def transient(exc):
    return isinstance(exc, (requests.Timeout, requests.ConnectionError)) or (
        isinstance(exc, requests.HTTPError) and getattr(exc.response, "status_code", 0) in (429, 502, 503, 504)
    )


def check_cancelled():
    from codex_bridge import request_key, cancelled, process_lock

    key = request_key.get()
    if key:
        with process_lock:
            if cancelled.get(key, 0) > time.monotonic():
                raise ValueError("已停止本次请求")


def http_response(config, payload, timeout, stream=False):
    """Retry explicit transient responses only, never replay partial answers."""
    from codex_bridge import request_key

    end = time.monotonic() + timeout
    for attempt in range(3):
        check_cancelled()
        remaining = end - time.monotonic()
        if remaining <= 0:
            raise requests.Timeout()
        response = model_request(config, json=payload, stream=stream,
                                 timeout=(min(10, remaining), remaining))
        status = getattr(response, "status_code", 200)
        if status not in (429, 502, 503, 504):
            return response
        delay = response.headers.get("Retry-After", "")
        wait = int(delay) if delay.isdigit() else (2, 5, 0)[attempt]
        if hasattr(response, "close"):
            response.close()
        if attempt == 2 or wait > 60 or time.monotonic() + wait >= end:
            response.raise_for_status()
            raise ValueError("模型暂不可用，请稍后重试")
        if request_key.get():
            for _ in range(4 * wait):
                check_cancelled()
                time.sleep(0.25)
        else:
            time.sleep(wait)


def complete_messages(messages, config=None, *, timeout=110, max_tokens=None):
    config = config or model_settings()
    if config["AI_PROVIDER"] == "codex":
        return "".join(codex_messages(messages, config, timeout))
    payload = {"model": config["MODEL"], "messages": messages}
    if max_tokens is not None:
        payload["max_tokens"] = max_tokens
    r = http_response(config, payload, timeout)
    check_cancelled()
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"]


def stream_messages(messages, config=None):
    config = config or model_settings()
    if config["AI_PROVIDER"] == "codex":
        yield from codex_messages(messages, config)
        return
    payload = dict(model=config["MODEL"], messages=messages, stream=True)
    with http_response(config, payload, 90, stream=True) as response:
        response.raise_for_status()
        written = False
        for line in response.iter_lines(chunk_size=128):
            check_cancelled()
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


