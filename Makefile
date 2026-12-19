.PHONY: install build lint fix test mutation check

# invariant: every gesture installs first, since CI runs `make build` on a fresh checkout.
node_modules/.install: package.json bun.lock
	bun install --frozen-lockfile
	@touch node_modules/.install

install: node_modules/.install

build lint: node_modules/.install
	bun run $@

test: node_modules/.install
	node_modules/.bin/typescript test

fix: node_modules/.install
	node_modules/.bin/typescript fix

mutation: node_modules/.install
	node_modules/.bin/typescript mutation $(MUTATION_ARGS)

check: node_modules/.install
	TYPESCRIPT_GATE=$$$$:$(CURDIR) $(MAKE) lint test mutation
