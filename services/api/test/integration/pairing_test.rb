require "test_helper"

class PairingTest < ActionDispatch::IntegrationTest
  def redeem(code, name: "Test phone")
    post "/pairing/redeem", params: { code: code, name: name }.to_json, headers: { "Content-Type" => "application/json" }
  end

  test "a one-time code is exchanged for a device token that works" do
    code = PairingCode.issue
    redeem(code)
    assert_response :created
    token = response.parsed_body["token"]
    assert_operator token.length, :>=, 32
    assert_equal 1, Device.count

    get "/items", headers: { "Authorization" => "Bearer #{token}" }
    assert_response :success
  end

  test "the code works once" do
    code = PairingCode.issue
    redeem(code)
    redeem(code)
    assert_response :unauthorized
    assert_equal 1, Device.count
  end

  test "an expired or unknown code is rejected" do
    code = PairingCode.issue(ttl: -1.minute)
    redeem(code)
    assert_response :unauthorized
    redeem("NOPE0000")
    assert_response :unauthorized
  end

  test "codes and tokens are stored only as digests" do
    code = PairingCode.issue
    redeem(code)
    token = response.parsed_body["token"]
    assert_nil PairingCode.find_by(code_digest: code)
    assert_nil Device.find_by(token_digest: token)
    assert_equal Device.digest(token), Device.first.token_digest
  end

  test "a revoked device is locked out immediately" do
    code = PairingCode.issue
    redeem(code)
    token = response.parsed_body["token"]
    Device.first.revoke!
    get "/items", headers: { "Authorization" => "Bearer #{token}" }
    assert_response :unauthorized
  end

  test "using a token records when the device was last seen" do
    code = PairingCode.issue
    redeem(code)
    get "/items", headers: { "Authorization" => "Bearer #{response.parsed_body['token']}" }
    assert_not_nil Device.first.last_seen_at
  end
end
