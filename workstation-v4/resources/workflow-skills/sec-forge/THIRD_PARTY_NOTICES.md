# Third-Party Notices (`sec-forge/supplements`)

`sec-forge/supplements/` integrates adapted open-source skill documentation and helper scripts under the MIT License:

1. **REA (`morluto/rea`)**
   - Upstream Repository: https://github.com/morluto/rea
   - Pinned Commit: `833136507dd79d959340b09862a53af344e4f1b3` (v6.7.0)
   - License: MIT (`supplements/LICENSE.rea.txt`)
   - Adapted Scope: `supplements/rea-reverse/` (`SKILL.md` and `references/*.md`, adapted to disable unsolicited `npx -y` downloads and align with `sec-forge` direct execution).

2. **reverse-skill (`zhaoxuya520/reverse-skill`)**
   - Upstream Repository: https://github.com/zhaoxuya520/reverse-skill
   - Pinned Commit: `cab634bd855fc287f6e420c1f36fd1a6b9245960` (v1.0.1)
   - License: MIT (`supplements/LICENSE.reverse-skill.txt`; GPL-3.0 `CTF-Sandbox-Orchestrator` sidecar is excluded)
   - Adapted Scope: `supplements/` domain modules and `supplements/ops/` references, adapted to remove blocking `case-init` / `tool-index` / `precedent` startup gates and make helper scripts self-contained.

3. **Seep Reverse Lab (`angusdevgo/seep-reverse-lab`)**
   - Reference: https://github.com/angusdevgo/seep-reverse-lab
   - Upstream license: GPL-3.0 (reference copy: `references/LICENSE.seep-reference.txt`).
   - Integration: tool discovery, bounded evidence views and troubleshooting concepts were reviewed. `scripts/evidence.py` is a new standard-library implementation; the upstream MCP server, runtime, prompts and payloads are not shipped.
