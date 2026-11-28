require "test_helper"

class UploadsTest < ActionDispatch::IntegrationTest
  test "rejects requests without a valid bearer token" do
    upload(headers: {})
    assert_response :unauthorized
    assert_equal "unauthorized", response.parsed_body.dig("error", "code")

    upload(headers: { "Authorization" => "Bearer nope" })
    assert_response :unauthorized
  end

  test "stores the photo, creates an item and a queued job, and echoes the hash" do
    sha = Digest::SHA256.hexdigest(PNG)
    assert_difference [ "Item.count", "Job.count" ], 1 do
      upload
    end
    assert_response :created
    body = response.parsed_body
    assert_equal sha, body["sha256"]
    item = Item.find(body["id"])
    assert item.photo.attached?
    assert_equal "queued", item.job.status
    assert_equal body["job_id"], item.job.id
  end

  test "the same idempotency key stores the photo once" do
    key = SecureRandom.uuid
    upload(key: key)
    first = response.parsed_body
    assert_no_difference [ "Item.count", "Job.count", "ActiveStorage::Blob.count" ] do
      upload(key: key)
    end
    assert_response :ok
    assert_equal first["id"], response.parsed_body["id"]
  end

  test "rejects a body that does not match the declared hash" do
    assert_no_difference "Item.count" do
      upload(sha: "0" * 64)
    end
    assert_response :unprocessable_entity
    assert_equal "hash_mismatch", response.parsed_body.dig("error", "code")
  end

  test "rejects a missing idempotency key" do
    post "/uploads", params: PNG, headers: device.merge("X-Content-SHA256" => Digest::SHA256.hexdigest(PNG), "Content-Type" => "image/png")
    assert_response :bad_request
  end

  test "rejects bodies that are not images" do
    upload(body: "not an image")
    assert_response :unsupported_media_type
  end

  test "a photo above the advertised limit is refused" do
    big = PNG + ("0".b * CapabilitiesController::MAX_UPLOAD_BYTES)
    assert_no_difference "Item.count" do
      upload(body: big)
    end
    assert_response :payload_too_large
    assert_equal "too_large", response.parsed_body.dig("error", "code")
  end
end
