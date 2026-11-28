# contracts

The source of truth for how the phone, API and MCP server talk: an OpenAPI document and JSON Schemas, including the identification result. Rails validates against it, the phone's Rust types are generated from it, and MCP tool schemas reference it.

## Contents

| Path | What |
| --- | --- |
| `schemas/identification-result.schema.json` | What an agent returns for a job. Only `job_id` and `status` are required; unknown is a valid answer for every fact. |
| `openapi.yaml` | The HTTP API: paths, auth, error envelope. References the schema above. |
| `examples/identification-result.example.json` | A valid example, checked by the contract test. |

`openapi.yaml` describes the tracer-bullet API (uploads, items, jobs). Routes and real responses are checked against it by `services/api/test/contract/openapi_test.rb`. Generated phone types are still to come (`decl-blr.30`).

## Test

`services/api/test/contract/` validates the examples and rejects bad documents against the schemas here. See `services/api/README.md` for how to run it.
