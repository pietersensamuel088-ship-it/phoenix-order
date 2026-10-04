"""Giveaway wheels: the prize text and the optional prize screenshot."""
from backend.app import main

from .conftest import login

PNG = bytes.fromhex("89504e470d0a1a0a") + bytes(64)


async def test_wheel_prize(client, staff_setup):
    login(client, staff_setup["officer"])
    wheel = (await client.post("/api/wheels", json={"title": "Friday", "names": ["a"], "prize": "  $50M  "})).json()
    assert wheel["prize"] == "$50M" and wheel["image_url"] is None
    updated = (await client.patch(f"/api/wheels/{wheel['id']}", json={"prize": "AK-47"})).json()
    assert updated["prize"] == "AK-47" and updated["title"] == "Friday"
    # Only the fields sent are changed; an empty prize clears it.
    assert (await client.patch(f"/api/wheels/{wheel['id']}", json={"title": "Saturday"})).json()["prize"] == "AK-47"
    assert (await client.patch(f"/api/wheels/{wheel['id']}", json={"prize": ""})).json()["prize"] is None
    assert (await client.patch("/api/wheels/nope", json={"prize": "x"})).status_code == 404
    client.cookies.clear()
    assert (await client.patch(f"/api/wheels/{wheel['id']}", json={"prize": "x"})).status_code == 401


async def test_wheel_prize_in_meeting_prefill(client, staff_setup):
    login(client, staff_setup["admin"])
    await client.post("/api/wheels", json={"title": "Friday", "names": ["a", "b"], "winners": ["a"], "prize": "$50M"})
    giveaways = (await client.get("/api/meeting-notes/prefill")).json()["giveaways"]
    assert giveaways[0]["prize"] == "$50M" and giveaways[0]["winners"] == ["a"]


async def test_wheel_screenshot(client, staff_setup):
    login(client, staff_setup["officer"])
    wheel = (await client.post("/api/wheels", json={"names": ["a"]})).json()
    url = f"/api/wheels/{wheel['id']}/image"
    uploaded = await client.put(url, files={"file": ("prize.png", PNG, "image/png")})
    assert uploaded.status_code == 200
    image_url = uploaded.json()["image_url"]
    assert image_url.startswith(url + "?v=")
    # The list never carries image bytes, only the URL.
    assert (await client.get("/api/wheels")).json()[0]["image_url"] == image_url
    client.cookies.clear()
    served = await client.get(image_url)  # public, like the wheel page
    assert served.status_code == 200 and served.content == PNG
    assert served.headers["content-type"] == "image/png" and served.headers["x-content-type-options"] == "nosniff"
    assert (await client.put(url, files={"file": ("prize.png", PNG, "image/png")})).status_code == 401
    login(client, staff_setup["officer"])
    # A new upload changes the URL so browsers drop the cached copy.
    again = (await client.put(url, files={"file": ("prize.png", PNG, "image/png")})).json()["image_url"]
    assert again != image_url
    assert (await client.delete(url)).json()["image_url"] is None
    assert (await client.get(url)).status_code == 404


async def test_wheel_screenshot_rejects_bad_files(client, staff_setup):
    login(client, staff_setup["officer"])
    wheel = (await client.post("/api/wheels", json={"names": ["a"]})).json()
    url = f"/api/wheels/{wheel['id']}/image"
    # The type comes from the bytes, not the claimed content type: an SVG named .png is refused.
    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    assert (await client.put(url, files={"file": ("x.png", svg, "image/png")})).status_code == 415
    too_big = PNG + bytes(main.WHEEL_IMAGE_MAX_BYTES)
    assert (await client.put(url, files={"file": ("big.png", too_big, "image/png")})).status_code == 413
    assert (await client.put("/api/wheels/nope/image", files={"file": ("x.png", PNG, "image/png")})).status_code == 404


def test_image_type_detection():
    assert main.image_type(PNG) == "image/png"
    assert main.image_type(bytes.fromhex("ffd8ffe0") + b"rest") == "image/jpeg"
    assert main.image_type(b"GIF89a...") == "image/gif"
    assert main.image_type(b"RIFF" + bytes(4) + b"WEBPVP8 ") == "image/webp"
    assert main.image_type(b"<svg></svg>") is None and main.image_type(b"") is None
