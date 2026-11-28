require "test_helper"

class FailedJobsTest < ActionDispatch::IntegrationTest
  JSON_HEADERS = { "Content-Type" => "application/json" }.freeze

  def claim_one
    post "/jobs/claim", headers: agent
    response.parsed_body
  end

  test "a claim that is never finished goes back to the queue for the next agent" do
    upload
    first = claim_one
    Job.find(first["id"]).update!(claimed_at: 20.minutes.ago)

    second = claim_one
    assert_equal first["id"], second["id"]
    assert_equal 2, Job.find(first["id"]).attempts
  end

  test "a fresh claim is not taken away" do
    upload
    claim_one
    post "/jobs/claim", headers: agent
    assert_response :no_content
  end

  test "after three abandoned claims the job fails with a reason" do
    upload
    3.times do
      job = claim_one
      Job.find(job["id"]).update!(claimed_at: 20.minutes.ago)
    end
    post "/jobs/claim", headers: agent
    assert_response :no_content
    job = Job.first
    assert_equal "failed", job.status
    assert_match(/3 attempts/, job.error)
    assert_equal "identification_failed", job.item.status
  end

  test "an agent can fail a claimed job with a reason, and the phone sees it" do
    upload
    job = claim_one
    post "/jobs/#{job['id']}/fail", params: { reason: "Photo is corrupt" }.to_json, headers: agent.merge(JSON_HEADERS)
    assert_response :success
    assert_equal "failed", response.parsed_body["status"]

    get "/items/#{job['item_id']}", headers: device
    assert_equal "identification_failed", response.parsed_body["status"]
    assert_equal "failed", response.parsed_body["job_status"]
    assert_equal "Photo is corrupt", response.parsed_body["job_error"]
  end

  test "only an agent can fail a job and only a claimed one" do
    upload
    id = Job.first.id
    post "/jobs/#{id}/fail", params: { reason: "x" }.to_json, headers: agent.merge(JSON_HEADERS)
    assert_response :conflict
    post "/jobs/#{id}/fail", params: { reason: "x" }.to_json, headers: device.merge(JSON_HEADERS)
    assert_response :forbidden
  end

  test "the owner can retry a failed job from the phone" do
    upload
    job = claim_one
    post "/jobs/#{job['id']}/fail", params: { reason: "Photo is corrupt" }.to_json, headers: agent.merge(JSON_HEADERS)

    post "/items/#{job['item_id']}/retry", headers: device
    assert_response :success
    body = response.parsed_body
    assert_equal "draft", body["status"]
    assert_equal "queued", body["job_status"]
    assert_nil body["job_error"]
    assert_equal job["id"], claim_one["id"]
  end

  test "retry only applies to failed jobs and only from a phone" do
    upload
    item_id = Item.first.id
    post "/items/#{item_id}/retry", headers: device
    assert_response :conflict
    post "/items/#{item_id}/retry", headers: agent
    assert_response :forbidden
  end
end
