from types import SimpleNamespace

from fastapi import HTTPException
from fastapi.testclient import TestClient

import backend.app as backend


def test_cad_print_session_and_cache(monkeypatch):
    client = TestClient(backend.app, follow_redirects=False)
    page = client.get("/cad-print")
    assert page.status_code == 200
    assert page.headers["content-type"].startswith("text/html")
    assert "本地文件不上传" in page.text
    assert "private" in page.headers["cache-control"]
    headers = {"If-None-Match": page.headers["etag"]}
    assert client.get("/cad-print", headers=headers).status_code == 304
    for path in ("/projects", "/workbench"):
        html = client.get(path).text
        assert 'data-cad-print aria-haspopup="dialog"' in html
        assert '/assets/cad-print-panel.js' in html
    assert client.get("/assets/cad-print-panel.js").status_code == 200
    assert 'href="/cad-print"' in client.get("/projects").text
    assert "/cad-print#project=" in client.get("/workbench").text
    assert "从项目添加" in page.text

    def reject(request):
        raise HTTPException(401, "请登录")

    monkeypatch.setattr(backend, "repository", object())
    monkeypatch.setattr(backend, "auth_service", SimpleNamespace(require=reject), raising=False)
    response = client.get("/cad-print", headers=headers)
    assert response.status_code == 303
    assert response.headers["location"] == "/login"


def test_login_print_is_local_only(monkeypatch):
    def reject(request):
        raise HTTPException(401, "请登录")

    monkeypatch.setattr(backend, "repository", object())
    monkeypatch.setattr(backend, "auth_service", SimpleNamespace(require=reject), raising=False)
    client = TestClient(backend.app, follow_redirects=False)
    login = client.get("/login")
    assert 'href="/cad-print/local" data-cad-print' in login.text
    assert 'src="/assets/cad-print-panel.js"' in login.text
    page = client.get("/cad-print/local")
    assert page.status_code == 200
    assert 'id="addProject" hidden' in page.text
    assert 'id="files" multiple accept=".dwg,.dxf"' in page.text
    assert "connect-src 'none'" in page.headers["content-security-policy"]
    headers = {"If-None-Match": page.headers["etag"]}
    assert client.get("/cad-print/local", headers=headers).status_code == 304
    assert client.get("/cad-print", headers=headers).status_code == 303
    for path in ("/api/projects", "/api/drawings", "/api/projects/example/source"):
        assert client.get(path).status_code == 401


def test_cad_print_uses_existing_project_authorization(monkeypatch):
    client = TestClient(backend.app)
    project = "proj_图纸_1"
    path = backend.OUTPUT_DIR / project
    path.mkdir(parents=True)
    (path / "source.dxf").write_bytes(b"example")
    backend.store.results[project] = SimpleNamespace(source_format="dxf", source_filename="原图.dxf")
    allowed = set()
    monkeypatch.setattr(backend, "repository", SimpleNamespace(visible_ids=lambda uid, trash: allowed))
    monkeypatch.setattr(backend, "auth_service", SimpleNamespace(require=lambda req: {"id": "test"}), raising=False)
    url = f"/api/projects/{project}/source"
    assert client.get(url).status_code == 404
    allowed.add(project)
    response = client.get(url)
    assert response.status_code == 200
    assert response.content == b"example"
    assert "filename*=" in response.headers["content-disposition"]
