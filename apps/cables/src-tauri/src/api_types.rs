//! Types for the server API, generated at build time from `contracts/generated/api.schema.json`
//! (itself generated from `contracts/openapi.yaml`). Do not hand-edit the shapes: change the
//! contract, run `ruby contracts/tools/bundle.rb`, and rebuild.

typify::import_types!(
    schema = "../../../contracts/generated/api.schema.json",
    derives = [PartialEq],
);

#[cfg(test)]
mod tests {
    use super::*;

    const EXAMPLE: &str = include_str!("../../../../contracts/examples/identification-result.example.json");

    #[test]
    fn the_contract_example_parses_into_the_generated_result_type() {
        let result: IdentificationResult = serde_json::from_str(EXAMPLE).unwrap();
        assert_eq!(result.confidence, Some(0.82));
        assert_eq!(result.status, IdentificationResultStatus::Identified);
        let cable = result.cable.unwrap();
        let connectors: Vec<String> = cable.connectors.iter().map(|c| c.to_string()).collect();
        assert_eq!(connectors, vec!["USB-A", "USB-C"]);
    }

    #[test]
    fn a_result_with_only_job_id_and_status_is_valid() {
        let json = r#"{"job_id":"0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11","status":"needs_human"}"#;
        let result: IdentificationResult = serde_json::from_str(json).unwrap();
        assert_eq!(result.status, IdentificationResultStatus::NeedsHuman);
        assert!(result.cable.is_none() && result.recommendation.is_none());
    }

    #[test]
    fn contract_violations_are_rejected() {
        // Unknown status, and a field the schema does not allow.
        assert!(serde_json::from_str::<IdentificationResult>(
            r#"{"job_id":"0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11","status":"done"}"#
        )
        .is_err());
        assert!(serde_json::from_str::<IdentificationResult>(
            r#"{"job_id":"0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11","status":"identified","surprise":true}"#
        )
        .is_err());
    }

    #[test]
    fn a_server_item_with_a_result_and_a_box_parses() {
        let json = format!(
            r#"{{"id":"0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11","status":"needs_review","disposition":"keep",
                "name":null,"box_id":"1c9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a22","job_id":"2d9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a33",
                "result":{EXAMPLE},"created_at":"2026-11-28T09:00:00Z"}}"#
        );
        let item: Item = serde_json::from_str(&json).unwrap();
        assert_eq!(item.disposition, ItemDisposition::Keep);
        assert!(item.result.is_some());
    }

    #[test]
    fn a_box_and_the_error_envelope_parse() {
        let boxed: Box = serde_json::from_str(
            r#"{"id":"0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11","code":"BOX-5VCD","label":"Desk cables","item_ids":[]}"#,
        )
        .unwrap();
        assert_eq!(boxed.code.to_string(), "BOX-5VCD");
        let err: Error = serde_json::from_str(r#"{"error":{"code":"not_found","message":"Not found"}}"#).unwrap();
        assert_eq!(err.error.code, "not_found");
        // A box code outside the ADR 0004 alphabet is refused.
        assert!(serde_json::from_str::<Box>(
            r#"{"id":"0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11","code":"BOX-0OIL","label":"x","item_ids":[]}"#
        )
        .is_err());
    }
}
