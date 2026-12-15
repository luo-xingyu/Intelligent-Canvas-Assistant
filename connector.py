from mcp.server.fastmcp import FastMCP
import requests

mcp = FastMCP("Canvas")


def call(op, params):
    client = requests.Session()
    client.trust_env = False
    response = client.post(
        "http://127.0.0.1:5178/api/" + op,
        json=params,
        headers={"X-Canvas": "local"},
        timeout=180,
    )
    return response.json()


@mcp.tool()
def query(question: str, context: list[str]) -> dict:
    """查询课程、公告、资料；context 为上轮对象 ID。"""
    items = call("state", {})["items"]
    result = call("chat", dict(q=question, context=context, staged=True))
    if "requirements" in result.get("steps", []):
        for i in result["ids"]:
            if items.get(i, {}).get("pending"):
                items[i] = call("analyze", {"id": i})
    result["sources"] = [items[i] for i in result.get("ids", []) if i in items]
    return result


@mcp.tool()
def prepare(op: str, ids: list[str], params: dict) -> dict:
    """准备待办 todo(time/place/action)、delete 或资料 download/merge/summary(folder)，仅生成预览。"""
    result = call("prepare", dict(op=op, ids=ids, params=params))
    if "token" in result:
        result["review"] = "http://127.0.0.1:5178/#review/" + result["token"]
    return result


@mcp.tool()
def read_material(file_id: str, position: str) -> dict:
    """按查询返回的文件 ID 和定位（如第1页）读取资料，可用空位置查看前五段。"""
    state = call("index", {"ids": [file_id]})
    if "error" in state:
        return state
    f = state["items"][file_id]
    if f.get("error"):
        return {"error": f["error"]}
    parts = call("parts", {"id": file_id})
    return {
        "source": f["name"],
        "url": f["url"],
        "parts": [p for p in parts if not position or p[0] == position][:5],
    }


@mcp.tool()
def list_skills() -> dict:
    """列出已注册技能和受限工具定义。"""
    d = call("dashboard", {})
    return {k: d[k] for k in ("skills", "tools") if k in d}


@mcp.tool()
def draft_skill(description: str) -> dict:
    """生成可在网页核对的技能草案，不自动保存。"""
    return call("generate", {"q": description})


@mcp.tool()
def run_skill(name: str) -> dict:
    """运行已启用技能。写入步骤停在浏览器确认。"""
    return call("run", {"name": name})


@mcp.tool()
def task_status(job_id: str) -> dict:
    """读取指定任务日志。"""
    return next(
        (j for j in call("dashboard", {}).get("jobs", []) if j["id"] == job_id),
        {"error": "无此任务"},
    )


if __name__ == "__main__":
    mcp.run()
