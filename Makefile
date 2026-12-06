SHELL := /bin/sh
export CI := true
# Release validation must report missing dependencies instead of allowing pnpm
# to repair the workspace implicitly or access the registry during a dry-run.
export PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN := false

# Publish foundations before every consumer. scripts/release-plan.mjs verifies
# that this remains a closed, dependency-topological release set.
RELEASE_PACKAGES := utils event-subscriber lifecycle reactive middleware-pipeline serialize resource storage-contract capability plugin-host supervision rpc-contract rpc-host rpc-plugin-process rpc-plugin-thread rpc-plugin-coroutines tray rpc-plugin-pool rpc-plugin-browser rpc-plugin-devtools log-host log-plugin-console log-plugin-http log-plugin-file log-plugin-process log-plugin-reasoning log-plugin-durable storage-host storage-plugin-sqlite storage-plugin-browser storage-plugin-postgres storage-plugin-redis storage-plugin-qdrant storage-plugin-sparql storage-plugin-object storage-plugin-cache storage-plugin-archive
# Store packages release independently from the foundation ship. `wasm` is the
# package-owned prerequisite for store-wasm and therefore leads this plan.
STORE_RELEASE_PACKAGES := wasm store-light store-keyed store-shared store-ssr store-worker store-indexed store-middleware store-react store-persist store-devtools store-wasm micro-hub
PUBLISHABLE_PACKAGES := $(RELEASE_PACKAGES) $(STORE_RELEASE_PACKAGES)
# Part platform packages are not released yet, but full and affected CI still gate them
# like release packages (format, lint, types, coverage-captured tests, build freshness).
PART_PACKAGES := part-contract part-runtime part-host part-layouts part-plugin-dom part-plugin-react part-plugin-devtools part-plugin-router part-plugin-router-react-router part-plugin-router-tanstack part-plugin-chart part-plugin-graphics part-plugin-shadcn part-plugin-form-mini part-plugin-form-rhf part-plugin-hooks-ahooks part-plugin-query-ahooks part-plugin-query-tanstack part-plugin-store-jotai part-plugin-store-zustand part-plugin-studio partom-cli
# Applications under apps/ are never built or released; CI runs their format, lint, type and
# test scripts after the package pool drains.
CI_APPS := part-service part-editor part-console
# Library families with their own CI. Each covers the family's packages and apps plus their
# workspace dependency closure; scripts/ci-run.mjs owns the prefixes.
CI_FAMILIES := storage rpc log part
FAMILY_CI_TARGETS := $(addsuffix -ci,$(CI_FAMILIES))
FAMILY_CI_FAST_TARGETS := $(addsuffix -ci-fast,$(CI_FAMILIES))
# Storage backends read their service URLs from storage-services; other families need none.
FAMILY_CI_SERVICES_storage := node scripts/storage-services.mts run --
RELEASE_BRANCH ?= main
GITHUB_PACKAGES_REGISTRY := https://npm.pkg.github.com

CHECK_TARGETS := $(addsuffix -check,$(PUBLISHABLE_PACKAGES))
PATCH_TARGETS := $(addsuffix -patch,$(PUBLISHABLE_PACKAGES))
PUBLISH_TARGETS := $(addsuffix -publish,$(PUBLISHABLE_PACKAGES))

# Foreign peers reuse the installed conformance toolchains; CI never installs them.
CONFORMANCE_TOOLCHAINS := python3 rustc cargo go
CI_ALLOW_MISSING_TOOLCHAINS ?= 0
CI_BASE ?= origin/main
# Indirection keeps `make -n ci` from executing a whole multi-command recipe
# merely because it contains a recursive make invocation.
CI_MAKE = $(MAKE) --no-print-directory

# Manual measurements use the existing package fixtures and their own budgets.
PERF_SCENARIO ?= sequential
PERF_UNIT ?=
PERF_NOISE ?=
PERF_OUTPUT ?=
LONG_MODE ?= process
LONG_RATE ?= 50
LONG_SECONDS ?= 400
LONG_OUTPUT ?=

# Keep every gate's real exit code and elapsed seconds, then fail only required
# gates. One POSIX shell owns the summary; this works with GNU Make 3.81.
define CI_REPORT
failed=0; passed=0; warnings=0; summary=''; \
record_gate() { \
	state=$$1; label=$$2; code=$$3; seconds=$$4; \
	summary="$${summary}$${state} | $${label} | exit=$${code} | $${seconds}s\n"; \
	case "$$state" in \
		PASS) passed=$$((passed + 1)) ;; \
		FAIL|SKIP-BLOCKING) failed=$$((failed + 1)) ;; \
		*) warnings=$$((warnings + 1)) ;; \
	esac; \
}; \
run_gate() { \
	policy=$$1; label=$$2; shift 2; \
	printf '\n==> %s\n' "$$label"; \
	started=$$(date +%s); \
	if "$$@"; then code=0; else code=$$?; fi; \
	seconds=$$(($$(date +%s) - started)); \
	if [ "$$code" -eq 0 ]; then state=PASS; \
	elif [ "$$policy" = warning ]; then state=WARN; \
	else state=FAIL; fi; \
	record_gate "$$state" "$$label" "$$code" "$$seconds"; \
}; \
finish_ci() { \
	printf '\n==> CI summary\n'; \
	printf '%b' "$$summary"; \
	printf '==> passed=%s blocking=%s non-blocking=%s\n' "$$passed" "$$failed" "$$warnings"; \
	[ "$$failed" -eq 0 ]; \
};
endef

# The dependency check and conformance gate use the same executable inventory.
define FIND_MISSING_TOOLCHAINS
missing_tools=''; \
for tool in $(CONFORMANCE_TOOLCHAINS); do \
	command -v "$$tool" >/dev/null 2>&1 || missing_tools="$${missing_tools} $$tool"; \
done;
endef

.PHONY: $(PUBLISHABLE_PACKAGES) $(CHECK_TARGETS) $(PATCH_TARGETS) $(PUBLISH_TARGETS) \
	ship ship-dry-run ship-preflight ship-check ship-pack-check ship-release release-plan-check \
	ship-ci ship-cd \
	store-ship store-ship-dry-run store-ship-preflight store-ship-ci store-ship-pack-check \
	store-ship-cd store-release-plan-check \
	dependencies-check check-package release-check git-release-check git-publish-check auth-check patch publish \
	coverage-custody-report ci ci-affected ci-fast ci-conformance ci-website-test ci-website-check fmt-check docs-examples \
	perf-guard long-test $(FAMILY_CI_TARGETS) $(FAMILY_CI_FAST_TARGETS) \
	part-service-pack-check part-service-publish

# Ship has one visible direction: prove the whole plan, prove every package,
# then enter the irreversible release loop. No package is versioned before all
# package checks have passed.
ship:
	@$(MAKE) ship-preflight
	@$(MAKE) ship-ci
	@$(MAKE) ship-pack-check
	@$(MAKE) ship-cd RELEASE_NEW_RUN=1
	@echo "==> all release packages shipped"

# Executes every local release gate and previews each package artifact without
# changing versions, Git state, registry state, or remote refs.
ship-dry-run:
	@$(MAKE) release-plan-check
	@$(MAKE) dependencies-check
	@$(MAKE) ship-ci
	@$(MAKE) ship-pack-check
	@echo "==> ship dry-run passed; no release mutations performed"

# Build every package in dependency order with bounded workspace concurrency before release
# validation reads package outputs. Repository gates retain their own exit codes;
# no release mutation or registry authentication runs.
ci:
	@CI_ALLOW_MISSING_TOOLCHAINS=$(CI_ALLOW_MISSING_TOOLCHAINS) node scripts/ci-run.mjs ci \
		--release "$(RELEASE_PACKAGES)" --store "$(STORE_RELEASE_PACKAGES)" \
		--part "$(PART_PACKAGES)" --apps "$(CI_APPS)"

# Maintained examples resolve built package exports; CI performs the preparation build first.
docs-examples:
	@node scripts/docs-examples.mjs

# Daily package selection retains full registry and custody rules; shared inputs widen to full CI.
ci-affected:
	@CI_ALLOW_MISSING_TOOLCHAINS=$(CI_ALLOW_MISSING_TOOLCHAINS) CI_BASE="$(CI_BASE)" node scripts/ci-run.mjs affected \
		--release "$(RELEASE_PACKAGES)" --store "$(STORE_RELEASE_PACKAGES)" \
		--part "$(PART_PACKAGES)" --apps "$(CI_APPS)"

# Daily checks run format before lint and types, without tests or builds.
# Lint and typecheck gates replay Turbo's cache when package inputs are unchanged.
# wasm has no typecheck:test script; its native tests stay in full CI.
ci-fast:
	@$(CI_REPORT) \
	for gate in fmt lint typecheck typecheck:test; do \
		for package in $(PUBLISHABLE_PACKAGES) $(PART_PACKAGES); do \
			if [ "$$gate" = fmt ]; then \
				run_gate required "$$package/$$gate" $(CI_MAKE) fmt-check DIRECTORY="packages/$$package"; \
			elif node -e 'const p=require("./packages/"+process.argv[1]+"/package.json"); process.exit(p.scripts?.[process.argv[2]] ? 0 : 1)' "$$package" "$$gate"; then \
				run_gate required "$$package/$$gate" pnpm exec turbo run "$$gate" --filter="./packages/$$package" --only; \
			else \
				printf '\n==> %s/%s skipped: no package script\n' "$$package" "$$gate"; \
				if [ "$$gate" = typecheck:test ]; then record_gate SKIP-WARN "$$package/$$gate (no script)" 0 0; \
				else record_gate SKIP-BLOCKING "$$package/$$gate (no script)" 1 0; fi; \
			fi; \
		done; \
		for app in $(CI_APPS); do \
			if [ "$$gate" = fmt ]; then \
				run_gate required "apps/$$app/$$gate" $(CI_MAKE) fmt-check DIRECTORY="apps/$$app"; \
			else \
				run_gate required "apps/$$app/$$gate" pnpm --filter "./apps/$$app" run "$$gate"; \
			fi; \
		done; \
		run_gate required "website/$$gate" $(CI_MAKE) ci-website-check GATE="$$gate"; \
	done; \
	finish_ci

# Family CI builds the family closure and runs every closure package's release chain, the
# family's app gates and, for rpc, conformance and suite-parity. Repository gates (registry,
# custody, website) stay in full ci.
$(FAMILY_CI_TARGETS):
	@CI_ALLOW_MISSING_TOOLCHAINS=$(CI_ALLOW_MISSING_TOOLCHAINS) $(FAMILY_CI_SERVICES_$(@:-ci=)) \
		node scripts/ci-run.mjs family \
		--family $(@:-ci=)

# The platform service installs as a package (`part-service` command, run by Bun from source).
# Its manifest stays private so no workspace command publishes it by accident; these two targets
# drop the flag for one pack or publish and restore the manifest afterwards, also on failure.
# The pack check lists the published files and changes nothing; the publish is irreversible.
PART_SERVICE_RELEASE = cd apps/part-service && cp package.json package.json.release && \
	trap 'mv package.json.release package.json' EXIT && npm pkg delete private >/dev/null

part-service-pack-check:
	@$(PART_SERVICE_RELEASE) && pnpm pack --dry-run

part-service-publish:
	@$(PART_SERVICE_RELEASE) && pnpm publish --access restricted --ignore-scripts --no-git-checks \
		--registry $(GITHUB_PACKAGES_REGISTRY)

# Fast family CI runs only format, lint and type gates of the same closure, without a build.
$(FAMILY_CI_FAST_TARGETS):
	@node scripts/ci-run.mjs family --family $(@:-ci-fast=) --fast

# A standalone invocation retains the website exit code; only ci downgrades it.
ci-website-test:
	@echo "==> website/test"
	@code=0; (cd website && bun run test) || code=$$?; \
	if [ "$$code" -ne 0 ]; then \
		echo "==> WARN website/test: 已知既有失败，见 website owner (exit=$$code; non-blocking in ci)"; \
	else echo "==> PASS website/test (exit=0)"; fi; \
	exit "$$code"

ci-website-check:
	@if [ "$(GATE)" = fmt ]; then \
		$(CI_MAKE) fmt-check DIRECTORY=website; \
	else (cd website && bun run "$(GATE)"); fi

ci-conformance:
	@echo "==> rpc/test:conformance"
	@$(FIND_MISSING_TOOLCHAINS) \
	if [ -n "$$missing_tools" ]; then \
		echo "==> 跳过：缺少工具链$$missing_tools"; \
		if [ "$(CI_ALLOW_MISSING_TOOLCHAINS)" = 1 ]; then echo "==> WARN CI_ALLOW_MISSING_TOOLCHAINS=1"; exit 0; fi; \
		exit 1; \
	fi; \
	pnpm --filter ./packages/rpc-integration run test:conformance

# Performance matrices and throughput guards are reference-machine ratios, need an
# exclusive calibrated measurement window, and take too long for ordinary CI.
# Supply that window's noise receipt; budgets stay owned by the RPC benchmark.
# Example: make perf-guard PERF_NOISE=raw/noise.json PERF_UNIT=node:stdio-framed:64 PERF_OUTPUT=raw/perf
perf-guard:
	@echo "==> manual RPC performance matrix / throughput guard ($(PERF_SCENARIO))"
	@test -n "$(PERF_NOISE)" || { echo "Set PERF_NOISE to the current exclusive window calibration" >&2; exit 2; }
	@pnpm --filter ./packages/rpc-integration run bench:ipc --scenario "$(PERF_SCENARIO)" \
		$(if $(PERF_UNIT),--unit "$(PERF_UNIT)") --noise "$(PERF_NOISE)" \
		$(if $(PERF_OUTPUT),--output "$(PERF_OUTPUT)")

# The six sustained cells (process/worker x 50/500/5000 RPS) each need >=400s
# and an exclusive window. Run one cell per invocation, outside ci and ci-fast,
# so callers can bound their window and retain the fixture's complete raw data.
# Example: make long-test LONG_MODE=worker LONG_RATE=500 LONG_OUTPUT=raw/worker-500
long-test:
	@echo "==> manual sustained RPC cell ($(LONG_MODE), $(LONG_RATE) RPS, $(LONG_SECONDS)s)"
	@test -n "$(LONG_OUTPUT)" || { echo "Set LONG_OUTPUT to a fresh raw directory" >&2; exit 2; }
	@test "$(LONG_SECONDS)" -ge 400 || { echo "LONG_SECONDS must be at least 400" >&2; exit 2; }
	@node packages/rpc-plugin-browser/test/replay-window/native-long.mjs \
		"$(LONG_MODE)" "$(LONG_RATE)" "$(LONG_SECONDS)" "$(LONG_OUTPUT)"

ship-preflight:
	@$(MAKE) release-plan-check
	@$(MAKE) dependencies-check
	@$(MAKE) git-release-check
	@$(MAKE) auth-check

dependencies-check:
	@echo "==> workspace dependencies / conformance toolchains"
	@test -x node_modules/.bin/oxfmt || { echo "Missing workspace dependencies; run pnpm install --frozen-lockfile" >&2; exit 1; }
	@test -x node_modules/.bin/oxlint || { echo "Missing workspace dependencies; run pnpm install --frozen-lockfile" >&2; exit 1; }
	@test -x node_modules/.bin/tsc || { echo "Missing workspace dependencies; run pnpm install --frozen-lockfile" >&2; exit 1; }
	@test -x node_modules/.bin/vitest || { echo "Missing workspace dependencies; run pnpm install --frozen-lockfile" >&2; exit 1; }
	@test -x website/node_modules/.bin/oxfmt || { echo "Missing website dependencies; run pnpm install --frozen-lockfile (its postinstall runs bun install in website/)" >&2; exit 1; }
	@$(FIND_MISSING_TOOLCHAINS) \
	if [ -n "$$missing_tools" ]; then \
		echo "==> rpc/test:conformance 跳过：缺少工具链$$missing_tools"; \
		if [ "$(CI_ALLOW_MISSING_TOOLCHAINS)" = 1 ]; then echo "==> WARN CI_ALLOW_MISSING_TOOLCHAINS=1"; \
		else exit 1; fi; \
	fi

# Reports current custody against its installed baseline; baseline replacement stays an explicit command.
coverage-custody-report:
	@node scripts/coverage-custody.mjs

ship-ci:
	@node scripts/ci-run.mjs packages --packages "$(RELEASE_PACKAGES)"

# Backward-compatible name for callers that used the pre-phase terminology.
ship-check:
	@$(MAKE) ship-ci

ship-pack-check:
	@set -eu; \
	for package in $(RELEASE_PACKAGES); do \
		echo "==> previewing @migaia/$$package artifact"; \
		pnpm --filter "./packages/$$package" pack --dry-run --json >/dev/null; \
	done

ship-cd:
	@set -eu; \
	patched_packages=$$(node scripts/release-progress.mjs $(if $(RELEASE_NEW_RUN),--new-run-if-finished) $(RELEASE_PACKAGES)); \
	for package in $(RELEASE_PACKAGES); do \
		echo "==> CD releasing $$package"; \
		case " $$patched_packages " in \
			*" $$package "*) echo "==> resuming already patched $$package" ;; \
			*) $(MAKE) "$$package-patch" ;; \
		esac; \
		$(MAKE) "$$package-publish"; \
	done

# Backward-compatible name for callers that used the pre-phase terminology.
ship-release:
	@$(MAKE) ship-cd

release-plan-check:
	@node scripts/release-plan.mjs $(RELEASE_PACKAGES)

# Store delivery is deliberately isolated from `ship`: it owns a separate plan,
# progress prefix, CI sweep, artifact preview, and CD loop.
store-ship:
	@$(MAKE) store-ship-preflight
	@$(MAKE) store-ship-ci
	@$(MAKE) store-ship-pack-check
	@$(MAKE) store-ship-cd RELEASE_NEW_RUN=1
	@echo "==> all store release packages shipped"

store-ship-dry-run:
	@$(MAKE) store-release-plan-check
	@$(MAKE) dependencies-check
	@$(MAKE) store-ship-ci
	@$(MAKE) store-ship-pack-check
	@echo "==> store ship dry-run passed; no release mutations performed"

store-ship-preflight:
	@$(MAKE) store-release-plan-check
	@$(MAKE) dependencies-check
	@$(MAKE) git-release-check
	@$(MAKE) auth-check

store-ship-ci:
	@node scripts/ci-run.mjs packages --packages "$(STORE_RELEASE_PACKAGES)"

store-ship-pack-check:
	@set -eu; \
	for package in $(STORE_RELEASE_PACKAGES); do \
		echo "==> previewing @migaia/$$package artifact"; \
		pnpm --filter "./packages/$$package" pack --dry-run --json >/dev/null; \
	done

store-ship-cd:
	@set -eu; \
	patched_packages=$$(node scripts/release-progress.mjs $(if $(RELEASE_NEW_RUN),--new-run-if-finished) $(STORE_RELEASE_PACKAGES)); \
	for package in $(STORE_RELEASE_PACKAGES); do \
		echo "==> Store CD releasing $$package"; \
		case " $$patched_packages " in \
			*" $$package "*) echo "==> resuming already patched $$package" ;; \
			*) $(MAKE) "$$package-patch" ;; \
		esac; \
		$(MAKE) "$$package-publish"; \
	done

store-release-plan-check:
	@node scripts/release-plan.mjs --allow-external="$(RELEASE_PACKAGES)" $(STORE_RELEASE_PACKAGES)

check-package:
	@if [ -z "$(PACKAGE)" ]; then \
		echo "Internal error: PACKAGE is not set" >&2; \
		exit 2; \
	fi; \
	case " $(PUBLISHABLE_PACKAGES) " in \
		*" $(PACKAGE) "*) ;; \
		*) echo "Unsupported PACKAGE=$(PACKAGE)" >&2; exit 2 ;; \
	esac

# Mandatory gates are explicit. Formatting is checked without rewriting source.
# Optional typecheck, packed, and browser gates are discovered from the package
# manifest so adding one cannot be overlooked.
release-check: check-package
	@set -eu; \
	package="$(PACKAGE)"; \
	directory="./packages/$$package"; \
	manifest="packages/$$package/package.json"; \
	echo "==> checking @migaia/$$package"; \
	$(CI_REPORT) \
	run_gate required "$$package/fmt" $(CI_MAKE) fmt-check DIRECTORY="$$directory"; \
	run_gate required "$$package/lint" pnpm --filter "$$directory" run lint; \
	run_gate required "$$package/typecheck" pnpm --filter "$$directory" run typecheck; \
	optional_typechecks=$$(node -e 'const p=require("./"+process.argv[1]); console.log(Object.keys(p.scripts||{}).filter((name)=>name.startsWith("typecheck:")).sort().join(" "))' "$$manifest"); \
	for gate in $$optional_typechecks; do run_gate required "$$package/$$gate" pnpm --filter "$$directory" run "$$gate"; done; \
	run_gate required "$$package/test" pnpm --filter "$$directory" run test; \
	for gate in test:packed test:e2e; do \
		if node -e 'const p=require("./"+process.argv[1]); process.exit(p.scripts?.[process.argv[2]] ? 0 : 1)' "$$manifest" "$$gate"; then \
			run_gate required "$$package/$$gate" pnpm --filter "$$directory" run "$$gate"; \
		fi; \
	done; \
	run_gate required "$$package/build" pnpm --filter "$$directory" run build; \
	finish_ci

# Reuse each owner's configured format paths, always in non-mutating check mode.
# Website keeps its own installed formatter, while packages use the root tool.
fmt-check:
	@set -eu; \
	directory="$(DIRECTORY)"; \
	format_paths=$$(node -e 'const p=require("./"+process.argv[1]+"/package.json"); const command=p.scripts?.fmt??""; if (!command.startsWith("oxfmt ")) process.exit(2); console.log(command.slice(6))' "$$directory"); \
	if [ "$$directory" = website ]; then formatter=./node_modules/.bin/oxfmt; \
	else formatter=../../node_modules/.bin/oxfmt; fi; \
	(cd "$$directory" && "$$formatter" --check $$format_paths)

# A full ship starts only from a clean, synchronized release branch. This is
# intentionally stricter than package-publish, which runs after a local patch
# commit and therefore expects HEAD to be ahead of its upstream.
git-release-check: git-publish-check
	@set -eu; \
	git rev-parse --verify '@{upstream}' >/dev/null 2>&1 || { echo "Release branch has no upstream" >&2; exit 1; }; \
	git fetch --quiet origin "$(RELEASE_BRANCH)"; \
	set -- $$(git rev-list --left-right --count '@{upstream}...HEAD'); \
	if [ "$$1" -ne 0 ] || [ "$$2" -ne 0 ]; then \
		echo "Release branch must match its upstream before ship (behind=$$1 ahead=$$2)" >&2; \
		exit 1; \
	fi

git-publish-check:
	@set -eu; \
	branch=$$(git symbolic-ref --quiet --short HEAD) || { echo "Detached HEAD cannot publish" >&2; exit 1; }; \
	if [ "$$branch" != "$(RELEASE_BRANCH)" ]; then \
		echo "Release requires $(RELEASE_BRANCH), found $$branch" >&2; \
		exit 1; \
	fi; \
	if [ -n "$$(git status --porcelain)" ]; then \
		echo "Release requires a clean worktree" >&2; \
		exit 1; \
	fi

auth-check:
	@set -eu; \
	if ! pnpm whoami --registry=$(GITHUB_PACKAGES_REGISTRY) >/dev/null 2>&1; then \
		echo "GitHub Packages authentication failed or is unavailable for $(GITHUB_PACKAGES_REGISTRY)" >&2; \
		exit 1; \
	fi

patch: check-package git-publish-check
	@set -eu; \
	package="$(PACKAGE)"; \
	echo "==> patching @migaia/$$package"; \
	pnpm --filter "./packages/$$package" run release:patch; \
	version=$$(node -p "require('./packages/$$package/package.json').version"); \
	git add "packages/$$package/package.json"; \
	git commit -m "chore(release): $$package v$$version"

# Push the version commit before publishing so registry state never exists
# without a corresponding remote source revision. The temporary private-field
# removal is always restored, including interrupts and publish failures.
publish: check-package git-publish-check auth-check
	@set -eu; \
	package="$(PACKAGE)"; \
	version=$$(node -p "require('./packages/$$package/package.json').version"); \
	tag="$$package-v$$version"; \
	release_subject="chore(release): $$package v$$version"; \
	release_commit=$$(git log --fixed-strings --grep="$$release_subject" -n 1 --format=%H); \
	[ -n "$$release_commit" ] || { echo "Missing release commit: $$release_subject" >&2; exit 1; }; \
	[ "$$(git show -s --format=%s "$$release_commit")" = "$$release_subject" ] || { echo "Ambiguous release commit: $$release_subject" >&2; exit 1; }; \
	branch=$$(git symbolic-ref --quiet --short HEAD); \
	echo "==> pushing $$branch before registry mutation"; \
	git push origin "HEAD:$$branch"; \
	local_tag_commit=$$(git rev-parse --verify "$$tag^{commit}" 2>/dev/null || true); \
	remote_tag_commit=$$(git ls-remote --tags origin "refs/tags/$$tag^{}" | awk '{print $$1}'); \
	if [ -z "$$remote_tag_commit" ]; then \
		remote_tag_commit=$$(git ls-remote --tags origin "refs/tags/$$tag" | awk '{print $$1}'); \
	fi; \
	for tag_commit in $$local_tag_commit $$remote_tag_commit; do \
		[ "$$tag_commit" = "$$release_commit" ] || { echo "Release tag points at the wrong commit: $$tag" >&2; exit 1; }; \
	done; \
	published_version=$$(pnpm view "@migaia/$$package@$$version" version --registry=$(GITHUB_PACKAGES_REGISTRY) 2>/dev/null || true); \
	if [ "$$published_version" = "$$version" ]; then \
		echo "==> @migaia/$$package@$$version already published"; \
	else \
		if [ -n "$$local_tag_commit$$remote_tag_commit" ]; then \
			echo "Release tag exists but registry version is missing: $$tag" >&2; \
			exit 1; \
		fi; \
	package_json="packages/$$package/package.json"; \
	backup=$$(mktemp); \
	cp "$$package_json" "$$backup"; \
	restored=false; \
	restore() { \
		if [ "$$restored" = false ]; then \
			cp "$$backup" "$$package_json"; \
			rm -f "$$backup"; \
			restored=true; \
		fi; \
	}; \
	on_interrupt() { restore; exit 130; }; \
	on_terminate() { restore; exit 143; }; \
	trap restore EXIT; \
	trap on_interrupt INT; \
	trap on_terminate TERM; \
	sed -i.bak '/^[[:space:]]*"private"[[:space:]]*:[[:space:]]*true,[[:space:]]*$$/d' "$$package_json"; \
	rm -f "$$package_json.bak"; \
	echo "==> publishing @migaia/$$package@$$version"; \
	pnpm --filter "./packages/$$package" run release:publish; \
	restore; \
	trap - EXIT INT TERM; \
	fi; \
	if [ -z "$$local_tag_commit" ] && [ -z "$$remote_tag_commit" ]; then \
		echo "==> tagging $$tag"; \
		git tag "$$tag" "$$release_commit"; \
		git push origin "$$tag"; \
	elif [ -z "$$remote_tag_commit" ]; then \
		echo "==> resuming tag push $$tag"; \
		git push origin "$$tag"; \
	fi

# Compatibility entry points. Each concrete target delegates to the same
# package-generic owners, so the package inventory has one source of truth.
$(CHECK_TARGETS): %-check:
	@$(MAKE) release-check PACKAGE=$*

$(PATCH_TARGETS): %-patch:
	@$(MAKE) patch PACKAGE=$*

$(PUBLISH_TARGETS): %-publish:
	@$(MAKE) publish PACKAGE=$*

$(PUBLISHABLE_PACKAGES):
	@$(MAKE) $@-check
	@$(MAKE) $@-patch
	@$(MAKE) $@-publish
