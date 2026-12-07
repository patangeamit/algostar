from django.core.exceptions import ImproperlyConfigured

from .base import *

DEBUG = False
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

if len(JWT_SIGNING_KEY.encode()) < 32:
    raise ImproperlyConfigured(
        "JWT_SIGNING_KEY must contain at least 32 bytes in production."
    )
