require "test_helper"

class BoxesAndItemsTest < ActionDispatch::IntegrationTest
  JSON_HEADERS = { "Content-Type" => "application/json" }.freeze

  def json(path, method: :post, body: {}, headers: device)
    public_send(method, path, params: body.to_json, headers: headers.merge(JSON_HEADERS))
  end

  def new_item
    upload
    response.parsed_body["id"]
  end

  test "creating a box assigns a unique short code from the ADR 0004 alphabet" do
    json "/boxes", body: { label: "Desk cables", description: "USB and HDMI" }
    assert_response :created
    box = response.parsed_body
    assert_match(/\ABOX-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}\z/, box["code"])
    assert_equal "Desk cables", box["label"]
    assert_equal [], box["item_ids"]

    json "/boxes", body: { label: "Workshop" }
    refute_equal box["code"], response.parsed_body["code"]
  end

  test "the code never changes when the box is renamed" do
    json "/boxes", body: { label: "A" }
    box = response.parsed_body
    json "/boxes/#{box['id']}", method: :patch, body: { label: "B" }
    assert_response :success
    assert_equal "B", response.parsed_body["label"]
    assert_equal box["code"], response.parsed_body["code"]
  end

  test "a code collision is retried" do
    Box.create!(label: "Taken", code: "BOX-AAAA")
    sequence = %w[AAAA BBBB]
    original = Box.method(:random_suffix)
    Box.define_singleton_method(:random_suffix) { sequence.shift }
    begin
      json "/boxes", body: { label: "New" }
    ensure
      Box.define_singleton_method(:random_suffix, original)
    end
    assert_equal "BOX-BBBB", response.parsed_body["code"]
  end

  test "boxes can be found by code and listed" do
    json "/boxes", body: { label: "Desk cables" }
    code = response.parsed_body["code"]
    get "/boxes", params: { code: code.downcase }, headers: device
    assert_equal [ code ], response.parsed_body["boxes"].map { _1["code"] }
    get "/boxes", headers: device
    assert_equal 1, response.parsed_body["boxes"].size
  end

  test "an item moves into a box, between boxes and out again" do
    item_id = new_item
    json "/boxes", body: { label: "A" }
    a = response.parsed_body
    json "/boxes", body: { label: "B" }
    b = response.parsed_body

    json "/items/#{item_id}", method: :patch, body: { box_id: a["id"] }
    assert_equal a["id"], response.parsed_body["box_id"]
    json "/items/#{item_id}", method: :patch, body: { box_id: b["id"] }
    get "/boxes/#{a['id']}", headers: device
    assert_equal [], response.parsed_body["item_ids"]
    get "/boxes/#{b['id']}", headers: device
    assert_equal [ item_id ], response.parsed_body["item_ids"]
    json "/items/#{item_id}", method: :patch, body: { box_id: nil }
    assert_nil response.parsed_body["box_id"]
  end

  test "disposition is separate from identification and never changes the result" do
    item_id = new_item
    post "/jobs/claim", headers: agent
    job_id = response.parsed_body["id"]
    result = { job_id: job_id, status: "identified", recommendation: { action: "recycle", reason: "Split jacket." } }
    json "/jobs/#{job_id}/result", body: result, headers: agent

    json "/items/#{item_id}", method: :patch, body: { disposition: "keep", name: "Desk USB" }
    assert_response :success
    assert_equal "keep", response.parsed_body["disposition"]
    assert_equal "Desk USB", response.parsed_body["name"]
    assert_equal "recycle", response.parsed_body.dig("result", "recommendation", "action")
  end

  test "bad values are rejected" do
    item_id = new_item
    json "/items/#{item_id}", method: :patch, body: { disposition: "burn" }
    assert_response :unprocessable_entity
    json "/items/#{item_id}", method: :patch, body: { box_id: SecureRandom.uuid }
    assert_response :unprocessable_entity
  end

  test "a box_id that is not a uuid, or is structured data, never causes a server error" do
    item_id = new_item
    json "/items/#{item_id}", method: :patch, body: { box_id: "not-a-uuid" }
    assert_response :unprocessable_entity
    json "/items/#{item_id}", method: :patch, body: { box_id: "1 OR 1=1" }
    assert_response :unprocessable_entity
    json "/items/#{item_id}", method: :patch, body: { box_id: { "id" => "x" } }
    assert_response :success, "a nested value is filtered out by strong parameters and ignored"
    assert_nil response.parsed_body["box_id"]
  end

  test "deleting an item removes it and its job" do
    item_id = new_item
    assert_difference [ "Item.count", "Job.count" ], -1 do
      delete "/items/#{item_id}", headers: device
    end
    assert_response :no_content
    get "/items/#{item_id}", headers: device
    assert_response :not_found
  end

  test "an agent token cannot edit items or boxes" do
    item_id = new_item
    json "/items/#{item_id}", method: :patch, body: { name: "x" }, headers: agent
    assert_response :forbidden
    json "/boxes", body: { label: "x" }, headers: agent
    assert_response :forbidden
    delete "/items/#{item_id}", headers: agent
    assert_response :forbidden
  end

  test "an agent token can read boxes and items but not change them" do
    json "/boxes", body: { label: "Desk cables" }
    box = response.parsed_body
    get "/boxes", headers: agent
    assert_response :ok
    assert_equal [ box["id"] ], response.parsed_body["boxes"].map { |b| b["id"] }
    get "/boxes", params: { code: box["code"] }, headers: agent
    assert_equal [ box["id"] ], response.parsed_body["boxes"].map { |b| b["id"] }
    get "/boxes/#{box['id']}", headers: agent
    assert_response :ok
    json "/boxes/#{box['id']}", method: :patch, body: { label: "x" }, headers: agent
    assert_response :forbidden
    delete "/boxes/#{box['id']}", headers: agent
    assert_response :forbidden
  end

  test "deleting a box keeps its items and takes them out of the box" do
    json "/boxes", body: { label: "Garage" }
    box = response.parsed_body
    item_id = new_item
    json "/items/#{item_id}", method: :patch, body: { box_id: box["id"] }
    assert_response :success

    delete "/boxes/#{box['id']}", headers: device
    assert_response :no_content
    get "/boxes/#{box['id']}", headers: device
    assert_response :not_found
    get "/items/#{item_id}", headers: device
    assert_response :success
    assert_nil response.parsed_body["box_id"]
  end

  test "deleting a box needs a phone token and a real box" do
    json "/boxes", body: { label: "Shelf" }
    id = response.parsed_body["id"]
    delete "/boxes/#{id}", headers: agent
    assert_response :forbidden
    delete "/boxes/#{id}"
    assert_response :unauthorized
    delete "/boxes/#{SecureRandom.uuid}", headers: device
    assert_response :not_found
  end

  test "the owner can decide keep, sell, donate, recycle or discard, and nothing else" do
    upload
    id = response.parsed_body["id"]
    %w[keep sell donate recycle discard undecided].each do |value|
      patch "/items/#{id}", params: { disposition: value }.to_json, headers: device.merge("Content-Type" => "application/json")
      assert_response :success, value
      assert_equal value, response.parsed_body["disposition"]
    end
    patch "/items/#{id}", params: { disposition: "list_on_marketplace" }.to_json, headers: device.merge("Content-Type" => "application/json")
    assert_response :unprocessable_entity
  end

  test "the owner can confirm a review and reopen it, but not set other statuses" do
    upload
    id = response.parsed_body["id"]
    json = device.merge("Content-Type" => "application/json")
    patch "/items/#{id}", params: { status: "confirmed", disposition: "keep" }.to_json, headers: json
    assert_response :success
    assert_equal %w[confirmed keep], response.parsed_body.values_at("status", "disposition")
    patch "/items/#{id}", params: { status: "needs_review" }.to_json, headers: json
    assert_equal "needs_review", response.parsed_body["status"]
    patch "/items/#{id}", params: { status: "identification_failed" }.to_json, headers: json
    assert_response :unprocessable_entity
  end
end
