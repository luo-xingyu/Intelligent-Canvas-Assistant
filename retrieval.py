"""Local hybrid retrieval; only current, authorized revisions enter a query."""

from collections import Counter
from functools import lru_cache
import math, re, os
from threading import Lock
from pathlib import Path

mutex = Lock()
model_dir = Path("data/qwen")


def terms(text):
    return re.findall(r"[a-z0-9]+", text.lower()) + re.findall(
        r"(?=([一-龥]{2}))", text
    )


def bm25(docs, q):
    bags = [Counter(terms(d)) for d in docs]
    lengths = [sum(b.values()) for b in bags]
    avg = sum(lengths) / max(1, len(bags)) or 1
    df = Counter(k for b in bags for k in b)
    weights = {
        k: math.log(1 + (len(bags) - df[k] + 0.5) / (df[k] + 0.5)) for k in terms(q)
    }
    return [
        sum(
            w * b[k] * 2.2 / (b[k] + 1.2 * (0.25 + 0.75 * n / avg))
            for k, w in weights.items()
        )
        for b, n in zip(bags, lengths)
    ]


@lru_cache
def encoder():
    import onnxruntime as ort
    from tokenizers import Tokenizer

    t = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
    t.enable_truncation(max_length=1024)
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 4
    session = ort.InferenceSession(
        str(model_dir / "model_int8.onnx"), opt, providers=["CPUExecutionProvider"]
    )
    return t, session


def vector(text):
    import numpy as np

    tok, session = encoder()
    ids = np.array([tok.encode(text).ids], dtype=np.int64)
    inputs = {
        v.name: np.empty((1, 8, 0, 128), dtype=np.float32)
        for v in session.get_inputs()
        if v.name.startswith("past_")
    }
    inputs.update(
        input_ids=ids,
        attention_mask=np.ones_like(ids),
        position_ids=np.arange(ids.size, dtype=np.int64)[None, :],
    )
    last = session.run(["last_hidden_state"], inputs)[0][0, -1]
    return (last / np.linalg.norm(last)).tolist()


@lru_cache
def collection(root):
    import chromadb
    from chromadb.config import Settings

    client = chromadb.PersistentClient(
        path=str(root / "chroma"), settings=Settings(anonymized_telemetry=False)
    )
    return client.get_or_create_collection(
        "qwen3_v1", embedding_function=None, metadata={"hnsw:space": "cosine"}
    )


def dense(root, ids, docs, q):
    with mutex:
        db = collection(root)
        for start in range(0, len(ids), 64):
            group = ids[start : start + 64]
            cached = set(db.get(ids=group, include=[])["ids"])
            missing = [i for i, k in enumerate(group, start) if k not in cached]
            if missing:
                db.upsert(
                    ids=[ids[i] for i in missing],
                    embeddings=[vector(docs[i]) for i in missing],
                    metadatas=[{"rev": ids[i].split(":")[0]} for i in missing],
                )
        idx = {k: i for i, k in enumerate(ids)}
        res = db.query(
            query_embeddings=[
                vector(
                    "Instruct: Retrieve course materials relevant to the student's question.\nQuery: "
                    + q
                )
            ],
            where={"rev": {"$in": list({k.split(":")[0] for k in ids})}},
            n_results=min(24, len(ids)),
        )
        return [
            idx[k]
            for k, d in zip(res["ids"][0], res["distances"][0])
            if k in idx and d < 0.72
        ]


def hybrid(files, rows, q, root):
    mapping = {f["id"]: f for f in files}
    docs = [
        (mapping[r[0]]["name"] + " " if not i or rows[i - 1][0] != r[0] else "") + r[2]
        for i, r in enumerate(rows)
    ]
    scores = bm25(docs, q)
    ranks = [
        [
            i
            for i in sorted(range(len(rows)), key=lambda i: -scores[i])
            if scores[i] > 0
        ],
        [i for i in sorted(range(len(rows)), key=lambda i: -rows[i][3]) if rows[i][3]],
    ]
    if root and rows and os.getenv("RAG") == "qwen":
        counter = Counter()
        ids = []
        for r in rows:
            f = mapping[r[0]]
            ids.append(f["rev"] + ":" + ("p" if r[2] else "t") + str(counter[r[0]]))
            counter[r[0]] += 1
        try:
            ranks.append(dense(root, ids, docs, q))
        except Exception as e:
            raise ValueError(
                "本地向量检索失败，请检查模型与依赖：" + type(e).__name__
            ) from e
    for row in rows:
        row[3] = 0
    for rank in ranks:
        for pos, i in enumerate(rank, 1):
            rows[i][3] += 100 / (60 + pos)
    if os.getenv("RERANK") == "qwen" and root and rows:
        import requests

        selected = sorted(
            [i for i, r in enumerate(rows) if r[3]], key=lambda i: -rows[i][3]
        )[:16]
        if selected:
            res = requests.post(
                "http://127.0.0.1:8080/v1/rerank",
                json=dict(
                    model="Qwen/Qwen3-Reranker-0.6B",
                    query=q,
                    documents=[docs[i] for i in selected],
                ),
                timeout=90,
            )
            res.raise_for_status()
            for hit in res.json()["results"]:
                rows[selected[hit["index"]]][3] += 10 * hit["relevance_score"]
