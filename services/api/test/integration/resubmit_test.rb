require "test_helper"

# The owner can ask the agent to look again, optionally with a hint.
class ResubmitTest < ActionDispatch::IntegrationTest
  JSON_HEADERS = { "Content-Type" => "application/json" }.freeze

  def identified_item
    upload
    item_id = response.parsed_body["id"]
    job_id = response.parsed_body["job_id"]
    post "/jobs/claim", headers: agent
    post "/jobs/#{job_id}/result", params: { "job_id" => job_id, "status" => "identified", "kind" => "Cable" }.to_json, headers: agent.merge(JSON_HEADERS)
    assert_response :success, response.body
    item_id
  end

  def resubmit(id, body = nil, headers: device)
    post "/items/#{id}/resubmit", params: body&.to_json, headers: headers.merge(JSON_HEADERS)
  end

  test "resubmitting with a hint queues the job again and the agent sees the hint" do
    id = identified_item
    resubmit(id, { prompt: "  This is a laptop charger  " })
    assert_response :success
    body = response.parsed_body
    assert_equal "queued", body["job_status"]
    assert_equal "draft", body["status"]
    assert_equal "This is a laptop charger", body["job_prompt"]
    assert_equal "Cable", body["result"]["kind"], "the earlier result stays until a new one arrives"

    post "/jobs/claim", headers: agent
    assert_equal "This is a laptop charger", response.parsed_body["prompt"]
    assert_equal 1, response.parsed_body["attempts"]
  end

  test "the hint is optional and a new resubmit replaces the old hint" do
    id = identified_item
    resubmit(id, { prompt: "first" })
    post "/jobs/claim", headers: agent
    job_id = response.parsed_body["id"]
    post "/jobs/#{job_id}/result", params: { "job_id" => job_id, "status" => "needs_human" }.to_json, headers: agent.merge(JSON_HEADERS)
    resubmit(id)
    assert_response :success
    assert_nil response.parsed_body["job_prompt"]
  end

  test "a failed job can be resubmitted too" do
    id = identified_item
    job = Item.find(id).job
    job.update!(status: "failed", error: "x")
    resubmit(id, { prompt: "try the other side" })
    assert_response :success
    assert_nil response.parsed_body["job_error"]
  end

  test "it cannot be resubmitted while waiting or being worked on" do
    upload
    id = response.parsed_body["id"]
    resubmit(id)
    assert_response :conflict
    assert_equal "in_progress", response.parsed_body.dig("error", "code")
    post "/jobs/claim", headers: agent
    resubmit(id)
    assert_response :conflict
  end

  test "an item without a photo has nothing to resubmit" do
    post "/items", params: { name: "By hand" }.to_json, headers: device.merge(JSON_HEADERS)
    resubmit(response.parsed_body["id"])
    assert_response :conflict
    assert_equal "no_job", response.parsed_body.dig("error", "code")
  end

  test "a hint over 500 characters is refused" do
    id = identified_item
    resubmit(id, { prompt: "x" * 501 })
    assert_response :unprocessable_entity
    resubmit(id, { prompt: "x" * 500 })
    assert_response :success
  end

  test "only a phone can resubmit" do
    id = identified_item
    resubmit(id, nil, headers: agent)
    assert_response :forbidden
  end
end
