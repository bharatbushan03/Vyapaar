"""Run with python tests/assistant_smoke.py. Uses only isolated SQLite and mocked AI."""
import os
import io
import wave
import sys
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
import httpx
from pydantic import SecretStr


def run(directory: Path):
    os.environ.update(DATABASE_URL=f"sqlite:///{(directory / 'assistant.db').as_posix()}",
                      REQUIRE_POSTGRES="false", GEMINI_API_KEY="", GNANI_API_KEY="", STOREFRONT_SHOP_IDS="",
                      ELASTICSEARCH_URL="", ELASTICSEARCH_API_KEY="",
                      CASHFREE_CLIENT_ID="", CASHFREE_CLIENT_SECRET="")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.main import app
    from app.config import settings
    from app.database import SessionLocal
    from app.access import hash_password
    from app.services import gnani
    from app.services import catalog_search
    from app.routers.assistant import catalog_snapshot
    from app.services.pickup_messages import MESSAGES
    from app.models.identity import Account, ShopMembership, ShopSettings, PickupLocation
    from app.models.entities import Shop, Product

    with TestClient(app) as client:
        def call(method, path, token="", data=None, status=200):
            response = client.request(method, "/api/v1" + path, json=data,
                                      headers={"Authorization": f"Bearer {token}"} if token else {})
            assert response.status_code == status, (path, response.status_code, response.text)
            return response.json() if response.content else None

        password = "local-voice-test-123"
        with SessionLocal.begin() as db:
            staff = Account(email="seller@voice.invalid", full_name="Seller",
                            role="shopkeeper", password_hash=hash_password(password))
            db.add(staff)
            shops = [Shop(name=name, city="Jammu") for name in ("Near", "Far", "Sold", "Private", "Unpinned")]
            db.add_all(shops)
            db.flush()
            near, far, sold, private, unpinned = [shop.id for shop in shops]
            db.add(ShopMembership(account_id=staff.id, shop_id=near))
            for shop in shops:
                db.add(ShopSettings(shop_id=shop.id, is_public=shop.id != private))
                if shop.id not in (near, unpinned):
                    db.add(PickupLocation(shop_id=shop.id, latitude=32.8 if shop.id == far else 32.7, longitude=74.85))
                db.add(Product(shop_id=shop.id, name="Bath Soap", price=5, verified=True, quantity=0 if shop.id == sold else 10))
            db.add_all([
                Product(shop_id=sold, name="Expired Soap", price=1, verified=True, quantity=5, expiry_date=date(2001, 1, 1)),
                Product(shop_id=sold, name="Unverified Soap", price=1, verified=False, quantity=5),
                Product(shop_id=near, name="Whole Milk", price=50, unit="ltr", verified=True, quantity=1.5),
                Product(shop_id=near, name="Apple Juice", price=20, verified=True, quantity=3),
                Product(shop_id=near, name="Aloo Bhujia", category="Snacks", price=15, verified=True, quantity=10),
                Product(shop_id=near, name="Carot", price=10, verified=True, quantity=5),
                Product(shop_id=far, name="Carrots", price=20, verified=True, quantity=5),
                Product(shop_id=far, name="Potatoes", category="Vegetables", unit="kg", price=40, verified=True, quantity=10),
            ])

        def register(name):
            return call("POST", "/auth/register", data={"email": name + "@voice.invalid",
                        "full_name": name, "password": password}, status=201)["access_token"]

        buyer, stranger = register("Priya"), register("Other")
        seller = call("POST", "/auth/login", data={"email": "seller@voice.invalid", "password": password})["access_token"]
        assert set(gnani.LANGUAGES) == set(MESSAGES)
        management = call("POST", "/auth/login", data={"email": "seller@voice.invalid", "password": password,
                                                        "channel": "management"})["access_token"]
        assert call("POST", "/assistant/ready-name", seller, {"text": "प्रिया का ऑर्डर तैयार है"}) == {"name": None}
        call("POST", "/assistant/ready-name", buyer, {"text": "test"}, 403)
        with patch.object(settings, "gemini_api_key", "mock"), patch("app.routers.assistant.generate_json") as model:
            model.return_value = {"name": "Priya"}
            assert call("POST", "/assistant/ready-name", seller, {"text": "प्रिया का ऑर्डर तैयार है"}) == {"name": "Priya"}
        pcm = bytes(32000)
        route = "/api/v1/assistant/transcribe"
        headers = {"Authorization": f"Bearer {buyer}", "Content-Type": "application/octet-stream"}
        assert client.post(route, content=pcm).status_code == 401
        assert client.post(route, headers=headers, content=pcm).status_code == 503
        assert client.post(route, headers=headers, content=pcm[:103]).status_code == 422
        assert client.post(route, headers=headers, content=bytes(gnani.MAX_BYTES + 1)).status_code == 413
        assert client.post(route + "?language=xx", headers=headers, content=pcm).status_code == 422
        say = {"language": "hi-IN", "text": "क्या इसे टोकरी में डालूँ?"}
        call("POST", "/assistant/speak", management, say, 403)
        call("POST", "/assistant/speak", buyer, dict(say, language="auto"), 422)
        call("POST", "/assistant/speak", seller, say, 503)
        with patch.object(settings, "gnani_api_key", SecretStr("mock-gnani")), patch.object(httpx, "post") as post:
            provider = httpx.Request("POST", "https://api.vachana.ai/stt/v3")
            post.return_value = httpx.Response(200, request=provider, json={
                "success": True, "transcript": "मुझे साबुन चाहिए", "detected_language_code": "hi-IN"})
            first = client.post(route, headers=headers, content=pcm)
            assert first.json() == {"text": "मुझे साबुन चाहिए", "language": "hi-IN"}
            assert first.headers["cache-control"] == "no-store"
            assert post.call_args.args == ("https://api.vachana.ai/stt/v3",)
            args = post.call_args.kwargs
            assert args["headers"] == {"X-API-Key-ID": "mock-gnani"}
            assert args["data"] == {"language_code": "indic-auto", "model": "prisma-v3.0"}
            with wave.open(io.BytesIO(args["files"]["audio_file"][1])) as clip:
                assert clip.getparams()[:4] == (1, 2, 16000, 16000)
                assert clip.readframes(16000) == pcm
            post.return_value = httpx.Response(200, request=provider, json={"transcript": "OK", "detected_language_code": "en-IN"})
            followup = client.post(route + "?language=hi-IN", headers=headers, content=pcm)
            assert followup.json() == {"text": "OK", "language": "hi-IN"}
            assert post.call_args.kwargs["data"]["language_code"] == "hi-IN"
            for bad in ({"transcript": ""}, {"transcript": "hi"}, {"transcript": "yes", "truncated": True},
                        {"transcript": "yes", "detected_language_code": "unknown"}):
                post.return_value = httpx.Response(200, request=provider, json=bad)
                assert client.post(route, headers=headers, content=pcm).status_code == 422
            post.return_value = httpx.Response(200, request=provider, headers={"content-type": "audio/mpeg"}, content=b"test-stream")
            for language in gnani.LANGUAGES:
                result = client.post("/api/v1/assistant/speak", headers={"Authorization": f"Bearer {seller}"},
                                     json={"text": MESSAGES[language][2], "language": language})
                assert result.status_code == 200 and result.content == b"test-stream"
                assert result.headers["cache-control"] == "no-store" and result.headers["content-type"] == "audio/mpeg"
                assert post.call_args.args == ("https://api.vachana.ai/api/v1/tts/inference",)
                body = post.call_args.kwargs["json"]
                assert body["model"] == "timbre-v3.0" and body["voice"] == "Shivani"
                assert body["language"] == language and body["text"] == MESSAGES[language][2]
                assert body["audio_config"]["container"] == "mp3"
            post.return_value = httpx.Response(200, request=provider, json={"error": "unexpected"})
            call("POST", "/assistant/speak", buyer, say, 502)
            post.side_effect = httpx.ReadTimeout("private-provider-details")
            failed = client.post(route, headers=headers, content=pcm)
            assert failed.status_code == 502 and "private-provider-details" not in failed.text
        pin = {"latitude": 32.701, "longitude": 74.85}
        location = f"/shops/{near}/pickup-location"
        call("PUT", location, buyer, pin, 403)
        call("PUT", f"/shops/{far}/pickup-location", seller, pin, 404)
        call("PUT", location, seller, dict(pin, latitude=101), 422)
        assert call("PUT", location, seller, pin) == pin
        public = {row["id"]: row for row in call("GET", "/storefront/shops")}
        assert public[near]["latitude"] == pin["latitude"] and private not in public
        assert "latitude" not in public[unpinned]
        request = dict(pin, text="I need to buy soap", latitude=32.70)
        route = "/assistant/search"
        call("POST", route, data=request, status=401)
        call("POST", route, seller, request, 403)
        result = call("POST", route, buyer, request)
        assert result["shop_id"] == near and 0.10 < result["distance_km"] < 0.12
        assert result["product"]["name"] == "Bath Soap" and result["quantity"] == 1
        with patch.object(settings, "gemini_api_key", SecretStr("mock")), \
                patch("app.routers.assistant.generate_json") as model:
            for phrase in ("potato", "potatoes", "search for potatoes", "I am searching for potatoes",
                           "potatoe", "alu", "aloo", "मुझे आलू चाहिए", "મને બટાકા જોઈએ છે",
                           "எனக்கு உருளைக்கிழங்கு வேண்டும்"):
                potato = call("POST", route, buyer, dict(request, text=phrase))
                assert potato["product"]["name"] == "Potatoes" and potato["shop_id"] == far, phrase
            assert call("POST", route, buyer, dict(request, text="2 kg potatoes"))["quantity"] == 2
            call("POST", route, buyer, dict(request, text="potatoes", shop_id=near), 404)
            for phrase in ("aloo bhujia", "bhujia", "aloo bhujiya", "आलू भुजिया"):
                snack = call("POST", route, buyer, dict(request, text=phrase))
                assert snack["product"]["name"] == "Aloo Bhujia", phrase
            with patch.object(catalog_search, "candidates", return_value={snack["product"]["id"]}):
                assert call("POST", route, buyer, dict(request, text="aloo"))["shop_id"] == far
            assert call("POST", route, buyer, dict(request, text="मुझे साबुन चाहिए")) == result
            model.assert_not_called()
        batch_route = "/assistant/search-batch"
        carrot = call("POST", batch_route, buyer, dict(pin, items=["carrot"]))["results"][0]["offer"]
        assert carrot["shop_id"] == far and carrot["product"]["name"] == "Carrots"
        batch = call("POST", batch_route, buyer, dict(pin, items=["soap", "milk", "2 kg potatoes"]))
        assert [item["status"] for item in batch["results"]] == ["found", "found", "missing"]
        assert all(item["offer"]["shop_id"] == near for item in batch["results"][:2])
        call("POST", batch_route, buyer, dict(pin, items=[]), 422)
        call("POST", batch_route, buyer, dict(pin, items=[" "]), 422)
        call("POST", batch_route, buyer, dict(pin, items=["soap"] * 11), 422)
        call("POST", batch_route, buyer, dict(pin, items=["soap"], basket=[
            {"product_id":result["product"]["id"], "quantity":1},
            {"product_id":result["product"]["id"], "quantity":1},
        ]), 422)
        with patch.object(settings, "gemini_api_key", SecretStr("mock")), \
                patch("app.routers.assistant.generate_json") as model:
            local = call("POST", batch_route, buyer, dict(pin, items=["मुझे साबुन चाहिए", "मुझे दूध चाहिए"]))
            assert [row["offer"]["product"]["name"] for row in local["results"]] == ["Bath Soap", "Whole Milk"]
            model.assert_not_called()
            needs_translation = dict(pin, items=["नहाने का साबुन", "गाय का दूध"])
            model.return_value = {"items":[
                {"index":0, "item":"soap", "quantity":1, "unit":"count"},
                {"index":1, "item":"milk", "quantity":1, "unit":"count"},
            ]}
            translated = call("POST", batch_route, buyer, needs_translation)
            assert [item["status"] for item in translated["results"]] == ["found", "found"]
            model.assert_called_once()
            model.return_value = {"items":[
                {"index":0, "item":"soap", "quantity":1, "unit":"count"},
                {"index":0, "item":"milk", "quantity":1, "unit":"count"},
            ]}
            invalid_model = call("POST", batch_route, buyer, needs_translation)
            assert [item["status"] for item in invalid_model["results"]] == ["invalid", "invalid"]
        for phrase in ("I need to buy a soap.", "I need to buy a saop", "sope", "soapp", "sop", "sopa", "soep",
                       "I neeed to by a saop", "I need a bar of soap"):
            assert call("POST", route, buyer, dict(request, text=phrase)) == result, phrase
        call("POST", route, buyer, dict(request, text="soup"), 404)
        snapshot = catalog_snapshot()
        assert not any(shop == private or "expired" in terms or "unverified" in terms
                       for shop, terms in snapshot.values())
        with patch.object(catalog_search, "candidates", return_value={999999}):
            assert call("POST", route, buyer, dict(request, text="saop")) == result
        with patch.object(settings, "elasticsearch_url", "https://search.invalid"), \
                patch.object(httpx.Client, "post", side_effect=httpx.ConnectError("unavailable")):
            assert call("POST", route, buyer, dict(request, text="saop")) == result

        # Opt-in real Elasticsearch. Use only a dedicated local test instance and a unique index.
        elastic = os.getenv("VYAPAAR_TEST_ELASTICSEARCH_URL")
        if elastic:
            assert httpx.URL(elastic).host in {"localhost", "127.0.0.1"}
            index = "vyapaar-test-" + uuid4().hex
            with patch.object(settings, "elasticsearch_url", elastic), patch.object(settings, "elasticsearch_index", index):
                try:
                    catalog_search.sync({}, snapshot)
                    assert catalog_search.candidates({"saop"}, near) == {result["product"]["id"]}
                    assert catalog_search.candidates({"saop"}, private) is None
                    assert call("POST", route, buyer, dict(request, text="I need to buy a saop")) == result
                    updated = {pid: doc for pid, doc in snapshot.items() if doc[0] != near}
                    catalog_search.sync(snapshot, updated)
                    assert catalog_search.candidates({"soap"}, near) is None
                    print("Elasticsearch fuzzy match, public index, shop filter and removal passed.")
                finally:
                    httpx.delete(f"{elastic}/{index}", timeout=10)
        for phrase in ("मुझे साबुन चाहिए।", "मला साबण हवा आहे", "সাবান চাই", "મને સાબુ જોઈએ છે",
                       "ਮੈਨੂੰ ਸਾਬਣ ਚਾਹੀਦਾ ਹੈ", "எனக்கு சோப்பு வேண்டும்", "నాకు సబ్బు కావాలి",
                       "ನನಗೆ ಸಾಬೂನು ಬೇಕು", "എനിക്ക് സോപ്പ് വേണം"):
            assert call("POST", route, buyer, dict(request, text=phrase)) == result, phrase
        line = {"product_id": result["product"]["id"], "quantity": 1}
        assert call("POST", route, buyer, dict(request, text="two bars of soap"))["quantity"] == 2
        assert call("POST", route, buyer, dict(request, text="500 ml milk"))["quantity"] == .5
        call("POST", route, buyer, dict(request, text="apples"), 404)
        call("POST", route, buyer, dict(request, text="soap and milk"), 422)
        call("POST", route, buyer, dict(request, text="10 soap", basket=[line], shop_id=near), 404)
        call("POST", route, buyer, dict(request, shop_id=private), 404)
        call("POST", route, buyer, dict(request, shop_id=unpinned), 404)
        translated = dict(request, text="मुझे सामान चाहिए")
        with patch.object(settings, "gemini_api_key", "mock"), patch("app.routers.assistant.generate_json") as model:
            model.return_value = {"item": "soap", "price": 1, "shop_id": private, "payment": "online"}
            assert call("POST", route, buyer, translated) == result
            assert model.call_args.args[1] == [{"text": translated["text"]}]
            model.side_effect = RuntimeError()
            # Without translation, an unspecified product must not default to the previous offer.
            call("POST", route, buyer, translated, 404)
            assert call("POST", route, buyer, dict(request, text="मुझे साबुन चाहिए")) == result

        feed = "/pickup/updates"
        assert call("GET", feed, seller) == []
        assert call("GET", "/storefront/me/orders", buyer) == []
        checkout = f"/storefront/shops/{near}/orders"
        payload = {"items": [line], "payment_mode": "pickup", "request_id": str(uuid4()), "voice_language": "hi-IN"}
        call("POST", checkout, buyer, dict(payload, voice_language="xx"), 422)
        order = call("POST", checkout, buyer, payload, 201)
        assert order["voice_language"] == "hi-IN"
        assert call("POST", checkout, buyer, dict(payload, voice_language="ta-IN"), 201)["voice_language"] == "hi-IN"
        oid = order["id"]
        receipt = "/storefront/me/orders/" + oid
        assert call("GET", receipt, buyer)["status"] == "placed"
        call("GET", receipt, stranger, status=404)
        assert call("GET", feed, stranger) == []
        alerts = call("GET", feed, seller)
        assert alerts[0]["language"] == "hi-IN" and "तैयार" in alerts[0]["body"]
        assert len(alerts) == 1 and alerts[0]["customer_name"] == "Priya" and "Bath Soap" in alerts[0]["items"]
        assert call("POST", route, buyer, dict(request, text="10 soap"))["shop_id"] == far
        endpoint = f"/orders/{oid}/status?shop_id={near}"
        call("PATCH", endpoint, stranger, {"status": "ready"}, 403)
        call("PATCH", endpoint, seller, {"status": "ready"})
        assert call("GET", feed, seller) == [] and call("GET", feed, stranger) == []
        assert call("GET", feed, buyer)[0]["status"] == "ready"
        assert "तैयार" in call("GET", feed, buyer)[0]["body"]
        assert call("GET", receipt, buyer)["voice_language"] == "hi-IN"
        second = call("POST", checkout, buyer, dict(payload, request_id=str(uuid4()), voice_language="ta-IN"), 201)
        assert call("GET", feed, seller)[0]["language"] == "ta-IN"
        assert {row["id"]: row["language"] for row in call("GET", feed, buyer)} == {oid: "hi-IN", second["id"]: "ta-IN"}
        call("PATCH", f"/orders/{second['id']}/status?shop_id={near}", seller, {"status": "cancelled"})
        assert call("GET", receipt, buyer)["status"] == "ready"
        call("PATCH", endpoint, seller, {"status": "completed", "payment_method": "cash"})
        assert call("GET", feed, buyer) == []
        with SessionLocal.begin() as db:
            for location in db.query(PickupLocation).all():
                db.delete(location)
        unknown = call("POST", route, buyer, dict(request, text="I need to buy a soap.", shop_id=near))
        assert unknown["shop_id"] == near and unknown["distance_km"] is None
        call("POST", route, buyer, dict(request, shop_id=private), 404)
        print("Gnani STT/TTS contracts, language retention, voice search, stock and pickup lifecycle passed.")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        try:
            run(Path(tmp))
        finally:
            if database := sys.modules.get("app.database"):
                database.engine.dispose()
