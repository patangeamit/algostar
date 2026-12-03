FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /workspace

COPY backend/requirements/ /tmp/requirements/

RUN pip install --no-cache-dir -r /tmp/requirements/development.txt

COPY backend/ /workspace/backend/

WORKDIR /workspace/backend

EXPOSE 8000

CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]