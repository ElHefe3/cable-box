require "test_helper"

class HealthTest < ActionDispatch::IntegrationTest
  test "GET /health returns service and version without auth" do
    get "/health"

    assert_response :success
    body = response.parsed_body
    assert_equal "cables-api", body["service"]
    assert_equal Cables::VERSION, body["version"]
    assert_equal "ok", body["status"]
  end
end
