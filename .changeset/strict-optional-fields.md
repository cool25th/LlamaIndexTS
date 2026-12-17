---
"@llamaindex/core": patch
"@llamaindex/openai": patch
---

Fix structured outputs with optional Zod fields: the JSON schema sent with `strict: true` now lists every property as required (optional fields become nullable), so providers such as OpenAI and Groq no longer reject schemas with optional properties.
