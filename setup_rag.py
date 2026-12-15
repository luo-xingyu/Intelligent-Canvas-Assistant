"""Run using the same interpreter as app.py."""

import subprocess, sys
from pathlib import Path
import requests

if __name__ == "__main__":
    subprocess.check_call(
        [sys.executable, "-m", "pip", "install", "chromadb>=1.5,<2", "tokenizers>=0.21"]
    )
    folder = Path("data/qwen")
    folder.mkdir(parents=True, exist_ok=True)
    for name in ("tokenizer.json", "onnx/model_int8.onnx"):
        target = folder / Path(name).name
        if target.exists():
            continue
        with requests.get(
            "https://huggingface.co/onnx-community/Qwen3-Embedding-0.6B-ONNX/resolve/main/"
            + name,
            stream=True,
            timeout=120,
        ) as r:
            r.raise_for_status()
            temp = target.with_suffix(".tmp")
            with temp.open("wb") as out:
                for block in r.iter_content(1024 * 1024):
                    out.write(block)
            temp.replace(target)
    from retrieval import vector

    print("向量维度", len(vector("课程检索")), "；在 .env 设置 RAG=qwen 后重启")
