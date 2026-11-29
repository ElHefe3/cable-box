require "test_helper"

# Items are any household item: the agent names the kind and chooses the fields, the owner corrects and adds.
class ItemFieldsTest < ActionDispatch::IntegrationTest
  JSON_HEADERS = { "Content-Type" => "application/json" }.freeze

  def patch_item(id, body) = patch("/items/#{id}", params: body.to_json, headers: device.merge(JSON_HEADERS))

  def identified_item(result_extra)
    upload
    item_id = response.parsed_body["id"]
    job_id = response.parsed_body["job_id"]
    post "/jobs/claim", headers: agent
    post "/jobs/#{job_id}/result", params: { "job_id" => job_id, "status" => "identified" }.merge(result_extra).to_json,
                                   headers: agent.merge(JSON_HEADERS)
    assert_response :success, response.body
    item_id
  end

  FIELDS = [
    { "key" => "brand", "label" => "Brand", "value" => "Sony" },
    { "key" => "length", "label" => "Length", "type" => "number", "value" => 2.5, "unit" => "m" },
    { "key" => "ends", "label" => "Ends", "type" => "list", "value" => %w[XLR XLR] }
  ].freeze

  test "the agent's kind and fields are shown on the item" do
    id = identified_item("kind" => "Microphone cable", "fields" => FIELDS)
    get "/items/#{id}", headers: device
    item = response.parsed_body
    assert_equal "Microphone cable", item["kind"]
    assert_equal %w[brand length ends], item["fields"].map { _1["key"] }
    assert_equal [ "ai" ], item["fields"].map { _1["source"] }.uniq
  end

  test "a result with an unknown field type or a bad key is rejected" do
    upload
    job_id = response.parsed_body["job_id"]
    post "/jobs/claim", headers: agent
    bad = { "job_id" => job_id, "status" => "identified", "fields" => [ { "key" => "Bad Key", "label" => "X" } ] }
    post "/jobs/#{job_id}/result", params: bad.to_json, headers: agent.merge(JSON_HEADERS)
    assert_response :unprocessable_entity
  end

  test "owner edits replace an agent field by key and add new ones, and the result is untouched" do
    id = identified_item("kind" => "Remote", "fields" => FIELDS)
    patch_item id, { "kind" => "TV remote", "fields" => [
      { "key" => "brand", "label" => "Brand", "value" => "Samsung" },
      { "key" => "batteries", "label" => "Batteries", "value" => "2 x AAA" }
    ] }
    assert_response :success, response.body
    item = response.parsed_body
    assert_equal "TV remote", item["kind"]
    assert_equal %w[brand length ends batteries], item["fields"].map { _1["key"] }
    assert_equal %w[owner ai ai owner], item["fields"].map { _1["source"] }
    assert_equal "Samsung", item["fields"].first["value"]
    assert_equal "Remote", item["result"]["kind"], "the agent's own result is never rewritten"
    assert_equal "Sony", item["result"]["fields"].first["value"]
  end

  test "a later result from the agent never overwrites what the owner confirmed" do
    id = identified_item("kind" => "Remote", "fields" => FIELDS)
    patch_item id, { "kind" => "TV remote", "fields" => [ { "key" => "brand", "label" => "Brand", "value" => "Samsung" } ] }
    job = Item.find(id).job
    job.update!(status: "claimed")   # a new photo or a retry sent the job around again
    again = { "job_id" => job.id, "status" => "identified", "kind" => "Remote control",
              "fields" => [ { "key" => "brand", "label" => "Brand", "value" => "LG" }, { "key" => "model", "label" => "Model", "value" => "AKB75095307" } ] }
    post "/jobs/#{job.id}/result", params: again.to_json, headers: agent.merge(JSON_HEADERS)
    assert_response :success, response.body
    get "/items/#{id}", headers: device
    item = response.parsed_body
    assert_equal "TV remote", item["kind"], "the owner's kind wins"
    brand = item["fields"].find { _1["key"] == "brand" }
    assert_equal [ "Samsung", "owner" ], brand.values_at("value", "source")
    assert_equal [ "AKB75095307", "ai" ], item["fields"].find { _1["key"] == "model" }.values_at("value", "source"), "new agent facts still appear"
    assert_equal "LG", item["result"]["fields"].first["value"], "the new result is kept as the agent's view"
  end

  test "sending the fields back as they were read does not break and an empty list clears the edits" do
    id = identified_item("fields" => FIELDS)
    get "/items/#{id}", headers: device
    patch_item id, { "fields" => response.parsed_body["fields"] }
    assert_response :success, response.body
    patch_item id, { "fields" => [] }
    assert_response :success
    assert_equal [ "ai" ], response.parsed_body["fields"].map { _1["source"] }.uniq
  end

  test "bad owner fields are refused with a message" do
    id = identified_item("fields" => FIELDS)
    [ [ { "key" => "x", "label" => "X" }, { "key" => "x", "label" => "Y" } ], [ { "key" => "UP", "label" => "X" } ], [ { "key" => "ok" } ], "nope" ].each do |bad|
      patch_item id, { "fields" => bad }
      assert_response :unprocessable_entity, bad.inspect
    end
  end

  test "an older result with a cable object still reads as kind and fields" do
    id = identified_item("cable" => { "type" => "USB cable", "connectors" => %w[USB-A USB-C], "visible_length_cm" => 100, "likely_standard" => "USB 2.0" })
    get "/items/#{id}", headers: device
    item = response.parsed_body
    assert_equal "USB cable", item["kind"]
    assert_equal %w[connectors length standard], item["fields"].map { _1["key"] }
    assert_equal "cm", item["fields"][1]["unit"]
  end

  test "search finds the kind and the fields" do
    id = identified_item("kind" => "Camera remote", "fields" => [ { "key" => "model", "label" => "Model", "value" => "PTZ-77" } ])
    other = identified_item("kind" => "Book")
    [ "PTZ-77", "camera remote" ].each do |q|
      get "/items", params: { q: q }, headers: device
      assert_equal [ id ], response.parsed_body["items"].map { _1["id"] }, q
    end
    patch_item other, { "fields" => [ { "key" => "author", "label" => "Author", "value" => "Tolkien" } ] }
    get "/items", params: { q: "tolkien" }, headers: device
    assert_equal [ other ], response.parsed_body["items"].map { _1["id"] }
  end
end
