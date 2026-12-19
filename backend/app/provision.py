"""Provision an authorized operator. Read the initial password without echo."""
from argparse import ArgumentParser
from getpass import getpass
import sys

from sqlalchemy import select

from .access import ADMIN, SELLER
from .database import SessionLocal
from .models.entities import Shop
from .models.identity import Account, ShopMembership
from .routers.auth import Register, create_account


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--role", required=True, choices=(ADMIN, SELLER))
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--shop-id", type=int)
    args = parser.parse_args()
    if (args.role == SELLER) != (args.shop_id is not None):
        parser.error("Specify --shop-id for a shopkeeper only.")
    password = getpass("Initial password: ") if sys.stdin.isatty() else sys.stdin.readline().rstrip("\r\n")
    if not 12 <= len(password) <= 128:
        parser.error("Use an initial password of 12 to 128 characters.")
    form = Register(full_name=args.name, email=args.email, password=password)
    with SessionLocal.begin() as db:
        if args.shop_id is not None and db.get(Shop, args.shop_id) is None:
            parser.error("Shop does not exist.")
        account = db.scalar(select(Account).where(Account.email == form.email))
        if account is not None:
            parser.error("This email already has an account. Use the admin console to grant an existing shopkeeper access to another shop.")
        account = create_account(db, form, args.role)
        if args.shop_id is not None:
            db.add(ShopMembership(account_id=account.id, shop_id=args.shop_id))
    print(f"Created {args.role} account {form.email}")


if __name__ == "__main__":
    main()
