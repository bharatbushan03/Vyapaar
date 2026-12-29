"""Cloudflare R2 storage for product photos."""
from ..config import settings

def configured():
    return bool(settings.r2_endpoint and settings.r2_bucket and settings.r2_access_key_id
                and settings.r2_secret_access_key.get_secret_value() and settings.r2_public_url)

def client():
    import boto3
    return boto3.client("s3", endpoint_url=settings.r2_endpoint, region_name="auto",
                        aws_access_key_id=settings.r2_access_key_id,
                        aws_secret_access_key=settings.r2_secret_access_key.get_secret_value())

def upload(key, path, content_type):
    client().upload_file(str(path), settings.r2_bucket, key,
                         ExtraArgs={"ContentType": content_type, "CacheControl": "public, max-age=86400"})

def delete(key):
    client().delete_object(Bucket=settings.r2_bucket, Key=key)


def put_webp(key, data):
    """An immutable content-addressed object can be retried without overwriting it."""
    from botocore.exceptions import ClientError
    try:
        client().put_object(Bucket=settings.r2_bucket, Key=key, Body=data, ContentType="image/webp",
                            CacheControl="public, max-age=86400", IfNoneMatch="*")
    except ClientError as exc:
        if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 412:
            raise


def read(key):
    response = client().get_object(Bucket=settings.r2_bucket, Key=key)
    with response["Body"] as stream:
        return stream.read(settings.max_upload_mb * 1024**2 + 1)

def public_url(key):
    return settings.r2_public_url.rstrip("/") + "/" + key if configured() and key else None
