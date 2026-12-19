import os
from types import SimpleNamespace

import pytest
import requests

import connections
import local_data


def test_offline_only_after_opt_in(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MODE","live")
    profile = "live-https___oc.sjtu.edu.cn-2"
    path = tmp_path / "data" / profile
    path.mkdir(parents=True)
    (path / "state.json").write_text("{}")

    def factory(root=None):
        if root is None:
            raise requests.ConnectionError()
        return SimpleNamespace(root=root)

    monkeypatch.delenv("OFFLINE_PROFILE",raising=False)
    with pytest.raises(requests.ConnectionError):
        local_data.open_service(factory)
    monkeypatch.setenv("OFFLINE_PROFILE", profile)
    assert local_data.open_service(factory).offline


def test_cleanup_scoped(monkeypatch, tmp_path):
    a,b="a"*24,"b"*24
    for name in (a,b,"draft"):
        (tmp_path/name).write_text("test")
    service=SimpleNamespace(root=tmp_path,client=True,items={
        key:dict(kind="f",course=key,rev=key) for key in (a,b)
    })
    args=dict(op="clear",course=a,profile=tmp_path.name)
    with pytest.raises(ValueError):
        local_data.cache(service,args)
    assert local_data.cache(service,{**args,"confirm":True})["groups"]=={b:{"count":1,"size":4}}
    assert (tmp_path/"draft").is_file()


def test_vault_roundtrip(monkeypatch,tmp_path):
    store = {}
    vault=SimpleNamespace(set_password=lambda service,k,v: store.update({k:v}),
                          get_password=lambda service,k:store[k],
                          delete_password=lambda service,k:store.pop(k))
    monkeypatch.setattr(connections,"native_vault",lambda:vault)
    monkeypatch.setattr(connections,"ENV",tmp_path/".env")
    monkeypatch.setenv("API_KEY_VAULT","")
    monkeypatch.setenv("API_KEY","")
    connections.save_connection({"API_KEY":"example-private"},True)
    assert "example-private" not in connections.ENV.read_text()
    monkeypatch.setenv("API_KEY","")
    connections.load_vault()
    assert os.getenv("API_KEY")=="example-private"
    connections.save_connection({"API_KEY":""},False)
    assert not store
