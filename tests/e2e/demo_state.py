"""Use the same public state and HTTP boundary as the desktop app."""


def snapshot(page):
    response = page.request.post(
        "http://127.0.0.1:5181/api/state", headers={"X-Canvas": "local"}, data={}
    )
    assert response.ok
    data = response.json()
    assert not data["live"]
    return data


def override_snapshot(page, change):
    def intercept(route):
        state = route.fetch().json()
        assert not state["live"]
        change(state)
        route.fulfill(json=state)

    page.route("**/api/state", intercept, times=1)
