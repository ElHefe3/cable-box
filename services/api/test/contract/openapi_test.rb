require "test_helper"
require "yaml"

# The OpenAPI document in contracts/ and the Rails routes must describe the same API.
class OpenapiContractTest < ActionDispatch::IntegrationTest
  DOC = YAML.safe_load_file(Rails.root.join("../../contracts/openapi.yaml"))
  # Rails-only routes that are not part of the public contract.
  INTERNAL = [ "GET /up" ].freeze

  def documented
    DOC["paths"].flat_map { |path, ops| ops.keys.map { |verb| "#{verb.upcase} #{path.gsub(/\{(\w+)\}/, ':\1')}" } }.sort
  end

  def routed
    Rails.application.routes.routes.filter_map do |route|
      next unless route.defaults[:controller]&.match?(/\A(health|capabilities|pairing|uploads|items|item_photos|boxes|jobs|job_photos|settings)\z/)

      "#{route.verb} #{route.path.spec.to_s.sub('(.:format)', '')}"
    end.sort - INTERNAL
  end

  test "every route is documented and every documented operation is routed" do
    assert_equal routed, documented
  end

  test "every operation declares its security and error shape" do
    DOC["paths"].each do |path, ops|
      ops.each do |verb, op|
        next if path == "/health"

        assert op["security"] || DOC["security"], "#{verb} #{path} has no security"
        assert op["responses"].keys.any? { _1.to_s.start_with?("4") }, "#{verb} #{path} documents no error response"
      end
    end
  end

  test "the identification result is the contract schema" do
    ref = DOC.dig("components", "schemas", "IdentificationResult", "$ref")
    assert_equal "schemas/identification-result.schema.json", ref
  end

  test "real responses match the documented schemas" do
    resolver = ->(uri) { JSON.parse(Rails.root.join("../../contracts", uri.path.delete_prefix("/").delete_prefix("schema/")).read) }
    oas = JSONSchemer.openapi(DOC, ref_resolver: resolver)
    check = ->(name, body) { assert oas.ref("#/components/schemas/#{name}").valid?(body), "#{name}: #{body}" }
    post "/uploads", params: PNG, headers: device.merge("Idempotency-Key" => "k1", "X-Content-SHA256" => Digest::SHA256.hexdigest(PNG), "Content-Type" => "image/png")
    check.call("Upload", response.parsed_body)
    get "/items", headers: device
    response.parsed_body["items"].each { check.call("Item", _1) }
    get "/health"
    check.call("Health", response.parsed_body)
    get "/jobs/#{SecureRandom.uuid}", headers: device
    check.call("Error", response.parsed_body)
  end
end
