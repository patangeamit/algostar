from django.db import DatabaseError, connection
from django.http import JsonResponse


def health(request):
    try:
        connection.ensure_connection()
        connection.cursor().execute("SELECT 1")
        return JsonResponse({
            "status": "healthy",
            "database": "connected",
        })
    except DatabaseError:
        return JsonResponse({
            "status": "unhealthy",
            "database": "disconnected",
        }, status=503)