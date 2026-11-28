ENV["RAILS_ENV"] ||= "test"
ENV["API_TOKEN"] = "device-test-token"
ENV["MCP_API_TOKEN"] = "agent-test-token"
require_relative "../config/environment"
require "rails/test_help"

module ApiTestHelper
  PNG = Base64.decode64("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")

  def device = { "Authorization" => "Bearer device-test-token" }
  def agent = { "Authorization" => "Bearer agent-test-token" }

  def upload(key: SecureRandom.uuid, body: PNG, sha: Digest::SHA256.hexdigest(body), headers: device)
    post "/uploads", params: body, headers: headers.merge(
      "Idempotency-Key" => key, "X-Content-SHA256" => sha, "Content-Type" => "image/png"
    )
  end
end

module ActiveSupport
  class TestCase
    parallelize(workers: 1)
    include ApiTestHelper
  end
end
