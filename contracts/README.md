# contracts

The source of truth for how the phone, API and MCP server talk: an OpenAPI document and JSON Schemas, including the identification result. Rails validates against it, the phone's Rust types are generated from it, and MCP tool schemas reference it.

## Contents

| Path | What |
| --- | --- |
| `schemas/identification-result.schema.json` | What an agent returns for a job. Only `job_id` and `status` are required; unknown is a valid answer for every fact. |
| `examples/identification-result.example.json` | A valid example, checked by the contract test. |

The OpenAPI document is still to come (`decl-blr.30`).

## Test

`services/api/test/contract/` validates the examples and rejects bad documents against the schemas here. See `services/api/README.md` for how to run it.
