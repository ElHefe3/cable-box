require "test_helper"

class ItemPhotosTest < ActionDispatch::IntegrationTest
  JSON_HEADERS = { "Content-Type" => "application/json" }.freeze
  OTHER = PNG + "second".b

  def add_photo(item_id, body: OTHER, key: SecureRandom.uuid, sha: Digest::SHA256.hexdigest(body), headers: device)
    post "/items/#{item_id}/photos", params: body, headers: headers.merge(
      "Idempotency-Key" => key, "X-Content-SHA256" => sha, "Content-Type" => "image/png"
    )
  end

  test "a manual item can be created without a photo and starts without a job" do
    post "/items", params: { name: "Mystery lead", notes: "from the shed", cable_type: "power" }.to_json, headers: device.merge(JSON_HEADERS)
    assert_response :created
    body = response.parsed_body
    assert_equal "Mystery lead", body["name"]
    assert_equal "draft", body["status"]
    assert_equal "undecided", body["disposition"]
    assert_nil body["job_id"]
    assert_equal 0, body["photo_count"]
    assert_no_difference "Job.count" do
      get "/items/#{body['id']}", headers: device
    end
  end

  test "only a phone can create items by hand" do
    post "/items", params: { name: "x" }.to_json, headers: agent.merge(JSON_HEADERS)
    assert_response :forbidden
  end

  test "more photos can be added to an item, once per idempotency key" do
    upload
    item_id = response.parsed_body["id"]
    key = SecureRandom.uuid
    add_photo(item_id, key: key)
    assert_response :created
    photo = response.parsed_body
    assert_equal Digest::SHA256.hexdigest(OTHER), photo["sha256"]

    assert_no_difference [ "ItemPhoto.count", "ActiveStorage::Blob.count" ] do
      add_photo(item_id, key: key)
    end
    assert_response :ok
    assert_equal photo["id"], response.parsed_body["id"]

    get "/items/#{item_id}", headers: device
    assert_equal 2, response.parsed_body["photo_count"]
    assert_equal 1, response.parsed_body["extra_photo_ids"].size
  end

  test "an extra photo can be fetched by the phone and by an agent through the job" do
    upload
    item_id = response.parsed_body["id"]
    add_photo(item_id)
    photo_id = response.parsed_body["id"]

    get "/items/#{item_id}/photos/#{photo_id}", headers: device
    assert_response :success
    assert_equal OTHER, response.body.b

    job_id = Item.find(item_id).job.id
    get "/jobs/#{job_id}", headers: agent
    assert_equal [ photo_id ], response.parsed_body["extra_photo_ids"]
    get "/jobs/#{job_id}/photos/#{photo_id}", headers: agent
    assert_equal OTHER, response.body.b
    get "/jobs/#{job_id}/photos/#{photo_id}", headers: device
    assert_response :forbidden
  end

  test "bad hashes and non-images are refused" do
    upload
    item_id = response.parsed_body["id"]
    add_photo(item_id, sha: "0" * 64)
    assert_response :unprocessable_entity
    add_photo(item_id, body: "not an image")
    assert_response :unsupported_media_type
    add_photo(SecureRandom.uuid)
    assert_response :not_found
  end

  test "a new photo sends a needs-human or failed identification back to the queue" do
    upload
    item_id = response.parsed_body["id"]
    post "/jobs/claim", headers: agent
    job_id = response.parsed_body["id"]
    result = { job_id: job_id, status: "needs_human", needs_human_reason: "Check the other connector" }
    post "/jobs/#{job_id}/result", params: result.to_json, headers: agent.merge(JSON_HEADERS)
    assert_equal "needs_human", Job.find(job_id).status

    add_photo(item_id)
    job = Job.find(job_id)
    assert_equal "queued", job.status
    assert_equal 0, job.attempts
    assert_equal "draft", job.item.status
  end

  test "a finished identification is left alone when a photo is added" do
    upload
    item_id = response.parsed_body["id"]
    post "/jobs/claim", headers: agent
    job_id = response.parsed_body["id"]
    post "/jobs/#{job_id}/result", params: { job_id: job_id, status: "identified" }.to_json, headers: agent.merge(JSON_HEADERS)
    add_photo(item_id)
    assert_equal "identified", Job.find(job_id).status
  end

  test "deleting an item removes its extra photos" do
    upload
    item_id = response.parsed_body["id"]
    add_photo(item_id)
    assert_difference "ItemPhoto.count", -1 do
      delete "/items/#{item_id}", headers: device
    end
  end
end
