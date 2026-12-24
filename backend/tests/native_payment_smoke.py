"""Test native UPI reconciliation without real payments."""
import os
import json
from hmac import digest
from base64 import b64encode
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

def run(directory):
    os.environ.update(DATABASE_URL=f"sqlite:///{(directory / 'native.db').as_posix()}",
                      ELASTICSEARCH_URL="",
                      CASHFREE_CLIENT_ID="test", CASHFREE_CLIENT_SECRET="test-secret",
                      CASHFREE_MODE="sandbox")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from fastapi.testclient import TestClient
    from app.main import app
    from app.database import SessionLocal
    from app.access import hash_password
    from app.models.identity import Account, ShopMembership, ShopSettings
    from app.models.entities import Shop, Product
    from app.services import cashfree
    provider_orders = {}
    attempts = {}
    def provider(method, path, body=None, **kwargs):
        if path.startswith('/easy-split/vendors/'):
            return {'vendor_id':'vendor_test', 'status':'ACTIVE'}
        if method == 'POST' and path == '/orders':
            order = {**body, 'cf_order_id':'1234', 'order_status':'ACTIVE', 'payment_session_id':'session_test'}
            provider_orders[order['order_id']] = order
            attempts[order['order_id']] = []
            return order
        order_id = path.split('/')[2]
        if method == 'PATCH':
            assert body == {'order_status':'TERMINATED'}
            provider_orders[order_id]['order_status'] = 'TERMINATED'
            return provider_orders[order_id]
        if path.endswith('/payments'):
            return attempts[order_id]
        if order_id not in provider_orders and kwargs.get('missing_ok'):
            return None
        return provider_orders[order_id]
    with patch.object(cashfree, 'request', side_effect=provider), TestClient(app) as client:
        with SessionLocal.begin() as db:
            shop = Shop(name='Native Test', city='Jammu')
            seller = Account(email='seller@native.invalid', full_name='Seller Test',
                             password_hash=hash_password('seller-password-123'), role='shopkeeper')
            db.add_all([shop, seller]); db.flush()
            db.add_all([ShopSettings(shop_id=shop.id,is_public=True), ShopMembership(shop_id=shop.id,account_id=seller.id)])
            from app.models.payments import ShopPaymentAccount
            db.add(ShopPaymentAccount(shop_id=shop.id,vendor_id='vendor_test'))
            product = Product(shop_id=shop.id,name='Rice',unit='kg',quantity=2,price=100,verified=True,status='active')
            db.add(product); db.flush(); shop_id, product_id = shop.id, product.id
        def call(method, path, status=200, token=None, payload=None):
            result = client.request(method, '/api/v1'+path, json=payload,
                                    headers={'Authorization':f'Bearer {token}'} if token else {})
            assert result.status_code == status, (path,result.status_code,result.text)
            return result.json() if result.content else None
        buyer = call('POST','/auth/register',201,payload={'email':'buyer@native.invalid',
                     'password':'buyer-password-123','full_name':'Test Buyer'})['access_token']
        seller = call('POST','/auth/login',payload={'email':'seller@native.invalid','password':'seller-password-123'})['access_token']
        def new_order():
            return call('POST',f'/storefront/shops/{shop_id}/orders',201,buyer,
                        {'request_id':str(uuid4()),'payment_mode':'online','payment_phone':'9876543210',
                         'items':[{'product_id':product_id,'quantity':0.5}]})
        order = new_order()
        assert call('GET','/pickup/updates',token=seller) == []
        path = f"/payments/orders/{order['id']}"
        session = call('POST',path+'/native-session',token=buyer)
        ref = session['provider_order_id']
        assert call('POST',path+'/native-session',token=buyer)['provider_order_id'] == ref
        call('POST',path+'/checkout',409,buyer)
        for field, value in [('order_id','wrong'), ('order_currency','USD'), ('order_amount',51),
                             ('order_splits',[{'vendor_id':'other','amount':50}])]:
            original = provider_orders[ref][field]
            provider_orders[ref][field] = value
            call('POST',path+'/refresh',502,buyer)
            provider_orders[ref][field] = original
        assert call('POST',path+'/refresh',token=buyer)['payment_status'] == 'pending'
        attempts[ref] = [{'order_id':ref,'payment_status':'FAILED','payment_currency':'INR','payment_amount':50}]
        assert call('POST',path+'/refresh',token=buyer)['payment_status'] == 'pending'
        attempts[ref] = [{'order_id':ref,'payment_status':'SUCCESS','payment_currency':'USD','payment_amount':50}]
        provider_orders[ref]['order_status'] = 'PAID'
        call('POST',path+'/refresh',502,buyer)
        attempts[ref][0]['payment_currency'] = 'INR'
        event = json.dumps({'data':{'order':{'order_id':ref}},'type':'PAYMENT_SUCCESS_WEBHOOK'}).encode()
        timestamp = '1760000000000'
        signature = b64encode(digest(b'test-secret', timestamp.encode()+event, 'sha256')).decode()
        webhook = '/api/v1/payments/cashfree/webhook'
        assert client.post(webhook,content=event).status_code == 401
        for _ in range(2):
            assert client.post(webhook, content=event, headers={'x-webhook-timestamp':timestamp,
                               'x-webhook-signature':signature}).status_code == 204
        assert call('POST',path+'/refresh',token=buyer)['payment_status'] == 'paid'
        assert [row['id'] for row in call('GET','/pickup/updates',token=seller)] == [order['id']]
        second = new_order(); p2 = f"/payments/orders/{second['id']}"
        ref2 = call('POST',p2+'/native-session',token=buyer)['provider_order_id']
        provider_orders[ref2]['order_status'] = 'EXPIRED'
        attempts[ref2] = [{'payment_status':'PENDING'}]
        assert call('POST',p2+'/refresh',token=buyer)['payment_status'] == 'pending'
        attempts[ref2] = [{'payment_status':'CANCELLED'}]
        assert call('POST',p2+'/refresh',token=buyer)['payment_status'] == 'expired'
        assert call('GET',f'/products/{product_id}?shop_id={shop_id}',token=seller)['quantity'] == 1.5
        third = new_order(); p3 = f"/payments/orders/{third['id']}"
        call('POST',p3+'/native-session',token=buyer)
        assert call('POST',p3+'/cancel',token=buyer)['payment_status'] == 'cancelled'
        assert call('GET',f'/products/{product_id}?shop_id={shop_id}',token=seller)['quantity'] == 1.5
    print('Native payment reconciliation tests passed.')

if __name__ == '__main__':
    with TemporaryDirectory() as tmp:
        try:
            run(Path(tmp))
        finally:
            if database := sys.modules.get('app.database'):
                database.engine.dispose()
