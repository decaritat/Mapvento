# Domain Docs

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or **`GLOSSARY-MAP.md`** if it exists; read the glossary relevant to the topic.
- **`docs/adr/`**: read ADRs that touch the area. Also check `src/<context>/docs/adr/` if the repo later becomes multi-context.

If these files do not exist, proceed silently. The domain-modeling skill creates them lazily when terms or decisions are resolved.

## File structure

Use a single-context layout: root `GLOSSARY.md` and `docs/adr/`.

## Use the glossary's vocabulary

Use defined domain terms in issues, proposals, and tests. If a needed concept is missing, note it for domain modeling rather than inventing a competing term.

## Flag ADR conflicts

Surface any contradiction with an existing ADR rather than silently overriding it.
