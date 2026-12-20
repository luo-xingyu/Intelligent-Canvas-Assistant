"""Flask production bundle contract, independent of Node and the build directory."""

import app


def test_frontend_assets(tmp_path, monkeypatch):
    monkeypatch.setattr(app.app, "static_folder", str(tmp_path))
    dist = tmp_path / "dist"
    assets = dist / "assets"
    assets.mkdir(parents=True)
    (tmp_path / "index.html").write_text("classic")
    (tmp_path / "zhike.svg").write_text("<svg/>")
    (dist / "index.html").write_text("production")
    (assets / "index-abcdefgh.js").write_text("export {}")
    client = app.app.test_client()
    home = client.get("/?desktop=1")
    assert home.data == b"production" and not home.cache_control.max_age
    home.close()
    asset = client.get("/assets/index-abcdefgh.js")
    assert asset.data == b"export {}"
    assert asset.cache_control.immutable and asset.cache_control.max_age == 31536000
    assert client.get("/static/zhike.svg").status_code == 200
    assert client.get("/assets/../index.html").status_code == 404
    (dist / "index.html").unlink()
    assert client.get("/").status_code == 503
    assert client.post("/api/state", json={}).status_code == 403
