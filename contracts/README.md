# contracts

The source of truth for how the phone, API and MCP server talk: an OpenAPI document and JSON Schemas, including the identification result. Rails validates against it, the phone's Rust types are generated from it, and MCP tool schemas reference it.

## Contents

| Path | What |
| --- | --- |
| `schemas/identification-result.schema.json` | What an agent returns for a job. Only `job_id` and `status` are required; unknown is a valid answer for every fact. |
| `openapi.yaml` | The HTTP API: paths, auth, error envelope. References the schema above. |
| `generated/api.schema.json` | Generated. JSON Schema bundle of the OpenAPI components, input to the Rust type generation. |
| `tools/bundle.rb` | Builds the bundle. |
| `examples/identification-result.example.json` | A valid example, checked by the contract test. |

`openapi.yaml` describes the API (uploads, pairing, items, boxes, jobs). Routes and real responses are checked against it by `services/api/test/contract/openapi_test.rb`.

## Generated types

`ruby contracts/tools/bundle.rb` turns the component schemas into one JSON Schema, `generated/api.schema.json`. The phone core generates its Rust types from that file at build time (`apps/cables/src-tauri/src/api_types.rs`, using typify) and tests that the contract examples parse. A Rails test fails if the committed bundle is out of date, so a change to `openapi.yaml` means running the script and committing the result.

## Test

`services/api/test/contract/` validates the examples and rejects bad documents against the schemas here. See `services/api/README.md` for how to run it.
