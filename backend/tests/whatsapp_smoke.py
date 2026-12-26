"""Run with python backend/tests/whatsapp_smoke.py. Never opens WhatsApp or calls a provider."""
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Barrier
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4
from unittest.mock import patch

from fastapi.testclient import TestClient


def run(url):
    os.environ.update(DATABASE_URL=url, REQUIRE_POSTGRES="false", CASHFREE_CLIENT_ID="", CASHFREE_CLIENT_SECRET="",
                      GEMINI_API_KEY="", GNANI_API_KEY="", ELASTICSEARCH_URL="", STOREFRONT_SHOP_IDS="",
                      STOREFRONT_URL="https://shop.example.invalid")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.main import app
    from app.database import SessionLocal
    from app.access import digest, hash_password, now_utc
    from app.models.entities import PickupOrder, Product, Shop
    from app.models.identity import Account, ShopMembership, ShopSettings
    from app.models.whatsapp import WhatsAppOrderDraft as Draft
    from app.models.payments import ShopPaymentAccount

    password = "isolated-whatsapp-test-123"
    with TestClient(app) as client:
        def call(method, path, key="", data=None, code=200):
            response = client.request(method, "/api/v1"+path, json=data,
                                      headers={"Authorization":"Bearer "+key} if key else {})
            assert response.status_code == code, (method, path, response.status_code, response.text)
            return response.json()

        with SessionLocal.begin() as db:
            users = [Account(full_name=name, email=name+"@example.invalid", password_hash=hash_password(password), role=role)
                     for name,role in [("seller","shopkeeper"),("other","shopkeeper"),("admin","platform_admin"),
                                       ("buyer","customer"),("buyer2","customer")]]
            shop, other = Shop(name="Test Grocer",city="Delhi"), Shop(name="Elsewhere", city="Delhi")
            db.add_all([shop,other,*users])
            db.flush()
            sid, other_id = shop.id, other.id
            for store, owner in [(shop,users[0]),(other,users[1])]:
                db.add(ShopSettings(shop_id=store.id,is_public=True))
                db.add(ShopMembership(shop_id=store.id,account_id=owner.id))
            for pid, shop_id in [(10,sid),(11,sid),(12,other_id)]:
                db.add(Product(id=pid, shop_id=shop_id, name="Rice & dal" if pid==10 else "Bread",
                               unit="kg" if pid==10 else "pieces", quantity=5, price=20.25, verified=True))

        def login(name, channel="mobile"):
            return call("POST","/auth/login",data=dict(email=name+"@example.invalid",password=password,
                                                         channel=channel))["access_token"]
        seller, outsider, buyer, second = map(login,("seller","other","buyer","buyer2"))
        manager, admin = login("seller","management"), login("admin","management")
        route = "/whatsapp/drafts"
        settings = f"/whatsapp/shops/{sid}"
        config = dict(enabled=True, number="+1 (202) 555-0123")
        call("PUT",settings,buyer,config,403)
        call("PUT",settings,admin,config,403)
        call("PUT",settings,outsider,config,404)
        call("PUT",settings,seller,dict(enabled=True,number="1234"),422)
        assert not call("GET",settings,seller)["enabled"]
        pickup = (now_utc()+timedelta(hours=3)).isoformat()+"Z"

        def line(qty=2, pid=10):
            return dict(product_id=pid,quantity=qty)

        def create(key=buyer, items=None, code=201, **options):
            data = dict(shop_id=sid,pickup_at=pickup,items=items or [line()])
            return call("POST",route,key,{**data,**options},code)

        def stock(pid=10):
            with SessionLocal() as db:
                return db.get(Product,pid).quantity

        def modify(pid=10,**changes):
            with SessionLocal.begin() as db:
                for field, value in changes.items():
                    setattr(db.get(Product,pid),field,value)

        def review(d, action="accept", items=None, code=200, key=manager):
            data = dict(version=d["version"],action=action)
            if items is not None:
                data["items"]=items
            return call("POST",route+"/"+d["id"]+"/review",key,data,code)

        def confirm(d,key=buyer,code=200,**values):
            data = dict(version=d["version"],payment_mode="pickup")
            return call("POST",route+"/"+d["id"]+"/confirm",key,{**data,**values},code)

        def transition(order,state,code=200):
            return call("PATCH",f"/orders/{order['id']}/status?shop_id={sid}",seller,
                        dict(status=state,payment_method="cash"),code)

        create(code=409)
        settings_data = call("PUT",settings,manager,config)
        assert settings_data["number"]=="+12025550123" and settings_data["storefront_url"].endswith(f"?shop={sid}")
        stores = call("GET","/storefront/shops")
        assert any(s["id"] == sid and s["whatsapp_enabled"] for s in stores)
        assert "12025550123" not in str(stores)
        create("",code=401)
        create(items=[line(6)],code=409)
        create(items=[line(1,12)],code=409)
        create(items=[line(1),line(2)],code=422)
        create(items=[line(0.5,11)],code=422)
        create(items=[dict(**line(),price=0)],code=422)
        create(pickup_at="2024-01-01T00:00:00Z",code=422)
        draft = create()
        share = draft["share"]
        token = urlsplit(share["link"]).fragment
        assert parse_qs(urlsplit(share["url"]).query)["text"] == [share["message"]]
        assert share["url"].startswith("https://wa.me/12025550123?text=")
        assert "Rice & dal" in share["message"] and "₹40.50" in share["message"] and "IST" in share["message"]
        with SessionLocal() as db:
            assert db.get(Draft,draft["id"]).request_hash == digest(token)
            assert not db.query(PickupOrder).count()
        assert stock() == 5

        def resolve(key, value, code=200):
            return call("POST","/whatsapp/resolve",key,dict(token=value),code)
        resolve("",token,401)
        resolve(outsider,token,404)
        resolve(second,token,404)
        resolve(seller,"X"*43,404)
        assert resolve(manager,token)["customer"]["name"]=="buyer"
        assert resolve(seller,token)["current"][0]["stock"]==5
        assert "stock" not in resolve(buyer,token)["current"][0]
        call("GET",route+f"?shop_id={sid}",outsider,code=404)
        assert call("GET",route+f"?shop_id={sid}",seller)[0]["id"]==draft["id"]
        assert not call("GET",route,second)
        review(draft,key=buyer,code=403)
        review(draft,key=outsider,code=404)
        confirm(draft,code=409)
        review(draft,"revise",[line(3)],422)
        review(draft,"revise",[line(1,11)],422)
        modify(quantity=1)
        review(draft,code=409)
        offer=review(draft,"revise",[line(0.75)])
        assert offer["total"]==15.19 and stock()==1
        confirm(offer,second,404)
        confirm(offer,seller,403)
        confirm(offer,code=422,total=0)
        confirm(draft,code=409)
        revision=call("POST",route+"/"+offer["id"]+"/share",manager)
        assert resolve(buyer,urlsplit(revision["link"]).fragment)["proposed"][0]["quantity"]==0.75
        modify(price=22)
        assert resolve(buyer,token)["changed"]
        confirm(offer,code=409)
        fresh=review(offer,"revise",[line(0.75)])
        assert fresh["total"]==16.5
        confirm(offer,code=409)
        confirm(fresh,code=409,payment_mode="online",payment_phone="9876543210")
        assert stock()==1
        call("PUT",settings,seller,dict(enabled=False))
        confirm(fresh,code=409)
        call("PUT",settings,seller,config)

        def race(first,other):
            barrier=Barrier(2)
            def post(pair):
                d, account=pair
                barrier.wait(timeout=10)
                return client.post("/api/v1"+route+"/"+d["id"]+"/confirm",
                                   headers={"Authorization":"Bearer "+account},
                                   json=dict(version=d["version"],payment_mode="pickup"))
            with ThreadPoolExecutor(2) as pool:
                return list(pool.map(post,[first,other]))

        responses=race((fresh,buyer),(fresh,buyer))
        assert [r.status_code for r in responses]==[200,200], [r.text for r in responses]
        order=confirm(fresh)
        assert {r.json()["id"] for r in responses}=={order["id"]} and stock()==0.25
        assert order["source"]=="whatsapp" and order["total"]==16.5
        queue=call("GET",f"/orders?shop_id={sid}&status=active",seller)
        assert len(queue)==1 and queue[0]["id"]==order["id"]
        def message(o):
            return call("GET",f"/whatsapp/orders/{o['id']}/message",manager)["message"]
        assert "confirmed" in message(order)
        transition(order,"ready")
        assert "Ready" in message(order)
        transition(order,"completed")
        transition(order,"cancelled",409)
        assert stock()==0.25
        modify(quantity=1)
        one,two=review(create(items=[line(1)])),review(create(second,[line(1)]))
        responses=race((one,buyer),(two,second))
        assert sorted(r.status_code for r in responses)==[200,409], [r.text for r in responses]
        winner=next(r.json() for r in responses if r.status_code==200)
        assert stock()==0
        transition(winner,"cancelled")
        transition(winner,"cancelled")
        assert "cancelled" in message(winner) and stock()==1
        multi = review(create(items=[line(1),line(1,11)]))
        modify(11,quantity=0)
        confirm(multi,code=409)
        assert stock()==1
        rejected = review(multi,"reject")
        confirm(rejected,code=409)
        expired=create(items=[line(1)])
        with SessionLocal.begin() as db:
            db.get(Draft,expired["id"]).expires_at=now_utc()-timedelta(seconds=1)
        resolve(manager,urlsplit(expired["share"]["link"]).fragment,410)
        confirm(expired,code=410)
        normal=call("POST",f"/storefront/shops/{sid}/orders",buyer,
                    dict(items=[line(1)],request_id=str(uuid4())),201)
        assert normal["source"]=="app" and stock()==0
        modify(quantity=1)
        with SessionLocal.begin() as db:
            db.add(ShopPaymentAccount(shop_id=sid,vendor_id="isolated_test"))
        with patch("app.services.cashfree.configured",return_value=True):
            online=review(create(items=[line(1)]))
            paid=confirm(online,payment_mode="online",payment_phone="9876543210")
            assert paid["status"]=="awaiting_payment" and paid["payment_status"]=="pending"
            transition(paid,"ready",409)
            transition(paid,"cancelled",409)
            assert stock()==0
            cancelled=call("POST",f"/payments/orders/{paid['id']}/cancel",buyer)
            assert cancelled["status"]=="cancelled" and stock()==1
            assert confirm(online)["status"]=="cancelled" and stock()==1
        print("WhatsApp draft isolation, pricing, revisions, duplicate and competing confirmations, fulfilment and rollback passed.")


if __name__=="__main__":
    with TemporaryDirectory() as tmp:
        try:
            run(f"sqlite:///{Path(tmp).as_posix()}/whatsapp.db")
        finally:
            if module:=sys.modules.get("app.database"):
                module.engine.dispose()
