from .base import *

if len(JWT_SIGNING_KEY.encode()) < 32:
    JWT_SIGNING_KEY = "algostar-local-development-jwt-signing-key-not-for-production"

SIMPLE_JWT = {**SIMPLE_JWT, "SIGNING_KEY": JWT_SIGNING_KEY}
