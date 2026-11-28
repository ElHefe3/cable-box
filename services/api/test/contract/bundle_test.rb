require "test_helper"
require Rails.root.join("../../contracts/tools/bundle.rb")

# The generated JSON Schema bundle (used to generate the phone's Rust types) must match openapi.yaml.
class BundleContractTest < ActiveSupport::TestCase
  test "the committed bundle is up to date with openapi.yaml" do
    committed = JSON.parse(Rails.root.join("../../contracts/generated/api.schema.json").read)
    assert_equal ContractBundle.build, committed,
                 "Run: ruby contracts/tools/bundle.rb   (regenerates contracts/generated/api.schema.json)"
  end

  test "every component schema is bundled and refs point inside the bundle" do
    bundle = ContractBundle.build
    doc = YAML.safe_load_file(Rails.root.join("../../contracts/openapi.yaml"))
    assert_equal doc["components"]["schemas"].keys.sort, bundle["definitions"].keys.sort
    refs = bundle.to_json.scan(/"\$ref":"([^"]+)"/).flatten
    assert refs.all? { _1.start_with?("#/definitions/") }, refs.reject { _1.start_with?("#/definitions/") }.inspect
  end
end
