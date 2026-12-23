"""Opt-in release check. Sends selected PDF excerpts to the signed-in local Codex."""
import argparse
import os
from pathlib import Path
import re
import sys
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", type=Path, help="directory containing the installed app.py")
    parser.add_argument("pdf", type=Path)
    parser.add_argument("question")
    parser.add_argument("--model", default="default")
    parser.add_argument("--send-excerpts-to-codex", action="store_true", required=True)
    args = parser.parse_args()
    root, pdf = args.app.resolve(), args.pdf.resolve()
    if not (root / "app.py").is_file() or pdf.suffix.lower() != ".pdf" or not pdf.is_file():
        parser.error("Select the installed program directory and a PDF.")
    sys.path.insert(0, str(root))
    os.environ.update(MODE="demo", AI_PROVIDER="codex", MODEL=args.model, API_KEY="",
                      API_KEY_VAULT="", AI_PROFILES="", CANVAS_TOKEN="", CANVAS_ACCOUNTS="",
                      CANVAS_TOKEN_VAULT="", CODEX_EFFORT="", RAG="basic", RERANK="off",
                      ALLOW_SUBMIT="false")
    old = os.getcwd()
    with tempfile.TemporaryDirectory() as temp:
        try:
            os.chdir(temp)
            import service
            import student
            import connections
            import codex_bridge

            for module in (service, student, connections, codex_bridge):
                if Path(module.__file__).resolve().parent != root:
                    raise RuntimeError("Wrong application payload")
            if connections.model_settings()["API_KEY"]:
                raise RuntimeError("Unexpected API key")
            # Stop at the handshake boundary, before turn/start writes any prompt.
            key = service.uid()
            try:
                for frame in codex_bridge.stream(
                    dict(q="verify", key=key, consent=True), model_name=args.model, timeout=90
                ):
                    if frame.get("model"):
                        codex_bridge.cancel(key)
            except ValueError as exc:
                if str(exc) != "已停止" or key in codex_bridge.running:
                    raise
            else:
                raise RuntimeError("Cancellation failed before turn/start")
            print("ZhiKe", student.VERSION, connections.probe(connections.model_settings()), flush=True)
            # No demo sync and no Canvas write API. Index only the explicitly selected file.
            s = service.Service(Path(temp) / "verification")
            rev = service.uid()
            (s.root / rev).write_bytes(pdf.read_bytes())
            s.items["pdf"] = dict(id="pdf", course=pdf.stem, name=pdf.name, kind="f", rev=rev)
            result = student.tutor(s, dict(ids=["pdf"], q=args.question))
            refs = result["refs"]
            labels = re.findall(r"〔(\d+)〕", result["answer"])
            if not labels or not all(1 <= int(n) <= len(refs) for n in labels):
                raise RuntimeError("Missing or invalid references")
            print("Sources:", [refs[int(n)-1]["location"] for n in labels])
            print(result["answer"])
        finally:
            os.chdir(old)


if __name__ == "__main__":
    main()
