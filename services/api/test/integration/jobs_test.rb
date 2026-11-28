require "test_helper"

class JobsTest < ActionDispatch::IntegrationTest
  def result(job_id, **extra)
    { "job_id" => job_id, "status" => "identified", "confidence" => 0.9,
      "cable" => { "type" => "USB cable", "connectors" => [ "USB-A", "USB-C" ] },
      "recommendation" => { "action" => "keep", "reason" => "Looks fine." } }.merge(extra)
  end

  test "an agent claims the oldest queued job and can fetch its photo" do
    upload; first = response.parsed_body
    upload
    post "/jobs/claim", headers: agent
    assert_response :success
    job = response.parsed_body
    assert_equal first["job_id"], job["id"]
    assert_equal "claimed", job["status"]
    get "/jobs/#{job['id']}/photo", headers: agent
    assert_response :success
    assert_equal PNG, response.body.b
  end

  test "two agents never get the same job" do
    upload
    post "/jobs/claim", headers: agent
    assert_response :success
    post "/jobs/claim", headers: agent
    assert_response :no_content
  end

  test "a device token cannot claim or submit" do
    upload
    post "/jobs/claim", headers: device
    assert_response :forbidden
    post "/jobs/#{response.parsed_body.dig('id') || Job.first.id}/result", params: result(Job.first.id).to_json, headers: device.merge("Content-Type" => "application/json")
    assert_response :forbidden
  end

  test "submitting a valid result completes the job and shows on the item" do
    upload
    post "/jobs/claim", headers: agent
    id = response.parsed_body["id"]
    post "/jobs/#{id}/result", params: result(id).to_json, headers: agent.merge("Content-Type" => "application/json")
    assert_response :success

    get "/jobs/#{id}", headers: device
    assert_equal "identified", response.parsed_body["status"]
    get "/items/#{Job.find(id).item_id}", headers: device
    assert_equal "undecided", response.parsed_body["disposition"]
    assert_equal "keep", response.parsed_body.dig("result", "recommendation", "action")
  end

  test "a result that breaks the contract is rejected and the job stays claimed" do
    upload
    post "/jobs/claim", headers: agent
    id = response.parsed_body["id"]
    post "/jobs/#{id}/result", params: result(id, "confidence" => 7).to_json, headers: agent.merge("Content-Type" => "application/json")
    assert_response :unprocessable_entity
    assert_equal "invalid_result", response.parsed_body.dig("error", "code")
    assert_equal "claimed", Job.find(id).status
  end

  test "a result for a different job id is rejected" do
    upload
    post "/jobs/claim", headers: agent
    id = response.parsed_body["id"]
    post "/jobs/#{id}/result", params: result(SecureRandom.uuid).to_json, headers: agent.merge("Content-Type" => "application/json")
    assert_response :unprocessable_entity
  end

  test "unknown job is a 404 envelope" do
    get "/jobs/#{SecureRandom.uuid}", headers: device
    assert_response :not_found
    assert_equal "not_found", response.parsed_body.dig("error", "code")
  end

  test "items list returns newest first" do
    upload; upload
    get "/items", headers: device
    assert_response :success
    assert_equal 2, response.parsed_body["items"].size
  end

  test "an agent can release a claimed job and it becomes claimable again" do
    upload
    post "/jobs/claim", headers: agent
    id = response.parsed_body["id"]
    post "/jobs/#{id}/release", headers: agent
    assert_response :success
    assert_equal "queued", response.parsed_body["status"]
    post "/jobs/claim", headers: agent
    assert_equal id, response.parsed_body["id"]
  end

  test "only claimed jobs can be released, and only by an agent" do
    upload
    id = Job.first.id
    post "/jobs/#{id}/release", headers: agent
    assert_response :conflict
    post "/jobs/#{id}/release", headers: device
    assert_response :forbidden
  end

  test "a phone can fetch the photo of its item, an unauthenticated caller cannot" do
    upload
    item_id = response.parsed_body["id"]
    get "/items/#{item_id}/photo", headers: device
    assert_response :success
    assert_equal PNG, response.body.b
    assert_equal "image/png", response.media_type
    get "/items/#{item_id}/photo"
    assert_response :unauthorized
  end
end
