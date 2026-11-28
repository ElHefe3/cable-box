require "test_helper"

class CapabilitiesTest < ActionDispatch::IntegrationTest
  test "GET /capabilities needs a token" do
    get "/capabilities"
    assert_response :unauthorized
  end

  test "it reports the service, versions and what the API can do, to a phone or an agent" do
    [ device, agent ].each do |headers|
      get "/capabilities", headers: headers
      assert_response :success
      body = response.parsed_body
      assert_equal "cables-api", body["service"]
      assert_equal Cables::VERSION, body["version"]
      assert_equal 1, body["api_version"]
      assert_equal %w[boxes items jobs pairing uploads], body["features"].sort
      assert_kind_of Integer, body["max_upload_bytes"]
    end
  end
end
