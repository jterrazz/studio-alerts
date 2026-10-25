.PHONY: install build lint fix test mutation check

install:
	npm ci

build lint:
	npm run $@

test:
	npx typescript test

fix:
	npx typescript fix

mutation:
	npx typescript mutation $(MUTATION_ARGS)

check:
	TYPESCRIPT_GATE=$$$$:$(CURDIR) $(MAKE) lint test mutation
