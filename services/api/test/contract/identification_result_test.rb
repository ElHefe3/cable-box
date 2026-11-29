require "test_helper"
require "json_schemer"

# Contract test: the schema in contracts/ is the source of truth.
class IdentificationResultContractTest < ActiveSupport::TestCase
  CONTRACTS = Rails.root.join("../../contracts")
  SCHEMA = JSONSchemer.schema(CONTRACTS.join("schemas/identification-result.schema.json"))

  def valid?(doc) = SCHEMA.valid?(doc)

  test "the committed example validates" do
    example = JSON.parse(CONTRACTS.join("examples/identification-result.example.json").read)
    assert valid?(example), SCHEMA.validate(example).map { _1["error"] }.join("; ")
  end

  test "only job_id and status are required" do
    assert valid?({ "job_id" => "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", "status" => "needs_human" })
  end

  test "job_id and status are mandatory" do
    refute valid?({ "status" => "identified" })
    refute valid?({ "job_id" => "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11" })
  end

  test "unknown is a valid answer for facts" do
    doc = { "job_id" => "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", "status" => "identified",
            "cable" => { "type" => nil, "connectors" => [], "visible_length_cm" => nil, "likely_standard" => nil } }
    assert valid?(doc)
  end

  test "rejects bad enum, out of range confidence and unknown fields" do
    base = { "job_id" => "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", "status" => "identified" }
    refute valid?(base.merge("status" => "done"))
    refute valid?(base.merge("confidence" => 1.5))
    refute valid?(base.merge("recommendation" => { "action" => "burn" }))
    refute valid?(base.merge("surprise" => true))
  end

  test "the legacy cable example still validates" do
    example = JSON.parse(CONTRACTS.join("examples/identification-result-legacy-cable.example.json").read)
    assert valid?(example), SCHEMA.validate(example).map { _1["error"] }.join("; ")
  end

  test "kind and fields accept any household item and reject bad shapes" do
    base = { "job_id" => "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", "status" => "identified" }
    assert valid?(base.merge("kind" => "Paperback book", "fields" => [
      { "key" => "title", "label" => "Title", "value" => "Dune" },
      { "key" => "pages", "label" => "Pages", "type" => "number", "value" => 412 },
      { "key" => "genre", "label" => "Genre", "type" => "list", "value" => [ "Science fiction" ] },
      { "key" => "isbn", "label" => "ISBN", "value" => nil }
    ]))
    refute valid?(base.merge("fields" => [ { "key" => "Bad Key", "label" => "X" } ]))
    refute valid?(base.merge("fields" => [ { "key" => "a", "label" => "" } ]))
    refute valid?(base.merge("fields" => [ { "key" => "a", "label" => "A", "type" => "blob" } ]))
    refute valid?(base.merge("fields" => [ { "key" => "a", "label" => "A", "extra" => 1 } ]))
    refute valid?(base.merge("fields" => Array.new(21) { |i| { "key" => "k#{i}", "label" => "K" } }))
  end
end
