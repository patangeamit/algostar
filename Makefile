.PHONY: up down build logs shell migrate test check

up:
	docker compose up -d

down:
	docker compose down

build:
	docker compose up --build -d

logs:
	docker compose logs -f

shell:
	docker compose exec backend bash

migrate:
	docker compose exec backend python manage.py migrate

test:
	docker compose exec backend pytest

check:
	docker compose exec backend python manage.py check