# LaTeX Local — atajos para el día a día.
.DEFAULT_GOAL := help
.PHONY: help up down logs ps build test cli shell

help: ## Muestra esta ayuda
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

up: ## Levanta la aplicación (docker compose up -d --build)
	docker compose up -d --build

down: ## Detiene la aplicación; los datos quedan en ./projects
	docker compose down

logs: ## Sigue los registros de los servicios
	docker compose logs -f --tail=100

ps: ## Estado de los contenedores
	docker compose ps

build: ## Reconstruye las imágenes
	docker compose build

test: ## Ejecuta la suite de pruebas dentro del contenedor del motor
	docker compose run --rm --no-deps latex-engine bash scripts/test.sh

cli: ## La CLI dentro del motor: make cli CMD="list"
	docker compose run --rm latex-engine latex-cli $(CMD)

shell: ## Terminal dentro del contenedor del motor
	docker compose run --rm latex-engine bash
