from django.core.exceptions import ImproperlyConfigured

from .base import *

DEBUG = False

if len(JWT_SIGNING_KEY.encode()) < 32:
    raise ImproperlyConfigured(
        "JWT_SIGNING_KEY must contain at least 32 bytes in production."
    )
