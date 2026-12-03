from django.db import connection
from django.http import JsonResponse


def health(request):
    try:
        connection.ensure_connection()
        connection.cursor().execute("SELECT 1")
        return JsonResponse({
            "status": "healthy",
            "database": "connected",
        })
    except Exception:
        return JsonResponse({
            "status": "unhealthy",
            "database": "disconnected",
        }, status=503)